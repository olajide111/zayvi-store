"use client";

import { useActionState } from "react";
import { updateTestConnection } from "./actions";
import styles from "../../../platform.module.css";

export default function ConnectionForm({ intent }: { intent: "connect" | "refresh" }) {
  const [state, submit, pending] = useActionState(updateTestConnection, {});
  return (
    <form action={submit} aria-busy={pending}>
      <input type="hidden" name="intent" value={intent} />
      <button className={styles.primary} type="submit" disabled={pending}>
        {pending ? "Checking Kredal Pay…" : intent === "connect" ? "Connect Kredal Pay" : "Check connection status"}
      </button>
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
    </form>
  );
}
