"use client";

import { useActionState } from "react";
import { updateTestConnection } from "./actions";
import styles from "../../../platform.module.css";

export default function ConnectionForm({ intent }: { intent: "connect" | "refresh" | "disconnect" }) {
  const [state, submit, pending] = useActionState(updateTestConnection, {});
  const label = { connect: "Connect Kredal Pay", refresh: "Check connection status", disconnect: "Replace mismatched connection" }[intent];
  return (
    <form action={submit} aria-busy={pending}>
      <input type="hidden" name="intent" value={intent} />
      <button className={styles.primary} type="submit" disabled={pending}>
        {pending ? "Checking Kredal Pay…" : label}
      </button>
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
    </form>
  );
}
