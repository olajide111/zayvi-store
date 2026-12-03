"use client";

import { useActionState, useState } from "react";
import type { MerchantPreviewContent } from "@/lib/merchant-preview-content";
import { savePreviewContent } from "./actions";
import styles from "../../../platform.module.css";

export default function ContentEditor({ content }: { content: MerchantPreviewContent }) {
  const [state, submit, pending] = useActionState(savePreviewContent, { content });
  const [headline, setHeadline] = useState(content.draft?.headline ?? "");
  const [intro, setIntro] = useState(content.draft?.intro ?? "");
  return (
    <form className={styles.onboardingForm} action={submit} aria-busy={pending}>
      <input type="hidden" name="revision" value={state.content.revision ?? ""} />
      <fieldset disabled={pending}>
        <label htmlFor="preview-headline">Homepage headline</label>
        <input id="preview-headline" name="headline" required maxLength={100} value={headline} onChange={event => setHeadline(event.target.value)} />
        <label htmlFor="preview-intro">Homepage introduction</label>
        <textarea id="preview-intro" name="intro" required maxLength={600} rows={4} value={intro} onChange={event => setIntro(event.target.value)} />
        <div className={styles.actions}>
          <button className={styles.primary} type="submit" name="intent" value="save">Save content draft</button>
          <button className={styles.primary} type="submit" name="intent" value="publish">Publish to private Preview</button>
        </div>
      </fieldset>
      {state.error && <p role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}
      {state.content.published && <p>Published Preview headline: {state.content.published.headline}</p>}
    </form>
  );
}
