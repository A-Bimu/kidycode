"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function LearnerSignIn() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/learners/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const result = await response.json() as { coursePath?: string; error?: string };
      if (!response.ok || !result.coursePath) throw new Error(result.error || "Your course could not be opened.");
      window.location.assign(result.coursePath);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your course could not be opened.");
      setBusy(false);
    }
  }

  return (
    <main className="guardian-page">
      <section className="guardian-head">
        <Link className="course-brand" href="/">KidyCode</Link>
        <h1>Open my lessons</h1>
        <p>Enter the sign-in code your parent or guardian gave you.</p>
      </section>
      <form className="onboarding-form" onSubmit={(event) => void signIn(event)}>
        <label>
          Learner sign-in code
          <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="7KMP-9W36-XD8J-4QZC" maxLength={32} required
            autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        </label>
        {error && <p className="guardian-error" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Opening your lessons…" : "Open my lessons"}
        </button>
      </form>
      <p className="guardian-quiet"><Link href="/guardian">Enrol a child</Link></p>
    </main>
  );
}
