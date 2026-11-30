"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "../../platform.module.css";

export default function MerchantAccountAction({ action, label, pendingLabel, primary = false }: {
  action: string;
  label: string;
  pendingLabel: string;
  primary?: boolean;
}) {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    setPending(true);
  }

  return (
    <form action={action} method="post" onSubmit={submit} aria-busy={pending}>
      <button type="submit" className={primary ? styles.primary : styles.onboardingSecondary}
        aria-disabled={pending || undefined}>
        {pending ? pendingLabel : label}
      </button>
    </form>
  );
}
