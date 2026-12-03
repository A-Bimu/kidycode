"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

export type LearnerEnrolment = { admissionNumber: string; linkRef: string; code?: string };

export function GuardianEnrolling({ onEnrolled }: { onEnrolled: (details: LearnerEnrolment) => void }) {
  const [age, setAge] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);

  async function enrol(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    requestId.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/guardian/enrolments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "enrol", age: Number(age), adultGuardianConfirmation: confirmed, requestId: requestId.current,
        }),
      });
      const data = await response.json() as LearnerEnrolment & { error?: string };
      if (!response.ok || !data.admissionNumber) throw new Error(data.error || "Enrolment could not be completed.");
      requestId.current = null;
      setAge("");
      setConfirmed(false);
      onEnrolled(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Enrolment could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="guardian-connect" aria-labelledby="enrolling-heading">
      <h2 id="enrolling-heading">Enrol a child</h2>
      <p className="guardian-quiet">Choose their age and KidyCode will assign their course and admission number.</p>
      <form className="onboarding-form" onSubmit={(event) => void enrol(event)}>
        <label>
          Learner’s age
          <select value={age} onChange={(event) => setAge(event.target.value)} required disabled={busy}>
            <option value="">Choose an age</option>
            {Array.from({ length: 9 }, (_, index) => index + 10).map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="guardian-confirm-age">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required disabled={busy} />
          <span>I am 18 or older and I am this learner’s parent or guardian. I agree to KidyCode saving their learning progress.</span>
        </label>
        {error && <p className="guardian-error" role="alert">{error}</p>}
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? "Enrolling…" : "Enrol learner"}
        </button>
      </form>
    </section>
  );
}

export function LearnerEnrolmentReceipt({ details }: { details: LearnerEnrolment }) {
  return (
    <section className="guardian-transfer" aria-labelledby="enrolment-receipt">
      <h2 id="enrolment-receipt">{details.admissionNumber}</h2>
      {details.code ? <>
        <p className="transfer-code-label">Learner sign-in code</p>
        <p className="transfer-code-value">{details.code}</p>
        <p className="guardian-quiet">Save this code and share it privately with your learner.</p>
        <Link className="outline-button" href="/learner-login">Open learner sign-in</Link>
      </> : <p className="guardian-quiet">Learner enrolled. Use Replace sign-in code below to issue a code.</p>}
    </section>
  );
}
