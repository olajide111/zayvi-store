import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DEFAULT_STORE_THEME } from "@/lib/default-store-pilot";
import { MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import { getMerchantPreviewSession } from "../merchant-session";
import MerchantAccountAction from "../onboarding/MerchantAccountAction";
import FirstProductDraft from "./FirstProductDraft";
import FirstProductForm from "./FirstProductForm";
import styles from "../../platform.module.css";

export const metadata: Metadata = { title: "Store workspace | Zayvi", robots: { index: false } };

export default async function MerchantWorkspace() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const product = await session.runtime.firstProduct.read(session.token).catch(() => undefined);

  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app/onboarding" className={styles.textLink}>Store setup</Link>
      <h1 className={styles.onboardingStoreName}>{store.name}<span>.</span></h1>
      <p className={styles.lead}>Start your catalogue with one product. You can review how it looks before launching.</p>
      <div className={styles.onboardingGrid}>
        <section id="first-product" className={styles.onboardingForm} aria-labelledby="first-product-heading">
          {product ? (
            <>
              <h2 id="first-product-heading">Your first product</h2>
              <FirstProductDraft product={product} storeName={store.name} />
            </>
          ) : product === undefined ? (
            <>
              <h2 id="first-product-heading">Add your first product</h2>
              <p role="status">The catalogue is unavailable in this Preview. Try again later.</p>
            </>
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
              <li>
                {product ? (
                  <Link className={styles.textLink} href="/platform/app/workspace/delivery">Set up delivery</Link>
                ) : <strong>Set up delivery</strong>}
              </li>
              <li>{product?.market === "NG" ? (
                <Link className={styles.textLink} href="/platform/app/workspace/payments">Connect payments</Link>
              ) : <strong>Connect payments</strong>}</li>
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
