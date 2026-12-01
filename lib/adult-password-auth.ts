import { z } from "zod";
import { isSameOriginMutation, sessionCookie, supabaseAuthEndpoint } from "./kidycode-adult-session";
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
]);

type Input = z.infer<typeof inputSchema>;

function reply(body: Record<string, unknown>, status = 200, cookie?: string): Response {
  const headers = new Headers({ "cache-control": "no-store" });
  if (cookie) headers.set("set-cookie", cookie);
  return Response.json(body, { headers, status });
}

function providerRequest(input: Input) {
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

export async function handleAdultPasswordAuth(
  request: Request,
  config: SupabaseIdentityConfig & { mode?: string },
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!isSameOriginMutation(request)) return reply({ error: "Request origin rejected." }, 403);
  const publishableKey = config.publishableKey?.trim();
  const providerOrigin = supabaseAuthEndpoint(config.url, "/");
  if (config.mode !== "supabase" || !publishableKey || !providerOrigin) {
    return reply({ error: "Adult sign-in is not configured yet." }, 503);
  }

  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Check the information you entered and try again." }, 400);
  const input = parsed.data;

  const callProvider = (path: string, method: "POST" | "PUT", body: object, accessToken?: string) =>
    fetcher(new URL(path, providerOrigin), {
      method,
      headers: {
        apikey: publishableKey,
        "content-type": "application/json",
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });

  try {
    const { path, body } = providerRequest(input);
    const response = await callProvider(path, "POST", body);
    if (!response.ok) {
      const failure = await response.json().catch(() => null) as { error_code?: string } | null;
      return providerError(input.action, response.status, failure?.error_code);
    }

    if (input.action === "sign-up" || input.action === "resend-confirmation" || input.action === "start-reset") {
      return reply({ emailRequested: true });
    }

    const result = await response.json() as { access_token?: unknown; expires_in?: unknown };
    if (typeof result.access_token !== "string" || !/^[A-Za-z0-9._~-]{1,8192}$/.test(result.access_token)) {
      return reply({ error: "The account could not be verified. Try again." }, 401);
    }
    const accessToken = result.access_token;
    const identityRequest = new Request(request.url, { headers: { authorization: `Bearer ${accessToken}` } });
    const identity = await verifySupabaseAdultIdentity(identityRequest, config, fetcher);
    if (identity?.email !== input.email) return reply({ error: "The account could not be verified. Try again." }, 401);

    if (input.action === "finish-reset") {
      // The recovery token is used only during this request. The browser must
      // sign in with the new password after the update succeeds.
      const update = await callProvider("/auth/v1/user", "PUT", { password: input.password }, accessToken);
      if (update.status === 429) return reply({ error: "Wait a moment, then request a new reset code." }, 429);
      if (update.status >= 500) return reply({ error: "The password could not be saved. Request a new code and try again." }, 503);
      if (!update.ok) return reply({ error: "Request a new reset code and choose a different password." }, 400);
      return reply({ passwordUpdated: true });
    }

    if (typeof result.expires_in !== "number" || !Number.isFinite(result.expires_in) || result.expires_in < 1) {
      return reply({ error: "Sign-in could not be completed. Try again." }, 401);
    }
    return reply({ signedIn: true }, 200, sessionCookie(request, accessToken, result.expires_in));
  } catch {
    return reply({ error: "The sign-in service is temporarily unavailable." }, 503);
  }
}
