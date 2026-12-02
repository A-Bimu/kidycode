import { env } from "cloudflare:workers";
import { handleAdultGoogleCallback, startAdultGoogleSignIn } from "@/lib/adult-password-auth";

export const dynamic = "force-dynamic";

function authConfig() {
  return {
    mode: env.KIDYCODE_AUTH_MODE,
    url: env.SUPABASE_URL,
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
    googleEnabled: env.KIDYCODE_GOOGLE_AUTH === "1",
  };
}

export function POST(request: Request): Promise<Response> {
  return startAdultGoogleSignIn(request, authConfig());
}

export function GET(request: Request): Promise<Response> {
  return handleAdultGoogleCallback(request, authConfig());
}
