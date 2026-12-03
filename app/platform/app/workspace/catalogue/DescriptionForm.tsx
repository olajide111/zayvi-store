"use client";

import { useActionState } from "react";
import { saveCatalogueDescription } from "../actions";
import styles from "../../../platform.module.css";

export default function DescriptionForm({ id, description }: { id: string; description: string }) {
  const [state, submit, pending] = useActionState(saveCatalogueDescription.bind(null, id), {});
  return (
    <form action={submit}>
      <label htmlFor={id}>Product description</label>
      <textarea id={id} name="description" rows={4} maxLength={1000} defaultValue={state.description ?? description} />
      <button className={styles.primary} disabled={pending}>{pending ? "Saving…" : "Save description"}</button>
      {state.error && <p role="alert">{state.error}</p>}
      {state.saved && <p role="status">Description saved.</p>}
    </form>
  );
}
