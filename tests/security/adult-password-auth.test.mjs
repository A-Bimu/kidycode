import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { handleAdultEmailCallback, handleAdultPasswordAuth } from "../../lib/adult-password-auth.ts";

const origin = "https://kidycode.example";
const endpoint = origin + "/api/adult-auth/password";
const config = {
  mode: "supabase",
  url: "https://pilot.supabase.co",
  publishableKey: "test-publishable-key",
};
const email = "pilot@example.com";
const password = "a-long-test-password";
const token = "123456";
const identity = {
  id: "ec60567b-29a0-48b5-b431-197f7b3a2760",
  email,
  email_confirmed_at: "2026-12-01T12:00:00.000Z",
};
const session = { access_token: "test.access.token", expires_in: 3600 };

function request(input, requestOrigin = origin, cookie = "") {
  return new Request(endpoint, {
    method: "POST",
    headers: { origin: requestOrigin, "content-type": "application/json", cookie },
    body: JSON.stringify({ email, ...input }),
  });
}

function provider(t, calls) {
  let next = 0;
  t.after(() => assert.equal(next, calls.length, "All expected provider calls ran"));
  return async (url, options) => {
    const call = calls[next++];
    assert.ok(call, "An unexpected provider request was sent");
    assert.equal(url.href, config.url + call.path);
    assert.equal(options.headers.apikey ?? options.headers.get?.("apikey"), config.publishableKey);
    assert.equal(options.method, call.method ?? "POST");
    if (typeof call.body === "function") call.body(JSON.parse(options.body));
    else if (call.body) assert.deepEqual(JSON.parse(options.body), call.body);
    if (call.bearer) {
      assert.equal(options.headers.authorization ?? options.headers.Authorization, "Bearer " + session.access_token);
    }
    return Response.json(call.answer ?? {}, { status: call.status ?? 200 });
  };
}

const verifyUser = {
  path: "/auth/v1/user", method: "GET", bearer: true, answer: identity,
};

test("sign-up requires adult confirmation and a same-origin request", async (t) => {
  const fetcher = provider(t, []);
  assert.equal((await handleAdultPasswordAuth(request({ action: "sign-up", password }), config, fetcher)).status, 400);
  assert.equal((await handleAdultPasswordAuth(request({ action: "sign-up", password, adultConfirmation: true }, "https://other.example"), config, fetcher)).status, 403);
  assert.equal((await handleAdultPasswordAuth(request({ action: "sign-in", password }), { ...config, mode: "deny" }, fetcher)).status, 503);
});

test("signup requests confirmation and issues no session before it", async (t) => {
  let challenge;
  const fetcher = provider(t, [{
    path: "/auth/v1/signup",
    body: ({ code_challenge, code_challenge_method, ...body }) => {
      assert.deepEqual(body, { email, password });
      assert.equal(code_challenge_method, "s256");
      challenge = code_challenge;
    },
  }]);
  const result = await handleAdultPasswordAuth(request({
    action: "sign-up", password, adultConfirmation: true, next: "/institution",
  }), config, fetcher);
  assert.deepEqual(await result.json(), { emailRequested: true });
  const cookie = result.headers.get("set-cookie");
  const verifier = /^__Host-kidycode-adult-email-flow=confirm\.([a-f0-9]{64})\.institution;/.exec(cookie)?.[1];
  assert.ok(verifier);
  assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
});

test("email confirmation and password sign-in issue a verified HttpOnly session", async (t) => {
  const fetcher = provider(t, [
    { path: "/auth/v1/verify", body: { email, token, type: "signup" }, answer: session },
    verifyUser,
    { path: "/auth/v1/token?grant_type=password", body: { email, password }, answer: session },
    verifyUser,
  ]);
  for (const input of [{ action: "confirm-email", token }, { action: "sign-in", password }]) {
    const result = await handleAdultPasswordAuth(request(input), config, fetcher);
    assert.deepEqual(await result.json(), { signedIn: true });
    assert.match(result.headers.get("set-cookie"), /^__Host-kidycode-adult=test\.access\.token;.*HttpOnly.*SameSite=Strict.*Secure/);
    assert.equal(result.headers.get("cache-control"), "no-store");
  }
});

test("an unconfirmed provider identity cannot get a KidyCode session", async (t) => {
  const fetcher = provider(t, [
    { path: "/auth/v1/token?grant_type=password", answer: session },
    { ...verifyUser, answer: { ...identity, email_confirmed_at: null } },
  ]);
  const result = await handleAdultPasswordAuth(request({ action: "sign-in", password }), config, fetcher);
  assert.equal(result.status, 401);
  assert.equal(result.headers.get("set-cookie"), null);
});

test("password reset uses the recovery code only to change the password", async (t) => {
  const fetcher = provider(t, [
    { path: "/auth/v1/recover", body: body => {
      assert.equal(body.email, email);
      assert.equal(body.code_challenge_method, "s256");
      assert.match(body.code_challenge, /^[A-Za-z0-9_-]{43}$/);
    } },
    { path: "/auth/v1/verify", body: { email, token, type: "recovery" }, answer: session },
    verifyUser,
    { path: "/auth/v1/user", method: "PUT", bearer: true, body: { password } },
  ]);
  const start = await handleAdultPasswordAuth(request({ action: "start-reset" }), config, fetcher);
  assert.deepEqual(await start.json(), { emailRequested: true });
  const finish = await handleAdultPasswordAuth(request({ action: "finish-reset", password, token }), config, fetcher);
  assert.deepEqual(await finish.json(), { passwordUpdated: true });
  assert.ok(finish.headers.getSetCookie().every(cookie => cookie.includes("Max-Age=0")));
});

test("an invalid reset code never reaches the password update", async (t) => {
  const fetcher = provider(t, [{ path: "/auth/v1/verify", status: 403, answer: { error_code: "otp_expired" } }]);
  const result = await handleAdultPasswordAuth(request({ action: "finish-reset", password, token }), config, fetcher);
  assert.equal(result.status, 401);
  assert.equal(result.headers.get("set-cookie"), null);
});

const verifier = "a".repeat(64);
const code = "example-auth-code";
const exchange = {
  path: "/auth/v1/token?grant_type=pkce",
  body: { auth_code: code, code_verifier: verifier },
  answer: session,
};

function callback(purpose) {
  const cookie = purpose ? `__Host-kidycode-adult-email-flow=${purpose}.${verifier}.institution` : "";
  return new Request(`${origin}/?code=${code}`, { headers: { cookie } });
}

test("a confirmation link verifies the account and returns to the intended sign-in", async (t) => {
  const result = await handleAdultEmailCallback(callback("confirm"), config, provider(t, [exchange, verifyUser]));
  assert.equal(result.status, 303);
  assert.equal(result.headers.get("location"), "/adult-login?next=%2Finstitution&notice=verified");
  assert.equal(result.headers.get("referrer-policy"), "no-referrer");
  assert.ok(result.headers.getSetCookie().every(cookie => cookie.includes("Max-Age=0")));
});

test("a link opened without the initiating browser's cookie cannot be exchanged", async (t) => {
  const result = await handleAdultEmailCallback(callback(), config, provider(t, []));
  assert.equal(result.headers.get("location"), "/adult-login?next=%2Fguardian&notice=expired");
});

test("a reset link uses a separate cookie and never creates a browser session", async (t) => {
  const result = await handleAdultEmailCallback(callback("reset"), config, provider(t, []));
  assert.equal(result.headers.get("location"), "/adult-login?next=%2Finstitution&notice=reset");
  const recovery = result.headers.getSetCookie().find(cookie => cookie.startsWith("__Host-kidycode-adult-password-recovery="));
  assert.match(recovery, /Max-Age=300; HttpOnly; SameSite=Strict; Secure/);
  const update = request({ action: "finish-link-reset", password }, origin, recovery.split(";")[0]);
  const reset = await handleAdultPasswordAuth(update, config, provider(t, [
    exchange, verifyUser,
    { path: "/auth/v1/user", method: "PUT", bearer: true, body: { password } },
  ]));
  assert.deepEqual(await reset.json(), { passwordUpdated: true });
  assert.ok(reset.headers.getSetCookie().every(cookie => cookie.includes("Max-Age=0")));

  const missing = await handleAdultPasswordAuth(request({ action: "finish-link-reset", password }), config, provider(t, []));
  assert.equal(missing.status, 401);
});
