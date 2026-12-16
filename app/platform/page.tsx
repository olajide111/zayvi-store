import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BarChart3, Package, PanelsTopLeft } from "lucide-react";
import styles from "./platform.module.css";

export const metadata: Metadata = {
  title: "Zayvi | Commerce for independent businesses",
  description: "Explore the Zayvi merchant pilot, from storefront design to orders, inventory and sales reporting.",
};

const features = [
  { icon: PanelsTopLeft, title: "Test changes before buyers see them", detail: "Edit your shop pages and test a checkout in a private storefront preview." },
  { icon: Package, title: "Know what needs your attention", detail: "See which recent orders are ready to dispatch and which have open returns in your seller workspace." },
  { icon: BarChart3, title: "Sell in two markets from one workspace", detail: "Manage products and delivery by country. Review UK orders in GBP and Nigeria orders in NGN." },
];

export default function PlatformHome() {
  return (
    <>
      <section className={styles.hero} aria-labelledby="platform-title">
        <div className={styles.heroCopy}>
          <p className={styles.kicker}>Commerce for independent businesses</p>
          <h1 id="platform-title">Open your shop.<br />Run it in one place<span>.</span></h1>
          <p className={styles.lead}>Set up your online storefront, manage orders and stock, and see how each market sells.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/platform/app">Open merchant app <ArrowRight size={17} aria-hidden /></Link>
            <Link className={styles.textLink} href="#how-it-works">See how setup works <ArrowRight size={16} aria-hidden /></Link>
          </div>
        </div>
        <figure className={styles.heroArt}>
          <Image src="/demo-photos/textiles-display.webp" alt="Patterned textiles arranged for a retail collection" fill priority sizes="(max-width: 760px) 100vw, 48vw" />
          <figcaption className={styles.artCaption}>Example shop · Fashion and textiles</figcaption>
        </figure>
      </section>

      <section id="features" className={styles.section}>
        <h2>From storefront to fulfilment</h2>
        <div className={styles.features}>
          {features.map(({ icon: Icon, title, detail }) => (
            <article key={title} className={styles.feature}>
              <Icon size={22} strokeWidth={1.6} aria-hidden />
              <h3>{title}</h3>
              <p>{detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="themes" className={styles.editorial}>
        <div className={styles.themePhoto}>
          <Image src="/demo-photos/denim.webp" alt="Denim product photography for an apparel collection" fill sizes="(max-width: 760px) 100vw, 45vw" />
        </div>
        <div className={styles.editorialCopy}>
          <p className={styles.kicker}>Themes and industries</p>
          <h2>A storefront built around your products</h2>
          <p>Explore catalogue layouts for fashion, home and speciality retail. Pilot merchants can see how a theme works with their own products before publishing.</p>
          <Link className={styles.textLink} href="/">View the Zayvi storefront example <ArrowRight size={17} aria-hidden /></Link>
        </div>
      </section>

      <section id="how-it-works" className={styles.section}>
        <h2>How the pilot works</h2>
        <ol className={styles.steps}>
          <li><h3>Open your merchant workspace</h3><p>Sign in as a returning merchant, create a Preview account when available or request pilot access.</p></li>
          <li><h3>Set up your shop</h3><p>Add products, configure delivery and preview a theme.</p></li>
          <li><h3>Test a checkout</h3><p>Check the order total and payment status with Square Sandbox for GBP or Kredal Pay test mode for NGN.</p></li>
        </ol>
        <div className={styles.actions}><Link className={styles.primary} href="/platform/app">Continue to merchant app <ArrowRight size={17} aria-hidden /></Link></div>
      </section>
      <section id="help" className={styles.faq}>
        <h2>Pilot questions</h2>
        <details><summary>What does it cost?</summary><p>Request pilot pricing when you enquire. We’ll confirm scope and fees before you commit.</p></details>
        <details><summary>Can I build an integration?</summary><p>Explore the proposed catalogue and order event formats in the <Link href="/platform/developers">developer preview</Link>.</p></details>
        <details><summary>How do I get help?</summary><p>Email <a href="mailto:hello@zayvi.store">hello@zayvi.store</a> with your question.</p></details>
      </section>
    </>
  );
}
