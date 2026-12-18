import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, ChevronRight, Globe, Layers, ListChecks, Package, PanelsTopLeft, Route } from "lucide-react";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import s from "./merchant-marketing.module.css";

export const metadata: Metadata = {
  title: "Sell online with Zayvi | Storefronts for UK and Nigerian businesses",
  description: "Build a branded storefront and manage your catalogue, delivery and orders across the United Kingdom and Nigeria.",
};

const cases = [
  { icon: Layers, title: "Build a shop people recognise", detail: "Set your colours, photos and collections. Preview the design with your own products before publishing.", tone: "mint" },
  { icon: Package, title: "Keep orders moving", detail: "See what’s ready to dispatch and which orders have open returns. Manage products, fulfilment and pricing in one workspace.", tone: "peach" },
  { icon: Route, title: "Choose where you sell", detail: "Ola’s pilot can list on its own shop, Zayvi Marketplace, or both. Marketplace listings go through approval.", tone: "lilac" },
];

const sections = [
  { href: "#how-it-works", label: "How setup works", icon: ListChecks },
  { href: "#themes", label: "Explore themes", icon: PanelsTopLeft },
  { href: "#markets", label: "UK & Nigeria markets", icon: Globe },
];

export default function PlatformHome() {
  const preview = Boolean(getMerchantPreviewRuntime());
  const start = preview ? "/platform/app/onboarding?intent=signup" : "/platform/app#pilot-access";
  const startLabel = preview ? "Start your store" : "Request pilot access";
  return (
    <div className={s.marketing} data-merchant-marketing>
      <section className={s.hero} aria-labelledby="platform-title">
        <div className={s.heroCopy}>
          <h1 id="platform-title">Your shop. <em>Your way to sell.</em></h1>
          <p>Build a branded storefront and manage your products, delivery and orders from one workspace. Sell in the UK, Nigeria or both.</p>
          <div className={s.actions}>
            <Link className={s.primary} href={start}>{startLabel} <ArrowRight size={18} aria-hidden /></Link>
            <Link className={s.secondary} href={preview ? "/platform/app/onboarding?intent=signin" : "/platform/app"}>Merchant sign-in</Link>
          </div>
        </div>
        <div className={s.heroVisual}>
          <Image src="/platform-photos/merchant-marketplace-studio.webp" alt="Parcels, homewares and everyday accessories on a shop packing table" fill preload
            sizes="(max-width: 760px) 100vw, (max-width: 1312px) 52vw, 645px" />
        </div>
      </section>

      <nav className={s.sectionNav} aria-label="Explore the merchant platform">
        {sections.map(({ href, label, icon: Icon }) => (
          <a key={href} href={href}><Icon size={19} aria-hidden /><span>{label}</span><ChevronRight size={16} aria-hidden /></a>
        ))}
      </nav>

      <section className={s.features} id="features" aria-labelledby="features-title">
        <div className={s.sectionHeading}><h2 id="features-title">From your first product to your next order</h2></div>
        <div className={s.featureGrid}>
          {cases.map(({ icon: Icon, title, detail, tone }) => <article key={title} className={s.feature}>
            <span className={s.featureIcon} data-tone={tone}><Icon aria-hidden size={22} strokeWidth={1.7} /></span>
            <h3>{title}</h3><p>{detail}</p>
          </article>)}
        </div>
      </section>

      <section className={s.markets} id="markets" aria-labelledby="markets-title">
        <div className={s.marketIntro}>
          <h2 id="markets-title">A setup that fits each market</h2>
          <p>Set prices, delivery areas and fees for each country. Start with the market you can fulfil confidently.</p>
        </div>
        <div className={s.marketGrid}>
          <article><div className={s.marketTitle}><h3>United Kingdom</h3><span>GBP</span></div><p>Price in pounds and check the total with your UK delivery rules.</p><p className={s.marketProvider}><Check size={16} aria-hidden /> Square Sandbox checkout</p></article>
          <article><div className={s.marketTitle}><h3>Nigeria</h3><span>NGN</span></div><p>Price in naira and confirm delivery and your nominated payee.</p><p className={s.marketProvider}><Check size={16} aria-hidden /> Kredal Pay test checkout</p></article>
        </div>
        <p className={s.marketNote}>These checkout integrations are available in merchant Preview. Live selling is enabled separately after setup and payment checks.</p>
      </section>

      <section id="themes" className={s.editorial} aria-labelledby="themes-title">
        <div className={s.themePhoto}><Image src="/platform-photos/collection-still-life.webp" alt="Woven textiles and ceramics arranged for a storefront collection" fill
          sizes="(max-width: 760px) 100vw, (max-width: 1312px) 50vw, 630px" /></div>
        <div className={s.editorialCopy}>
          <h2 id="themes-title">Make the shop yours</h2>
          <p>Compare storefront designs on a phone, tablet and laptop using your own products. Edit your story, delivery information and returns policy.</p>
          <Link className={s.primary} href={preview ? "/platform/app/workspace/themes" : "/platform/app#pilot-access"}>{preview ? "Explore merchant themes" : "Ask about storefront design"} <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </section>

      <section id="how-it-works" className={s.setup} aria-labelledby="setup-title">
        <h2 id="setup-title">Get ready to sell</h2>
        <ol>
          <li><h3>Create your workspace</h3><p>Name your shop and verify your merchant account.</p></li>
          <li><h3>Set up one market</h3><p>Add a product, choose your storefront design and set delivery.</p></li>
          <li><h3>Test the buyer journey</h3><p>Verify the price and delivery fee, then run a test payment before taking real orders.</p></li>
        </ol>
        <Link className={s.primary} href={start}>{startLabel} <ArrowRight size={17} aria-hidden /></Link>
      </section>

      <section id="help" className={s.help} aria-labelledby="help-title">
        <h2 id="help-title">Questions before you start</h2>
        <div className={s.questions}>
          <details><summary>What does it cost? <ChevronDown size={17} aria-hidden /></summary><p>Pilot pricing is confirmed before you commit. Email <a href="mailto:hello@zayvi.store">hello@zayvi.store</a> with your market and what you plan to sell.</p></details>
          <details><summary>Will creating a Preview account open my shop to buyers? <ChevronDown size={17} aria-hidden /></summary><p>Your workspace and storefront remain in Preview while you set up products and test checkout.</p></details>
          <details><summary>Can my team build an integration? <ChevronDown size={17} aria-hidden /></summary><p>Review the <Link href="/platform/developers">developer preview</Link> for proposed catalogue and order event formats.</p></details>
        </div>
      </section>
    </div>
  );
}
