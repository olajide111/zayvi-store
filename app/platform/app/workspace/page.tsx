import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { merchantFulfilmentOptions } from "@/lib/merchant-first-product";
import { DEFAULT_STORE_THEME } from "@/lib/default-store-pilot";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import { getMerchantPreviewSession } from "../merchant-session";
import MerchantAccountAction from "../onboarding/MerchantAccountAction";
import FirstProductForm from "./FirstProductForm";
import styles from "../../platform.module.css";

export const metadata: Metadata = { title: "Store workspace | Zayvi", robots: { index: false } };

export default async function MerchantWorkspace() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const product = await session.runtime.firstProduct.read(session.token).catch(() => undefined);
  const market = product && INITIAL_MARKETS[product.market];
  const price = product && market && new Intl.NumberFormat(market.locale, {
    style: "currency", currency: market.currency,
  }).format(Number(product.price));

  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app/onboarding" className={styles.textLink}>Store setup</Link>
      <h1 className={styles.onboardingStoreName}>{store.name}<span>.</span></h1>
      <p className={styles.lead}>Start your catalogue with one product. You can review how it looks before launching.</p>
      <div className={styles.onboardingGrid}>
        <section id="first-product" className={styles.onboardingForm} aria-labelledby="first-product-heading">
          <h2 id="first-product-heading">{product ? "Your first product" : "Add your first product"}</h2>
          {product && market ? (
            <>
              <p>{product.name} is saved in your catalogue as an unpublished draft.</p>
              <dl className={styles.onboardingSummary}>
                <div><dt>Market</dt><dd>{market.name}</dd></div>
                <div><dt>Price</dt><dd>{price}</dd></div>
                <div><dt>Fulfilment</dt><dd>{merchantFulfilmentOptions[product.fulfilment]}</dd></div>
              </dl>
              <details className={styles.onboardingRecovery}>
                <summary>Preview product in {DEFAULT_STORE_THEME.name}</summary>
                <div className={styles.merchantProductPreview} style={{ background: DEFAULT_STORE_THEME.canvas, color: DEFAULT_STORE_THEME.ink }}>
                  <p>{store.name}</p>
                  <div className={styles.merchantProductPlaceholder}>Product photo goes here</div>
                  <h3>{product.name}</h3>
                  <p style={{ color: DEFAULT_STORE_THEME.accent }}>{price}</p>
                  {product.description && <p>{product.description}</p>}
                </div>
              </details>
            </>
          ) : product === undefined ? (
            <p role="status">The catalogue is unavailable in this Preview. Try again later.</p>
          ) : (
            <FirstProductForm storeName={store.name} />
          )}
        </section>
        <div className={styles.onboardingAside}>
          <section className={styles.onboardingChecklist} aria-labelledby="starter-heading">
            <h2 id="starter-heading">Store setup</h2>
            <dl className={styles.onboardingSummary}>
              <div><dt>Store status</dt><dd>{store.status === "draft" ? "Draft" : "Active"}</dd></div>
              <div><dt>Starter theme</dt><dd>{DEFAULT_STORE_THEME.name}</dd></div>
            </dl>
            <ol>
              <li><strong>{product ? "First product saved" : "Add your first product"}</strong></li>
              <li><strong>Set up delivery and payments</strong><p>These tools are still in preparation for Merchant Preview.</p></li>
              <li><strong>Preview your store and place a test order</strong></li>
            </ol>
          </section>
          <div className={styles.onboardingForm}>
            <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
          </div>
        </div>
      </div>
    </div>
  );
}
