"use client";

import { useActionState } from "react";
import { updateTestCheckout } from "./actions";
import styles from "../../../platform.module.css";

export default function TestCheckoutForm({ intent }: { intent: "start" | "verify" }) {
  const [state, submit, pending] = useActionState(updateTestCheckout, {});
  const label = intent === "start" ? "Create test checkout" : "Verify test payment";
  const pendingLabel = intent === "start" ? "Creating checkout…" : "Verifying payment…";

  return (
    <form action={submit} aria-busy={pending}>
      <input type="hidden" name="intent" value={intent} />
      <button className={styles.primary} type="submit" disabled={pending}>{pending ? pendingLabel : label}</button>
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
      {state.message && <p className={styles.onboardingFeedback} role="status">{state.message}</p>}
    </form>
  );
}
