"use client";

import { useActionState, useEffect, useRef } from "react";
import { updateTestCheckout } from "./actions";
import styles from "../../../platform.module.css";

type CheckoutFormProps = { secondary?: boolean; verifyOnReturn?: boolean } & (
  { intent: "start" | "verify"; previousReference?: never }
  | { intent: "restart"; previousReference: string }
);

const labels = {
  start: ["Create test checkout", "Creating checkout…"],
  restart: ["Run another test", "Creating checkout…"],
  verify: ["Check payment status", "Verifying payment…"],
} as const;

export default function TestCheckoutForm({ intent, previousReference, secondary, verifyOnReturn }: CheckoutFormProps) {
  const [state, submit, pending] = useActionState(updateTestCheckout, {});
  const [label, pendingLabel] = labels[intent];

  const form = useRef<HTMLFormElement>(null);
  const checkedOnReturn = useRef(false);

  useEffect(() => {
    if (intent !== "verify" || !verifyOnReturn || checkedOnReturn.current || !form.current) return;
    checkedOnReturn.current = true;
    form.current.requestSubmit();
  }, [intent, verifyOnReturn]);

  return (
    <form ref={form} action={submit} aria-busy={pending}>
      <input type="hidden" name="intent" value={intent} />
      {previousReference && <input type="hidden" name="previousReference" value={previousReference} />}
      <button className={secondary ? styles.testCheckoutSecondary : styles.primary} type="submit" disabled={pending}>{pending ? pendingLabel : label}</button>
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
      {state.message && <p className={styles.onboardingFeedback} role="status">{state.message}</p>}
    </form>
  );
}
