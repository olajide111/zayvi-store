"use client";

import { useActionState, useEffect, useRef } from "react";
import { updateTestCheckout } from "./actions";
import styles from "../../../platform.module.css";

type CheckoutFormProps = { actionLabel?: string; secondary?: boolean; verifyOnReturn?: boolean; productId?: string; variantSku?: string; marketplace?: boolean } & (
  { intent: "start"; previousReference?: never }
  | { intent: "restart" | "verify"; previousReference: string }
);

const labels = {
  start: ["Pay with Kredal (test)", "Opening Kredal…"],
  restart: ["Run another test", "Opening Kredal…"],
  verify: ["Check payment status", "Verifying payment…"],
} as const;

export default function TestCheckoutForm({ actionLabel, intent, previousReference, secondary, verifyOnReturn, productId, variantSku, marketplace }: CheckoutFormProps) {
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
      {variantSku && <input type="hidden" name="variantSku" value={variantSku} />}
      {productId && <input type="hidden" name="productId" value={productId} />}
      {marketplace && <input type="hidden" name="channel" value="marketplace" />}
      {previousReference && <input type="hidden" name="previousReference" value={previousReference} />}
      <button className={secondary ? styles.testCheckoutSecondary : styles.primary} type="submit" disabled={pending}>{pending ? pendingLabel : actionLabel ?? label}</button>
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
      {state.message && <p className={styles.onboardingFeedback} role="status">{state.message}</p>}
    </form>
  );
}
