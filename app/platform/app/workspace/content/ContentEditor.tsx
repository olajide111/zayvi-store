"use client";

import { useActionState, useState } from "react";
import { defaultMerchantMenu, merchantContentLimit, merchantMenuDestinations, type MerchantPreviewContent } from "@/lib/merchant-preview-content";
import { savePreviewContent } from "./actions";
import StorefrontTabsEditor from "./StorefrontTabsEditor";
import editor from "./content-editor.module.css";
import styles from "../../../platform.module.css";

export default function ContentEditor({ content }: { content: MerchantPreviewContent }) {
  const [state, submit, pending] = useActionState(savePreviewContent, { content });
  const [headline, setHeadline] = useState(content.draft?.headline ?? "");
  const [intro, setIntro] = useState(content.draft?.intro ?? "");
  const [about, setAbout] = useState(content.draft?.about ?? "");
  const [contactEmail, setContactEmail] = useState(content.draft?.contactEmail ?? "");
  const [deliveryAndReturns, setDeliveryAndReturns] = useState(content.draft?.deliveryAndReturns ?? "");
  const [customMenu, setCustomMenu] = useState(content.draft?.menu !== undefined);
  const [menu, setMenu] = useState(() => [...(content.draft?.menu ?? defaultMerchantMenu), "", "", "", ""].slice(0, 4));
  return (
    <form className={styles.onboardingForm} action={submit} aria-busy={pending}>
      <input type="hidden" name="revision" value={state.content.revision ?? ""} />
      <fieldset disabled={pending}>
        <section className={editor.section} aria-labelledby="homepage-heading">
          <h2 id="homepage-heading">Homepage</h2>
          <label htmlFor="preview-headline">Homepage headline</label>
          <input id="preview-headline" name="headline" required maxLength={100} value={headline} onChange={event => setHeadline(event.target.value)} />
          <label htmlFor="preview-intro">Homepage introduction</label>
          <textarea id="preview-intro" name="intro" required maxLength={600} rows={4} value={intro} onChange={event => setIntro(event.target.value)} />
        </section>
        <section className={editor.section} aria-labelledby="store-info-heading">
          <h2 id="store-info-heading">Store information</h2>
          <label htmlFor="preview-about">About Us (optional)</label>
          <textarea id="preview-about" name="about" maxLength={merchantContentLimit} rows={4} value={about} onChange={event => setAbout(event.target.value)} />
          <label htmlFor="preview-contact">Contact Us email (optional)</label>
          <input id="preview-contact" name="contactEmail" type="email" maxLength={160} value={contactEmail} onChange={event => setContactEmail(event.target.value)} />
          <label htmlFor="preview-policies">Delivery and returns (optional)</label>
          <textarea id="preview-policies" name="deliveryAndReturns" maxLength={merchantContentLimit} rows={4}
            value={deliveryAndReturns} onChange={event => setDeliveryAndReturns(event.target.value)} />
        </section>
        <section className={editor.section} aria-labelledby="store-menu-heading">
          <h2 id="store-menu-heading">Standard storefront links</h2>
          <label htmlFor="preview-menu-mode">Menu links</label>
          <select id="preview-menu-mode" name="customMenu" value={customMenu ? "on" : "off"}
            onChange={event => setCustomMenu(event.target.value === "on")}>
            <option value="off">Show published store information</option>
            <option value="on">Choose and order links</option>
          </select>
          {customMenu && <>
            <p>Links appear in order. All products shows the catalogue for the selected country. Information links appear when their sections are published.</p>
            {menu.map((value, index) => (
              <div key={index}>
                <label htmlFor={`preview-menu-${index}`}>Link {index + 1}</label>
                <select id={`preview-menu-${index}`} name="menu" value={value}
                  onChange={event => setMenu(current => current.map((item, position) => position === index ? event.target.value : item))}>
                  <option value="">No link</option>
                  {Object.entries(merchantMenuDestinations).map(([destination, item]) => (
                    <option key={destination} value={destination} disabled={value !== destination && menu.includes(destination)}>{item.label}</option>
                  ))}
                </select>
              </div>
            ))}
          </>}
        </section>
        <StorefrontTabsEditor initialTabs={content.draft?.tabs ?? []} />
        <div className={styles.actions}>
          <button className={styles.onboardingSecondary} type="submit" name="intent" value="save">Save content draft</button>
          <button className={styles.primary} type="submit" name="intent" value="publish">Publish to private Preview</button>
        </div>
      </fieldset>
      {state.error && <p role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}
      {state.content.published && <p>Published Preview headline: {state.content.published.headline}</p>}
    </form>
  );
}
