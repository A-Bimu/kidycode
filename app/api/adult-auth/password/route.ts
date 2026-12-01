import { env } from "cloudflare:workers";
import { handleAdultPasswordAuth } from "@/lib/adult-password-auth";

export function POST(request: Request): Promise<Response> {
  return handleAdultPasswordAuth(request, {
    mode: env.KIDYCODE_AUTH_MODE,
    url: env.SUPABASE_URL,
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
  });
}
