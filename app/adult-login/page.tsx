import { env } from "cloudflare:workers";
import { Suspense } from "react";
import { adultGoogleSignInEnabled } from "@/lib/adult-password-auth";
import { AdultLoginForm } from "./AdultLoginForm";

export const dynamic = "force-dynamic";

export default function AdultLoginPage() {
  const googleEnabled = adultGoogleSignInEnabled({
    mode: env.KIDYCODE_AUTH_MODE,
    url: env.SUPABASE_URL,
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
    googleEnabled: env.KIDYCODE_GOOGLE_AUTH === "1",
  });
  return (
    <Suspense>
      <AdultLoginForm googleEnabled={googleEnabled} />
    </Suspense>
  );
}
