"use client";

import { useActionState } from "react";
import { updateTestCheckout } from "./actions";
import styles from "../../../platform.module.css";

type CheckoutFormProps = { secondary?: boolean } & (
  { intent: "start" | "verify"; previousReference?: never }
  | { intent: "restart"; previousReference: string }
);

const labels = {
  start: ["Create test checkout", "Creating checkout…"],
  restart: ["Run another test", "Creating checkout…"],
  verify: ["Verify test payment", "Verifying payment…"],
} as const;

export default function TestCheckoutForm({ intent, previousReference, secondary }: CheckoutFormProps) {
  const [state, submit, pending] = useActionState(updateTestCheckout, {});
  const [label, pendingLabel] = labels[intent];

  return (
    <form action={submit} aria-busy={pending}>
      <input type="hidden" name="intent" value={intent} />
      {previousReference && <input type="hidden" name="previousReference" value={previousReference} />}
      <button className={secondary ? styles.testCheckoutSecondary : styles.primary} type="submit" disabled={pending}>{pending ? pendingLabel : label}</button>
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
      {state.message && <p className={styles.onboardingFeedback} role="status">{state.message}</p>}
    </form>
  );
}
