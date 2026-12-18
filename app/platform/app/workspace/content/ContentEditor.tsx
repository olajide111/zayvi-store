"use client";

import { useActionState, useState } from "react";
import { defaultMerchantMenu, merchantContentLimit, merchantMenuDestinations, type MerchantPreviewContent } from "@/lib/merchant-preview-content";
import { savePreviewContent } from "./actions";
import StorefrontTabsEditor from "./StorefrontTabsEditor";
import Link from "next/link";
import { defaultMerchantStorefrontDesign, flexibleStorefrontTheme, merchantDesignOptions, merchantStorefrontThemes, resolveMerchantStorefrontDesign, type MerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { THEME_FONTS, themePalettes } from "@/lib/theme-appearance";
import { defaultStorefrontComposition } from "@/lib/storefront-composition";
import StorefrontLayoutEditor from "./StorefrontLayoutEditor";
import editor from "./content-editor.module.css";
import styles from "../../../platform.module.css";

export default function ContentEditor({ content, selectedDesign, olaArtwork = false, layoutProducts = [] }: {
  content: MerchantPreviewContent; selectedDesign?: MerchantStorefrontDesign; olaArtwork?: boolean;
  layoutProducts?: { id: string; name: string; market: string }[];
}) {
  const initialCopy = content.draft ?? content.published;
  const [state, submit, pending] = useActionState(savePreviewContent, { content });
  const [headline, setHeadline] = useState(initialCopy?.headline ?? "");
  const [intro, setIntro] = useState(initialCopy?.intro ?? "");
  const [about, setAbout] = useState(initialCopy?.about ?? "");
  const [contactEmail, setContactEmail] = useState(initialCopy?.contactEmail ?? "");
  const [deliveryAndReturns, setDeliveryAndReturns] = useState(initialCopy?.deliveryAndReturns ?? "");
  const [customMenu, setCustomMenu] = useState(initialCopy?.menu !== undefined);
  const [menu, setMenu] = useState(() => [...(initialCopy?.menu ?? defaultMerchantMenu), "", "", "", ""].slice(0, 4));
  const [design, setDesign] = useState(() => {
    const saved = content.draft?.design ?? content.published?.design ?? defaultMerchantStorefrontDesign;
    return selectedDesign ?? saved;
  });
  const flexible = olaArtwork && design.themeId === flexibleStorefrontTheme.id;
  const selectedTheme = flexible ? flexibleStorefrontTheme : merchantStorefrontThemes.find(theme => theme.id === design.themeId);
  const composition = design.composition ?? defaultStorefrontComposition;
  const brandColours = design.colours ?? { canvas: flexibleStorefrontTheme.canvas, ink: flexibleStorefrontTheme.ink, accent: flexibleStorefrontTheme.accent };
  const flexibleTrial = flexible && resolveMerchantStorefrontDesign(design);
  const paletteError = flexible && design.palette === "custom" && !flexibleTrial;
  const publishedTheme = resolveMerchantStorefrontDesign(state.content.published?.design)?.theme.name;
  const savedTheme = resolveMerchantStorefrontDesign(state.content.draft?.design)?.theme.name;
  const preview = "/platform/app/workspace/preview";
  const lookQuery = new URLSearchParams({ source: "catalogue", palette: design.palette, font: design.font });
  const designOptions = merchantDesignOptions(design);
  if (designOptions) lookQuery.set("options", designOptions);
  return (
    <form className={styles.onboardingForm} action={submit} aria-busy={pending}>
      <input type="hidden" name="revision" value={state.content.revision ?? ""} />
      <fieldset disabled={pending}>
        <section id="storefront-design" className={editor.section} aria-labelledby="theme-heading">
          <h2 id="theme-heading">Theme and appearance</h2>
          <p>Try a theme with your catalogue before you save it. Changes here publish only to your private Preview.</p>
          <div className={editor.previewActions}>
            <Link className={styles.onboardingSecondary} href="/platform/app/workspace/themes" target="_blank" rel="noopener">Browse themes</Link>
          </div>
          <label htmlFor="merchant-theme">Storefront theme</label>
          <select id="merchant-theme" name="themeId" value={design.themeId}
            onChange={event => {
              const themeId = event.target.value;
              setDesign(current => ({
                ...current, themeId,
                palette: themeId !== flexibleStorefrontTheme.id && current.palette === "custom" ? "signature" : current.palette,
              }));
            }}>
            {olaArtwork && <option value={flexibleStorefrontTheme.id}>{flexibleStorefrontTheme.name}</option>}
            {merchantStorefrontThemes.map(theme => <option key={theme.id} value={theme.id}>{theme.name}</option>)}
          </select>
          <div className={editor.designOptions}>
            <div>
              <label htmlFor="merchant-theme-palette">Palette</label>
              <select id="merchant-theme-palette" name="palette" value={design.palette}
                onChange={event => {
                  const palette = event.target.value as typeof design.palette;
                  setDesign(current => ({ ...current, palette, ...(palette === "custom" && !current.colours ? { colours: brandColours } : {}) }));
                }}>
                {selectedTheme && themePalettes(selectedTheme).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                {flexible && <option value="custom">Custom brand colours</option>}
              </select>
            </div>
            <div>
              <label htmlFor="merchant-theme-font">Typography</label>
              <select id="merchant-theme-font" name="font" value={design.font}
                onChange={event => setDesign(current => ({ ...current, font: event.target.value as typeof design.font }))}>
                {THEME_FONTS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </div>
          </div>
          {flexible && design.palette === "custom" && (
            <div className={editor.designOptions}>
              {([["canvas", "Background colour"], ["ink", "Text colour"], ["accent", "Accent colour"]] as const).map(([key, label]) => (
                <label key={key}>{label}
                  <input type="color" value={brandColours[key]}
                    onChange={event => setDesign(current => ({ ...current, colours: { ...brandColours, [key]: event.target.value } }))} />
                </label>
              ))}
            </div>
          )}
          {paletteError && <p role="alert">Choose background and text colours with at least 4.5:1 contrast to preview or save.</p>}
          {flexible && <input type="hidden" name="designOptions" value={merchantDesignOptions(design)} />}
          <div className={editor.previewActions}>
            {!paletteError && <Link className={styles.primary}
              href={`/platform/app/workspace/themes/${design.themeId}?${lookQuery}`}
              target="_blank" rel="noopener">Preview with my catalogue</Link>}
            <Link className={styles.onboardingSecondary} href={`${preview}?view=draft`} target="_blank" rel="noopener">View saved draft</Link>
            <Link className={styles.onboardingSecondary} href={preview} target="_blank" rel="noopener">View published Preview</Link>
          </div>
          <p>Saved draft: {savedTheme ?? "No theme saved"} · Published Preview: {publishedTheme ?? "No theme published"}</p>
        </section>
        {flexible && <StorefrontLayoutEditor layout={composition} products={layoutProducts}
          onChange={next => setDesign(current => ({ ...current, composition: next }))} />}
        <section id="storefront-homepage" className={editor.section} aria-labelledby="homepage-heading">
          <h2 id="homepage-heading">Homepage</h2>
          <label htmlFor="preview-headline">Homepage headline</label>
          <input id="preview-headline" name="headline" required maxLength={100} value={headline} onChange={event => setHeadline(event.target.value)} />
          <label htmlFor="preview-intro">Homepage introduction</label>
          <textarea id="preview-intro" name="intro" required maxLength={600} rows={4} value={intro} onChange={event => setIntro(event.target.value)} />
        </section>
        <section id="storefront-information" className={editor.section} aria-labelledby="store-info-heading">
          <h2 id="store-info-heading">Store information</h2>
          <label htmlFor="preview-about">About Us (optional)</label>
          <textarea id="preview-about" name="about" maxLength={merchantContentLimit} rows={4} value={about} onChange={event => setAbout(event.target.value)} />
          <label htmlFor="preview-contact">Contact Us email (optional)</label>
          <input id="preview-contact" name="contactEmail" type="email" maxLength={160} value={contactEmail} onChange={event => setContactEmail(event.target.value)} />
          <label htmlFor="preview-policies">Delivery and returns (optional)</label>
          <textarea id="preview-policies" name="deliveryAndReturns" maxLength={merchantContentLimit} rows={4}
            value={deliveryAndReturns} onChange={event => setDeliveryAndReturns(event.target.value)} />
        </section>
        <section id="storefront-navigation" className={editor.section} aria-labelledby="store-menu-heading">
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
        <StorefrontTabsEditor initialTabs={initialCopy?.tabs ?? []} olaArtwork={olaArtwork} />
        <div id="storefront-actions" className={editor.saveActions}>
          <button className={styles.onboardingSecondary} type="submit" disabled={Boolean(paletteError)} name="intent" value="save">Save storefront draft</button>
          <button className={styles.primary} type="submit" disabled={Boolean(paletteError)} name="intent" value="publish">Publish to private Preview</button>
        </div>
      </fieldset>
      {state.error && <p role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}
      {state.content.published && <p>Published Preview headline: {state.content.published.headline}</p>}
    </form>
  );
}
