"use client";

import { useActionState, useState } from "react";
import { saveCatalogueDescription } from "../actions";
import styles from "../../../platform.module.css";

export default function DescriptionForm({ id, description, category }: { id: string; description: string; category?: string }) {
  const [state, submit, pending] = useActionState(saveCatalogueDescription.bind(null, id), {});
  const [categoryValue, setCategoryValue] = useState(category ?? "");
  const [descriptionValue, setDescriptionValue] = useState(description);
  return (
    <form action={submit}>
      <label htmlFor={id + "-category"}>Storefront category (optional)</label>
      <input id={id + "-category"} name="category" maxLength={64}
        value={categoryValue} onChange={event => setCategoryValue(event.target.value)} disabled={pending} />
      <label htmlFor={id}>Product description</label>
      <textarea id={id} name="description" rows={4} maxLength={1000} value={descriptionValue} onChange={event => setDescriptionValue(event.target.value)} disabled={pending} />
      <button className={styles.primary} disabled={pending}>{pending ? "Saving…" : "Save product details"}</button>
      {state.error && <p role="alert">{state.error}</p>}
      {state.saved && <p role="status">Product details saved.</p>}
    </form>
  );
}
