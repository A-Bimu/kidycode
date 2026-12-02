import { z } from "zod";
import { adultDestination, adultGoogleAuthPath, adultSignInPath } from "./adult-auth-routes";
import {
  authFlowCookie, clearSessionCookie, isSameOriginMutation, readAuthFlowCookie, secureRequest,
  sessionCookie, supabaseAuthEndpoint,
} from "./kidycode-adult-session";
import { verifySupabaseAdultIdentity, type SupabaseIdentityConfig } from "./supabase-identity";

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(1).refine(value => new TextEncoder().encode(value).length <= 72);
const newPassword = password.refine(value => value.length >= 12);
const token = z.string().trim().regex(/^\d{6,8}$/);

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sign-in"), email, password }),
  z.object({ action: z.literal("sign-up"), email, password: newPassword, adultConfirmation: z.literal(true) }),
  z.object({ action: z.literal("resend-confirmation"), email }),
  z.object({ action: z.literal("confirm-email"), email, token }),
  z.object({ action: z.literal("start-reset"), email }),
  z.object({ action: z.literal("finish-reset"), email, token, password: newPassword }),
  z.object({ action: z.literal("finish-link-reset"), password: newPassword }),
]);
const authCode = /^[A-Za-z0-9_-]{1,128}$/;
const verifierPattern = /^[a-f0-9]{64}$/;
const googleInput = z.object({ adultConfirmation: z.literal(true), next: z.string().optional() });
const googleFlowLifetime = 600;
type AuthConfig = SupabaseIdentityConfig & { mode?: string; googleEnabled?: boolean };

type Input = z.infer<typeof inputSchema>;

function reply(body: Record<string, unknown>, status = 200, ...cookies: string[]): Response {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return Response.json(body, { headers, status });
}

function providerRequest(input: Exclude<Input, { action: "finish-link-reset" }>) {
  switch (input.action) {
    case "sign-in":
      return { path: "/auth/v1/token?grant_type=password", body: { email: input.email, password: input.password } };
    case "sign-up":
      return { path: "/auth/v1/signup", body: { email: input.email, password: input.password } };
    case "resend-confirmation":
      return { path: "/auth/v1/resend", body: { email: input.email, type: "signup" } };
    case "start-reset":
      return { path: "/auth/v1/recover", body: { email: input.email } };
    case "confirm-email":
      return { path: "/auth/v1/verify", body: { email: input.email, token: input.token, type: "signup" } };
    case "finish-reset":
      return { path: "/auth/v1/verify", body: { email: input.email, token: input.token, type: "recovery" } };
  }
}

function providerError(action: Input["action"], status: number, code?: string): Response {
  if (status === 429) return reply({ error: "Wait a moment before trying again." }, 429);
  if (status >= 500) return reply({ error: "The email or sign-in service is temporarily unavailable." }, 503);
  if (code === "email_not_confirmed" && action === "sign-in") {
    return reply({ error: "Confirm your email before signing in.", needsConfirmation: true }, 401);
  }
  if (action === "sign-in") return reply({ error: "Check your email and password and try again." }, 401);
  if (action === "confirm-email" || action === "finish-reset") {
    return reply({ error: "The code is invalid or has expired. Request a new one." }, 401);
  }
  if (code === "weak_password") {
    return reply({ error: "Choose a stronger password and try again." }, 400);
  }
  // Keep the email request response the same whether or not the address has an account.
  return reply({ emailRequested: true });
}

function authProvider(config: AuthConfig, fetcher: typeof fetch) {
  const publishableKey = config.publishableKey?.trim();
  const providerOrigin = supabaseAuthEndpoint(config.url, "/");
  if (config.mode !== "supabase" || !publishableKey || !providerOrigin) return null;
  return (path: string, method: "POST" | "PUT", body: object, accessToken?: string) =>
    fetcher(new URL(path, providerOrigin), {
      method,
      headers: {
        apikey: publishableKey,
        "content-type": "application/json",
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      // Workers can return a redirect without following it. Only 2xx responses are accepted.
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
}

async function createPkce() {
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { verifier, challenge };
}

function exchangeAuthCode(callProvider: NonNullable<ReturnType<typeof authProvider>>, code: string, verifier: string) {
  return callProvider("/auth/v1/token?grant_type=pkce", "POST", { auth_code: code, code_verifier: verifier });
}

async function verifiedSession(response: Response, request: Request, config: AuthConfig, fetcher: typeof fetch) {
  const result = await response.json() as { access_token?: unknown; expires_in?: unknown };
  if (typeof result.access_token !== "string" || !/^[A-Za-z0-9._~-]{1,8192}$/.test(result.access_token)) return null;
  const identityRequest = new Request(request.url, { headers: { authorization: `Bearer ${result.access_token}` } });
  const identity = await verifySupabaseAdultIdentity(identityRequest, config, fetcher);
  return identity ? { accessToken: result.access_token, expiresIn: result.expires_in, identity } : null;
}

export function adultGoogleSignInEnabled(config: AuthConfig): boolean {
  return config.googleEnabled === true && config.mode === "supabase" &&
    Boolean(config.publishableKey?.trim() && supabaseAuthEndpoint(config.url, "/auth/v1/authorize"));
}

export async function startAdultGoogleSignIn(request: Request, config: AuthConfig): Promise<Response> {
  if (!isSameOriginMutation(request)) return reply({ error: "Request origin rejected." }, 403);
  const authorizationUrl = supabaseAuthEndpoint(config.url, "/auth/v1/authorize");
  if (!authorizationUrl || !adultGoogleSignInEnabled(config)) {
    return reply({ error: "Google sign-in is unavailable. You can sign in with email." }, 503);
  }
  const input = googleInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply({ error: "Confirm you are 18 or older to continue." }, 400);

  const { verifier, challenge } = await createPkce();
  const destination = adultDestination(input.data.next);
  authorizationUrl.search = new URLSearchParams({
    provider: "google",
    redirect_to: new URL(adultGoogleAuthPath, request.url).href,
    code_challenge: challenge,
    code_challenge_method: "s256",
    prompt: "select_account",
  }).toString();
  return reply({ authorizationUrl: authorizationUrl.href }, 200,
    authFlowCookie(request, "google-flow", `${verifier}.${destination.slice(1)}`, googleFlowLifetime));
}

export async function handleAdultGoogleCallback(
  request: Request,
  config: AuthConfig,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const [verifier, next] = (readAuthFlowCookie(request, "google-flow") ?? "").split(".");
  const destination = adultDestination(next && `/${next}`);
  const code = new URL(request.url).searchParams.get("code");
  const headers = new Headers({ "cache-control": "no-store", "referrer-policy": "no-referrer" });
  if (secureRequest(request)) headers.append("set-cookie", authFlowCookie(request, "google-flow", "", 0));
  const callProvider = authProvider(config, fetcher);
  if (config.googleEnabled && callProvider && code && authCode.test(code) && verifierPattern.test(verifier ?? "")) {
    try {
      const response = await exchangeAuthCode(callProvider, code, verifier);
      const result = response.ok ? await verifiedSession(response, request, config, fetcher) : null;
      if (result && typeof result.expiresIn === "number" && Number.isFinite(result.expiresIn) && result.expiresIn >= 1) {
        headers.append("set-cookie", sessionCookie(request, result.accessToken, result.expiresIn));
        headers.set("content-type", "text/html; charset=utf-8");
        headers.set("content-security-policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
        // Start a new same-site navigation so the Strict session cookie is sent after the provider redirect.
        return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Signed in to KidyCode</title><meta http-equiv="refresh" content="0; url=${destination}"></head><body><p><a href="${destination}">Continue to KidyCode</a></p></body></html>`, { headers });
      }
    } catch {
      // Keep provider errors and authorization codes out of the browser's next URL.
    }
  }
  headers.set("location", adultSignInPath(destination, "google-error"));
  return new Response(null, { status: 303, headers });
}

export async function handleAdultEmailCallback(
  request: Request,
  config: AuthConfig,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const [purpose, verifier, next] = (readAuthFlowCookie(request, "email-flow") ?? "").split(".");
  const code = new URL(request.url).searchParams.get("code");
  const callProvider = authProvider(config, fetcher);
  const headers = new Headers({ "cache-control": "no-store", "referrer-policy": "no-referrer" });
  if (secureRequest(request)) headers.append("set-cookie", authFlowCookie(request, "email-flow", "", 0));

  let notice: "verified" | "reset" | "expired" = "expired";
  if (callProvider && code && authCode.test(code) && verifierPattern.test(verifier ?? "")) {
    if (purpose === "reset") {
      // Hold the one-time code for the password form. It never becomes an adult session.
      headers.append("set-cookie", authFlowCookie(request, "password-recovery", `${code}.${verifier}`, 300));
      notice = "reset";
    } else if (purpose === "confirm") {
      try {
        const response = await exchangeAuthCode(callProvider, code, verifier);
        if (response.ok && await verifiedSession(response, request, config, fetcher)) notice = "verified";
      } catch {
        // The same recovery screen covers expired links and unavailable verification.
      }
    }
  }
  headers.set("location", adultSignInPath(adultDestination(next && `/${next}`), notice));
  return new Response(null, { status: 303, headers });
}

export async function handleAdultPasswordAuth(
  request: Request,
  config: AuthConfig,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!isSameOriginMutation(request)) return reply({ error: "Request origin rejected." }, 403);
  const callProvider = authProvider(config, fetcher);
  if (!callProvider) return reply({ error: "Adult sign-in is not configured yet." }, 503);

  const body = await request.json().catch(() => null);
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return reply({ error: "Check the information you entered and try again." }, 400);
  const input = parsed.data;

  try {
    if (input.action === "sign-up" || input.action === "resend-confirmation" || input.action === "start-reset") {
      const { verifier, challenge } = await createPkce();
      const call = providerRequest(input);
      const response = await callProvider(call.path, "POST", {
        ...call.body, code_challenge: challenge, code_challenge_method: "s256",
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null) as { error_code?: string } | null;
        return providerError(input.action, response.status, failure?.error_code);
      }
      const purpose = input.action === "start-reset" ? "reset" : "confirm";
      const target = adultDestination(body.next).slice(1);
      return reply({ emailRequested: true }, 200, authFlowCookie(request, "email-flow", `${purpose}.${verifier}.${target}`, 3600));
    }

    let response: Response;
    if (input.action === "finish-link-reset") {
      const [code, verifier] = (readAuthFlowCookie(request, "password-recovery") ?? "").split(".");
      if (!code || !authCode.test(code) || !verifierPattern.test(verifier ?? "")) {
        return reply({ error: "This link has expired. Request a new password reset email." }, 401);
      }
      response = await exchangeAuthCode(callProvider, code, verifier);
    } else {
      const call = providerRequest(input);
      response = await callProvider(call.path, "POST", call.body);
    }
    if (!response.ok) {
      if (input.action === "finish-link-reset" && response.status < 500 && response.status !== 429) {
        return reply({ error: "This link has expired. Request a new password reset email." }, 401);
      }
      const failure = await response.json().catch(() => null) as { error_code?: string } | null;
      return providerError(input.action, response.status, failure?.error_code);
    }

    const result = await verifiedSession(response, request, config, fetcher);
    if (!result || ("email" in input && result.identity.email !== input.email)) {
      return reply({ error: "The account could not be verified. Try again." }, 401);
    }

    if (input.action === "finish-reset" || input.action === "finish-link-reset") {
      const update = await callProvider("/auth/v1/user", "PUT", { password: input.password }, result.accessToken);
      if (update.status === 429) return reply({ error: "Wait a moment, then request a new reset email." }, 429);
      if (update.status >= 500) return reply({ error: "The password could not be saved. Request a new reset email and try again." }, 503);
      if (!update.ok) return reply({ error: "Request a new reset email and choose a different password." }, 400);
      return reply({ passwordUpdated: true }, 200, clearSessionCookie(request), authFlowCookie(request, "password-recovery", "", 0));
    }

    if (typeof result.expiresIn !== "number" || !Number.isFinite(result.expiresIn) || result.expiresIn < 1) {
      return reply({ error: "Sign-in could not be completed. Try again." }, 401);
    }
    return reply({ signedIn: true }, 200, sessionCookie(request, result.accessToken, result.expiresIn));
  } catch {
    return reply({ error: "The sign-in service is temporarily unavailable." }, 503);
  }
}
