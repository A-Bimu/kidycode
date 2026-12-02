"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { adultDestination, adultGoogleAuthPath, adultSignInPath } from "@/lib/adult-auth-routes";

type Mode = "sign-in" | "sign-up" | "confirm-email" | "start-reset" | "finish-reset" | "finish-link-reset";
type Action = Mode | "resend-confirmation" | "google";

const copy: Record<Mode, { title: string; button: string }> = {
  "sign-in": { title: "Sign in to KidyCode", button: "Sign in" },
  "sign-up": { title: "Create a grown-up account", button: "Create account" },
  "confirm-email": { title: "Check your email", button: "Verify with a code" },
  "start-reset": { title: "Reset your password", button: "Email me a reset link" },
  "finish-reset": { title: "Choose a new password", button: "Save new password" },
  "finish-link-reset": { title: "Choose a new password", button: "Save new password" },
};

export function AdultLoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const search = useSearchParams();
  const destination = adultDestination(search.get("next"));
  const notice = search.get("notice");
  const [mode, setMode] = useState<Mode>(notice === "reset" ? "finish-link-reset" : "sign-in");
  const [useEmail, setUseEmail] = useState(notice === "verified" || notice === "expired");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [adultConfirmation, setAdultConfirmation] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(() => {
    if (notice === "expired") {
      return "This link could not be verified. If you already confirmed your email, you can sign in below. Otherwise, open the latest link in the browser where you requested it.";
    }
    if (notice === "google-error") return "Google sign-in could not be completed. Try again or use email.";
    return "";
  });
  const [message, setMessage] = useState(notice === "verified" ? "Email verified. Sign in with your password." : "");

  const needsCode = mode === "confirm-email" || mode === "finish-reset";
  const needsNewPassword = mode === "sign-up" || mode === "finish-reset" || mode === "finish-link-reset";
  const needsPassword = mode === "sign-in" || needsNewPassword;
  const showGoogle = googleEnabled && mode === "sign-in" && !useEmail;

  function changeMode(next: Mode, notice = "") {
    setMode(next);
    setPassword("");
    setToken("");
    setAdultConfirmation(false);
    setError("");
    setMessage(notice);
  }

  async function submit(action: Action) {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const google = action === "google";
      const response = await fetch(google ? adultGoogleAuthPath : "/api/adult-auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(google
          ? { adultConfirmation, next: destination }
          : { action, email, password, token, adultConfirmation, next: destination }),
      });
      const data = await response.json() as { error?: string; needsConfirmation?: boolean; authorizationUrl?: string };
      if (data.needsConfirmation) {
        changeMode("confirm-email", "Open your confirmation link in this browser or request a new email.");
        return;
      }
      if (!response.ok) throw new Error(data.error || "Try again in a moment.");

      switch (action) {
        case "google":
          if (!data.authorizationUrl) throw new Error("Google sign-in could not start. Try again or use email.");
          window.location.assign(data.authorizationUrl);
          break;
        case "sign-in":
        case "confirm-email":
          window.location.assign(destination);
          break;
        case "sign-up":
        case "resend-confirmation":
          changeMode("confirm-email", "If your account needs confirmation, open the link from your email in this browser.");
          break;
        case "start-reset":
          changeMode("finish-reset", "If an account uses this address, open the reset link from your email in this browser.");
          break;
        case "finish-reset":
        case "finish-link-reset":
          window.history.replaceState(null, "", adultSignInPath(destination));
          changeMode("sign-in", "Password updated. Sign in with your new password.");
          break;
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Try again in a moment.");
    } finally {
      setWorking(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(showGoogle ? "google" : mode);
  }

  function switchSignInMethod() {
    changeMode("sign-in");
    setUseEmail(showGoogle);
  }

  return (
    <main className="guardian-page">
      <section className="guardian-head" style={{ maxWidth: "560px", margin: "0 auto", paddingBlock: "5rem" }}>
        <h1>{copy[mode].title}</h1>
        {mode === "sign-in" && (
          <p className="guardian-lede">Parents, guardians and educators can sign in to see connected learners.</p>
        )}

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: "1rem", marginBlock: "2rem" }} aria-busy={working}>
          {!showGoogle && mode !== "finish-link-reset" && (
            <>
              <label htmlFor="adult-email">Email address</label>
              <input
                id="adult-email" name="email" type="email" required autoComplete="email"
                value={email} onChange={event => setEmail(event.target.value)}
                readOnly={working || needsCode} maxLength={254}
              />
            </>
          )}
          {needsCode && (
            <>
              <label htmlFor="adult-code">If your email contains a code, enter it here</label>
              <input
                id="adult-code" name="code" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6,8}" maxLength={8} required
                value={token} onChange={event => setToken(event.target.value.replace(/[^0-9]/g, ""))}
                readOnly={working}
              />
            </>
          )}
          {!showGoogle && needsPassword && (
            <>
              <label htmlFor="adult-password">{needsNewPassword ? "New password" : "Password"}</label>
              <input
                key={mode}
                id="adult-password" name="password" type="password" required
                autoComplete={needsNewPassword ? "new-password" : "current-password"}
                minLength={needsNewPassword ? 12 : undefined} maxLength={72}
                aria-describedby={needsNewPassword ? "adult-password-hint" : undefined}
                value={password} onChange={event => setPassword(event.target.value)} readOnly={working}
              />
              {needsNewPassword && <p id="adult-password-hint" className="guardian-quiet">Use at least 12 characters.</p>}
            </>
          )}
          {(showGoogle || mode === "sign-up") && (
            <label style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
              <input type="checkbox" checked={adultConfirmation} onChange={event => setAdultConfirmation(event.target.checked)} required disabled={working} />
              <span>I am 18 or older.</span>
            </label>
          )}
          {message && <p role="status" className="guardian-quiet">{message}</p>}
          {error && <p role="alert" className="guardian-error">{error}</p>}
          <button className={showGoogle ? "google-sign-in-button" : "primary-button"} type="submit" disabled={working}>
            {showGoogle && <img src="/assets/google-g.png" alt="" width="200" height="204" />}
            {working ? "Please wait…" : showGoogle ? "Continue with Google" : copy[mode].button}
          </button>
          {googleEnabled && mode === "sign-in" && (
            <button className="text-button" type="button" disabled={working} onClick={switchSignInMethod}>
              {showGoogle ? "Use email instead" : "Use Google instead"}
            </button>
          )}
          {mode === "sign-in" ? (
            !showGoogle && <>
              <button className="text-button" type="button" disabled={working} onClick={() => changeMode("sign-up")}>Create an account</button>
              <button className="text-button" type="button" disabled={working} onClick={() => changeMode("start-reset")}>Forgot your password?</button>
            </>
          ) : (
            <button className="text-button" type="button" disabled={working} onClick={() => changeMode("sign-in")}>Back to sign-in</button>
          )}
          {needsCode && (
            <button className="text-button" type="button" disabled={working} onClick={() => {
              void submit(mode === "confirm-email" ? "resend-confirmation" : "start-reset");
            }}>Send a new email</button>
          )}
          {mode === "finish-link-reset" && (
            <button className="text-button" type="button" disabled={working} onClick={() => changeMode("start-reset")}>
              Request a new reset link
            </button>
          )}
        </form>

        <Link href="/learn" className="text-button">Go to learner courses</Link>
      </section>
    </main>
  );
}
