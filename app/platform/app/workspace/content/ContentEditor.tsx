"use client";

import { useActionState, useState } from "react";
import { merchantContentLimit, type MerchantPreviewContent } from "@/lib/merchant-preview-content";
import { savePreviewContent } from "./actions";
import styles from "../../../platform.module.css";

export default function ContentEditor({ content }: { content: MerchantPreviewContent }) {
  const [state, submit, pending] = useActionState(savePreviewContent, { content });
  const [headline, setHeadline] = useState(content.draft?.headline ?? "");
  const [intro, setIntro] = useState(content.draft?.intro ?? "");
  const [about, setAbout] = useState(content.draft?.about ?? "");
  const [contactEmail, setContactEmail] = useState(content.draft?.contactEmail ?? "");
  const [deliveryAndReturns, setDeliveryAndReturns] = useState(content.draft?.deliveryAndReturns ?? "");
  return (
    <form className={styles.onboardingForm} action={submit} aria-busy={pending}>
      <input type="hidden" name="revision" value={state.content.revision ?? ""} />
      <fieldset disabled={pending}>
        <label htmlFor="preview-headline">Homepage headline</label>
        <input id="preview-headline" name="headline" required maxLength={100} value={headline} onChange={event => setHeadline(event.target.value)} />
        <label htmlFor="preview-intro">Homepage introduction</label>
        <textarea id="preview-intro" name="intro" required maxLength={600} rows={4} value={intro} onChange={event => setIntro(event.target.value)} />
        <label htmlFor="preview-about">About the store (optional)</label>
        <textarea id="preview-about" name="about" maxLength={merchantContentLimit} rows={4} value={about} onChange={event => setAbout(event.target.value)} />
        <label htmlFor="preview-contact">Customer support email (optional)</label>
        <input id="preview-contact" name="contactEmail" type="email" maxLength={160} value={contactEmail} onChange={event => setContactEmail(event.target.value)} />
        <label htmlFor="preview-policies">Delivery and returns (optional)</label>
        <textarea id="preview-policies" name="deliveryAndReturns" maxLength={merchantContentLimit} rows={4}
          value={deliveryAndReturns} onChange={event => setDeliveryAndReturns(event.target.value)} />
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
