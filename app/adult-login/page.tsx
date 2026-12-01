"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type Mode = "sign-in" | "sign-up" | "confirm-email" | "start-reset" | "finish-reset";
type Action = Mode | "resend-confirmation";

const copy: Record<Mode, { title: string; button: string }> = {
  "sign-in": { title: "Sign in to KidyCode", button: "Sign in" },
  "sign-up": { title: "Create a grown-up account", button: "Create account" },
  "confirm-email": { title: "Verify your email", button: "Verify and sign in" },
  "start-reset": { title: "Reset your password", button: "Email me a reset code" },
  "finish-reset": { title: "Choose a new password", button: "Save new password" },
};

export default function AdultLoginPage() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [adultConfirmation, setAdultConfirmation] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const needsCode = mode === "confirm-email" || mode === "finish-reset";
  const needsNewPassword = mode === "sign-up" || mode === "finish-reset";
  const needsPassword = mode === "sign-in" || needsNewPassword;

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
      const response = await fetch("/api/adult-auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action, email, password, token, adultConfirmation }),
      });
      const data = await response.json() as { error?: string; needsConfirmation?: boolean };
      if (data.needsConfirmation) {
        changeMode("confirm-email", "Enter your email confirmation code or request a new one.");
        return;
      }
      if (!response.ok) throw new Error(data.error || "Try again in a moment.");

      switch (action) {
        case "sign-in":
        case "confirm-email":
          window.location.assign("/guardian");
          break;
        case "sign-up":
        case "resend-confirmation":
          changeMode("confirm-email", "If your account needs confirmation, check your email for the code.");
          break;
        case "start-reset":
          changeMode("finish-reset", "If an account uses this address, check your email for the reset code.");
          break;
        case "finish-reset":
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
    void submit(mode);
  }

  return (
    <main className="guardian-page">
      <section className="guardian-head" style={{ maxWidth: "560px", margin: "0 auto", paddingBlock: "5rem" }}>
        <h1>{copy[mode].title}</h1>
        {mode === "sign-in" && (
          <p className="guardian-lede">Parents, guardians and educators can sign in to see connected learners.</p>
        )}

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: "1rem", marginBlock: "2rem" }} aria-busy={working}>
          <label htmlFor="adult-email">Email address</label>
          <input
            id="adult-email" name="email" type="email" required autoComplete="email"
            value={email} onChange={event => setEmail(event.target.value)}
            readOnly={working || needsCode} maxLength={254}
          />
          {needsCode && (
            <>
              <label htmlFor="adult-code">Email code</label>
              <input
                id="adult-code" name="code" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6,8}" maxLength={8} required
                value={token} onChange={event => setToken(event.target.value.replace(/[^0-9]/g, ""))}
                readOnly={working}
              />
            </>
          )}
          {needsPassword && (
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
          {mode === "sign-up" && (
            <label style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
              <input type="checkbox" checked={adultConfirmation} onChange={event => setAdultConfirmation(event.target.checked)} required disabled={working} />
              <span>I am 18 or older.</span>
            </label>
          )}
          {message && <p role="status" className="guardian-quiet">{message}</p>}
          {error && <p role="alert" className="guardian-error">{error}</p>}
          <button className="primary-button" type="submit" disabled={working}>
            {working ? "Please wait…" : copy[mode].button}
          </button>
          {mode === "sign-in" ? (
            <>
              <button className="text-button" type="button" disabled={working} onClick={() => changeMode("sign-up")}>Create an account</button>
              <button className="text-button" type="button" disabled={working} onClick={() => changeMode("start-reset")}>Forgot your password?</button>
            </>
          ) : (
            <button className="text-button" type="button" disabled={working} onClick={() => changeMode("sign-in")}>Back to sign-in</button>
          )}
          {needsCode && (
            <button className="text-button" type="button" disabled={working} onClick={() => {
              void submit(mode === "confirm-email" ? "resend-confirmation" : "start-reset");
            }}>Send a new code</button>
          )}
        </form>

        <Link href="/learn" className="text-button">Go to learner courses</Link>
      </section>
    </main>
  );
}
