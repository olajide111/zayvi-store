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

  const [product, ukDelivery, nigeriaDelivery] = await Promise.all([
    session.runtime.firstProduct.read(session.token).catch(() => undefined),
    session.runtime.delivery.read(session.token, "GB").catch(() => undefined),
    session.runtime.delivery.read(session.token, "NG").catch(() => undefined),
  ]);
  const paymentsAvailable = Boolean(nigeriaDelivery?.settings) && process.env.KREDAL_MODE === "test" &&
    Boolean(process.env.KREDAL_PLATFORM_KEY);
  const paymentSetup = paymentsAvailable
    ? await session.runtime.kredal.read(session.token).catch(() => undefined)
    : undefined;
  const paymentConnected = paymentSetup?.ready && paymentSetup.connection?.status === "active";
  const steps = [
    { title: "Catalogue", detail: product ? product.name : product === undefined ? "Status unavailable" : "Add a product to start selling", href: product ? "/platform/app/workspace/catalogue" : "#first-product", action: product ? "Manage catalogue" : "Add first product", complete: Boolean(product) },
    ...([
      ["GB", "UK delivery", ukDelivery],
      ["NG", "Nigeria delivery", nigeriaDelivery],
    ] as const).map(([market, title, delivery]) => ({
      title,
      detail: delivery?.settings?.area ?? (delivery === undefined ? "Status unavailable" : "Set your delivery area, fee and timing"),
      href: `/platform/app/workspace/delivery?market=${market}`,
      action: "Manage delivery",
      complete: Boolean(delivery?.settings),
    })),
    ...(nigeriaDelivery?.settings || product?.market === "NG" ? [{
      title: "Kredal Pay",
      detail: paymentConnected ? "Connected in test mode" : paymentSetup?.connection?.status === "pending" ? "Awaiting approval" : paymentSetup?.connection?.status === "revoked" ? "Connection revoked" : paymentsAvailable && paymentSetup === undefined ? "Status unavailable" : paymentsAvailable ? "Connect your test account" : "Test payments unavailable",
      href: "/platform/app/workspace/payments",
      action: "Manage payments",
      complete: Boolean(paymentConnected),
    }] : []),
  ];

  return (
    <div className={styles.innerPage}>
      <p>Seller workspace · Preview</p>
      <h1 className={styles.onboardingStoreName}>{store.name}<span>.</span></h1>
      <p className={styles.lead}>Set up your store and test what buyers will see.</p>
      <nav className={styles.actions} aria-label="Seller workspace">
        <Link className={styles.primary} href="/platform/app/workspace/preview">Preview store</Link>
        <Link className={styles.textLink} href={product ? "/platform/app/workspace/catalogue" : "#first-product"}>{product ? "Catalogue" : "Add first product"}</Link>
        <Link className={styles.textLink} href="/platform/app/workspace/content">Storefront content</Link>
        <Link className={styles.textLink} href="/platform/app/workspace/orders">Orders</Link>
        <Link className={styles.textLink} href="/platform/app/workspace/delivery">Delivery</Link>
        <Link className={styles.textLink} href="/platform/app/workspace/payments">Payments</Link>
        <Link className={styles.textLink} href="/platform/app/workspace/setup-guide">Setup guide</Link>
      </nav>
      <section className={styles.workspaceStatus} aria-labelledby="workspace-status">
        <h2 id="workspace-status">Selling setup</h2>
        <div className={styles.workspaceSteps}>
          {steps.map(({ title, detail, href, action, complete }) => (
            <article className={styles.workspaceStep} key={title}>
              <div><h3>{title}</h3>{complete && <span className={styles.workspaceComplete}>Set up</span>}</div>
              <p>{detail}</p>
              {href && <Link href={href} className={styles.textLink}>{action}</Link>}
            </article>
          ))}
        </div>
      </section>
      <section className={styles.workspaceStatus} aria-labelledby="test-checkouts">
        <h2 id="test-checkouts">Test checkout</h2>
        <div className={styles.workspaceSteps}>
          <article className={styles.workspaceStep}>
            <h3>United Kingdom · GBP</h3>
            <p>Run a sample order through Square Sandbox, or choose a UK product in your store preview.</p>
            <div className={styles.actions}>
              <Link className={styles.textLink} href="/platform/app/workspace/checkout?market=GB">Run UK sample checkout</Link>
              <Link className={styles.textLink} href="/platform/app/workspace/preview?market=GB">Preview UK products</Link>
            </div>
          </article>
          <article className={styles.workspaceStep}>
            <h3>Nigeria · NGN</h3>
            <p>{paymentConnected ? "Choose a Nigeria product to test checkout with Kredal Pay." : "Set Nigeria delivery and connect Kredal Pay before testing."}</p>
            <Link className={styles.textLink} href={paymentConnected ? "/platform/app/workspace/preview?market=NG" : "/platform/app/workspace/payments"}>
              {paymentConnected ? "Preview Nigeria products" : "Open Nigeria payment setup"}
            </Link>
          </article>
        </div>
      </section>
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
            <Link href="/platform/app/workspace/themes" className={styles.textLink}>Browse theme demos</Link>

          </section>
          <div className={styles.onboardingForm}>
            <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
          </div>
        </div>
      </div>
    </div>
  );
}
