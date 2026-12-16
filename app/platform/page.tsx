import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Layers, Package, Route } from "lucide-react";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import s from "./merchant-marketing.module.css";

export const metadata: Metadata = {
  title: "Sell online with Zayvi | Storefronts for UK and Nigerian businesses",
  description: "Build a branded storefront and manage your catalogue, delivery and orders across the United Kingdom and Nigeria.",
};

const cases = [
  { icon: Layers, title: "Build a shop people recognise", detail: "Use your colours, photos and collections to make the storefront feel like your business. Review changes with your own catalogue before publishing." },
  { icon: Package, title: "Know what needs action", detail: "See what’s ready to dispatch and which orders have open returns. Keep product, fulfilment and pricing decisions in one workspace." },
  { icon: Route, title: "Choose where products appear", detail: "For Ola’s pilot, select your own shop, Zayvi Marketplace, or both. Marketplace listings go through approval before they appear to buyers." },
];

export default function PlatformHome() {
  const preview = Boolean(getMerchantPreviewRuntime());
  const start = preview ? "/platform/app/onboarding?intent=signup" : "/platform/app#pilot-access";
  const startLabel = preview ? "Start your store" : "Request pilot access";
  return (
    <div className={s.marketing}>
      <section className={s.hero} aria-labelledby="platform-title">
        <div className={s.heroCopy}>
          <h1 id="platform-title">Your shop. <em>Your way to sell.</em></h1>
          <p>Build a storefront for your brand. Run your catalogue, delivery and orders from one merchant workspace, whether you sell in the UK, Nigeria or both.</p>
          <div className={s.actions}>
            <Link className={s.primary} href={start}>{startLabel} <ArrowRight size={18} aria-hidden /></Link>
            <Link className={s.secondary} href="/platform/app">Merchant sign-in</Link>
          </div>
          <a className={s.subLink} href="#how-it-works">See how setup works <ArrowRight size={15} aria-hidden /></a>
        </div>
        <figure className={s.heroVisual}>
          <Image src="/demo-photos/textiles-display.webp" alt="Your product photography can lead the storefront, like this West African textile collection." fill priority
            sizes="(max-width: 800px) 100vw, 46vw" />
          <figcaption className={s.visualCaption}><strong>Fashion &amp; textiles</strong><span>Example storefront collection</span></figcaption>
          <div className={s.visualCurrencies} aria-label="Supported pilot selling currencies"><span>UK · GBP</span><span>Nigeria · NGN</span></div>
        </figure>
      </section>

      <section className={s.features} id="features" aria-labelledby="features-title">
        <div className={s.sectionHeading}><h2 id="features-title">From your first product to your next order</h2></div>
        <div className={s.featureGrid}>
          {cases.map(({ icon: Icon, title, detail }) => <article key={title} className={s.feature}>
            <Icon aria-hidden size={24} strokeWidth={1.6} /><h3>{title}</h3><p>{detail}</p>
          </article>)}
        </div>
      </section>

      <section className={s.markets} id="markets" aria-labelledby="markets-title">
        <div className={s.marketIntro}>
          <h2 id="markets-title">A setup that fits each market</h2>
          <p>Set prices, delivery areas and fees for each country. Start with the market you can fulfil confidently.</p>
        </div>
        <div className={s.marketGrid}>
          <article><span>GBP</span><h3>United Kingdom</h3><p>Price in pounds and check the total with your UK delivery rules.</p><p className={s.marketProvider}><Check size={16} aria-hidden /> Square Sandbox checkout</p></article>
          <article><span>NGN</span><h3>Nigeria</h3><p>Price in naira and confirm delivery and your nominated payee.</p><p className={s.marketProvider}><Check size={16} aria-hidden /> Kredal Pay test checkout</p></article>
        </div>
        <p className={s.marketNote}>These checkout integrations are available in merchant Preview. Live selling is enabled separately after setup and payment checks.</p>
      </section>

      <section id="themes" className={s.editorial} aria-labelledby="themes-title">
        <div className={s.themePhoto}><Image src="/demo-photos/denim.webp" alt="Example apparel product photography" fill sizes="(max-width: 800px) 100vw, 45vw" /></div>
        <div><h2 id="themes-title">Make the shop yours</h2><p>Compare storefront designs on a phone, tablet and laptop, using your own products. Edit the pages buyers need, including your story, delivery and returns.</p>
          <Link className={s.subLink} href={preview ? "/platform/app/workspace/themes" : "/platform/app#pilot-access"}>{preview ? "Explore merchant themes" : "Ask about storefront design"} <ArrowRight size={16} aria-hidden /></Link></div>
      </section>

      <section id="how-it-works" className={s.setup} aria-labelledby="setup-title">
        <h2 id="setup-title">Get ready to sell</h2>
        <ol>
          <li><h3>Create your workspace</h3><p>Name your shop and verify your merchant account.</p></li>
          <li><h3>Set up one market</h3><p>Add a product, choose your storefront design and set delivery.</p></li>
          <li><h3>Check the buyer journey</h3><p>Verify the price, delivery fee and test payment before taking real orders.</p></li>
        </ol>
        <Link className={s.primary} href={start}>{startLabel} <ArrowRight size={17} aria-hidden /></Link>
      </section>

      <section id="help" className={s.help} aria-labelledby="help-title">
        <h2 id="help-title">Questions before you start</h2>
        <details><summary>What does it cost?</summary><p>Pilot pricing is confirmed before you commit. Email <a href="mailto:hello@zayvi.store">hello@zayvi.store</a> with your market and what you plan to sell.</p></details>
        <details><summary>Will creating a Preview account open my shop to buyers?</summary><p>Your workspace and storefront remain in Preview while you set up products and test checkout.</p></details>
        <details><summary>Can my team build an integration?</summary><p>Review the <Link href="/platform/developers">developer preview</Link> for proposed catalogue and order event formats.</p></details>
      </section>
    </div>
  );
}
