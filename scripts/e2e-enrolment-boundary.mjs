/*
 * Enrolment boundary journey (BUG-01).
 *
 * With learner enrolment on, a child exists only through a guardian, and the only
 * self-service profile is Adults, which needs a verified adult account. This journey
 * proves a child cannot step out of guardian oversight by choosing Adults, and that a
 * verified adult still can start the course.
 *
 * Run against a local server with KIDYCODE_LEARNER_ENROLMENT=1 and the synthetic CI
 * identity mode (KIDYCODE_AUTH_MODE=legacy, KIDYCODE_IDENTITY_TRUST=platform-headers).
 * Every identity and learner here is synthetic.
 */
import assert from "node:assert/strict";

const base = (process.env.KIDYCODE_E2E_URL || "http://localhost:3001").replace(/\/$/, "");
const origin = new URL(base).origin;
const json = { "content-type": "application/json" };
const guardian = { "oai-authenticated-user-id": "e2e-boundary-guardian", "oai-authenticated-user-email": "e2e-boundary-guardian@example.test" };
const adult = { "oai-authenticated-user-id": "e2e-boundary-adult", "oai-authenticated-user-email": "e2e-boundary-adult@example.test" };
const adultProfile = { nickname: "BoundaryAdult", age: 19, theme: "interest", courseId: "adults" };

let failures = 0;
async function check(name, run) {
  try {
    await run();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`  FAIL ${name}: ${error.message}`);
  }
}
const send = (path, options = {}) => fetch(base + path, { redirect: "manual", ...options, signal: AbortSignal.timeout(15000) });
const sessionFrom = (response) => (response.headers.get("set-cookie") || "").match(/kidycode_session=[^;]*/)?.[0];

const probe = await send("/learner-login");
if (probe.status !== 200) {
  console.log(`Enrolment boundary: learner enrolment is not on at ${base} (/learner-login answered ${probe.status}).`);
  process.exit(1);
}

await check("an anonymous caller cannot create an Adults profile", async () => {
  const response = await send("/api/learners", { method: "POST", headers: { ...json, Origin: origin }, body: JSON.stringify(adultProfile) });
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.signInPath, "/adult-login?next=%2Flearn%2Fadults");
  assert.equal(sessionFrom(response), undefined, "No learner session may be issued");
});

await check("a request with no Origin cannot create an Adults profile", async () => {
  const response = await send("/api/learners", { method: "POST", headers: json, body: JSON.stringify(adultProfile) });
  assert.equal(response.status, 403);
});

await check("a cross-site request cannot create an Adults profile, even for an adult", async () => {
  const response = await send("/api/learners", { method: "POST", headers: { ...json, ...adult, Origin: "https://evil.example" }, body: JSON.stringify(adultProfile) });
  assert.equal(response.status, 403);
});

await check("a child course still needs guardian enrolment", async () => {
  const response = await send("/api/learners", { method: "POST", headers: { ...json, ...adult, Origin: origin }, body: JSON.stringify({ nickname: "Kid", age: 11, theme: "interest", courseId: "ages-10-12" }) });
  assert.equal(response.status, 403);
});

await check("an enrolled child signed in with their code cannot create an Adults profile", async () => {
  const enrolment = await send("/api/guardian/enrolments", {
    method: "POST", headers: { ...json, ...guardian, Origin: origin },
    body: JSON.stringify({ action: "enrol", age: 13, adultGuardianConfirmation: true, requestId: crypto.randomUUID() }),
  });
  assert.equal(enrolment.status, 201);
  const { code } = await enrolment.json();
  const signIn = await send("/api/learners/sign-in", { method: "POST", headers: { ...json, Origin: origin }, body: JSON.stringify({ code }) });
  assert.equal(signIn.status, 200);
  const child = sessionFrom(signIn);
  assert.ok(child, "The child must receive a session");

  const attempt = await send("/api/learners", { method: "POST", headers: { ...json, Origin: origin, cookie: child }, body: JSON.stringify(adultProfile) });
  assert.equal(attempt.status, 401);
  assert.equal(sessionFrom(attempt), undefined);

  const stillEnrolled = await send("/api/progress", { headers: { cookie: child } });
  assert.equal(stillEnrolled.status, 200);
  assert.equal((await stillEnrolled.json()).learner.courseId, "ages-13-15");
});

await check("a verified adult can start the Adults course", async () => {
  const response = await send("/api/learners", { method: "POST", headers: { ...json, ...adult, Origin: origin }, body: JSON.stringify(adultProfile) });
  assert.equal(response.status, 201);
  assert.ok(sessionFrom(response), "The adult must receive a learner session");
  assert.equal((await response.json()).learner.courseId, "adults");
});

console.log(`enrolment boundary: ${6 - failures} checks passed, ${failures} failed.`);
if (failures) process.exitCode = 1;
