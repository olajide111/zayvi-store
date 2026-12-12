import type { Metadata } from "next";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import Link from "next/link";
import { redirect } from "next/navigation";
import { resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import { getMerchantPreviewSession } from "../merchant-session";
import MerchantAccountAction from "../onboarding/MerchantAccountAction";
import FirstProductForm from "./FirstProductForm";
import StoreOperations from "./StoreOperations";
import styles from "../../platform.module.css";
import workspace from "./workspace.module.css";

export const metadata: Metadata = { title: "Store workspace | Zayvi", robots: { index: false } };

export default async function MerchantWorkspace() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const [product, ukDelivery, nigeriaDelivery, recentOrders, content] = await Promise.all([
    session.runtime.firstProduct.read(session.token).catch(() => undefined),
    session.runtime.delivery.read(session.token, "GB").catch(() => undefined),
    session.runtime.delivery.read(session.token, "NG").catch(() => undefined),
    session.runtime.readOrders(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
  ]);
  const paymentsAvailable = Boolean(nigeriaDelivery?.settings) && process.env.KREDAL_MODE === "test" &&
    Boolean(process.env.KREDAL_PLATFORM_KEY);
  const paymentSetup = paymentsAvailable
    ? await session.runtime.kredal.read(session.token).catch(() => undefined)
    : undefined;
  const activeConnection = paymentSetup?.ready && paymentSetup.connection?.status === "active"
    ? paymentSetup.connection : null;
  const paymentConnected = activeConnection ? kredalSellerBinding(
    await getKredalStoreConnection(activeConnection.id).catch(() => null), activeConnection.id, store,
  ) === "active" : false;
  const theme = resolveMerchantStorefrontDesign(content?.published?.design)?.theme.name;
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
    {
      title: "Storefront design",
      detail: theme ? `${theme} · Published to private preview` : content === null
        ? "Design status unavailable" : "Choose a theme and publish a buyer preview",
      href: "/platform/app/workspace/content#storefront-design",
      action: "Design storefront",
      complete: Boolean(content?.published?.design),
    },
    ...(nigeriaDelivery?.settings || product?.market === "NG" ? [{
      title: "Kredal Pay",
      detail: paymentConnected ? "Connected in test mode" : activeConnection ? "Payee verification required" : paymentSetup?.connection?.status === "pending" ? "Awaiting approval" : paymentSetup?.connection?.status === "revoked" ? "Connection revoked" : paymentsAvailable && paymentSetup === undefined ? "Status unavailable" : paymentsAvailable ? "Connect your test account" : "Test payments unavailable",
      href: "/platform/app/workspace/payments",
      action: "Manage payments",
      complete: Boolean(paymentConnected),
    }] : []),
  ];

  const setupCards = [steps[0], steps[3], ...steps.slice(1, 3), ...steps.slice(4)];
  const marketDelivery = product?.market === "NG" ? nigeriaDelivery : ukDelivery;
  const nextStep = product === undefined
    ? { title: "Check your catalogue", detail: "Product status is temporarily unavailable.", href: "/platform/app/workspace/catalogue", action: "Open catalogue" }
    : !product
      ? { title: "Add your first product", detail: "Choose where you sell and set a price in that market’s currency.", href: "#first-product", action: "Add a product" }
      : !marketDelivery?.settings
        ? { title: "Set delivery for your first market", detail: "Set the delivery area, fee and timing for your first product.", href: `/platform/app/workspace/delivery?market=${product.market}`, action: "Set up delivery" }
        : product.market === "NG" && !paymentConnected
          ? { title: "Set up Nigeria test payments", detail: "Prepare your Kredal Pay connection before testing a Nigeria order.", href: "/platform/app/workspace/payments", action: "Open payment setup" }
          : content && !content.published?.design
            ? { title: "Design your storefront", detail: "Choose a theme and publish your store information to private Preview.", href: "/platform/app/workspace/content#storefront-design", action: "Choose a theme" }
            : { title: "Review your storefront", detail: "Check your products and store information before running a test order.", href: "/platform/app/workspace/preview", action: "Open buyer preview" };

  return (
    <div className={`${styles.innerPage} ${workspace.overview}`}>
      <div className={workspace.heading}>
        <div>
          <p className={workspace.eyebrow}>Merchant workspace</p>
          <h1 className={styles.onboardingStoreName}>{store.name}<span>.</span></h1>
        </div>
        <div className={workspace.accountActions}>
          <Link className={workspace.secondaryButton} href="/platform/app/workspace/setup-guide">Setup guide</Link>
          <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
        </div>
      </div>
      <section className={workspace.nextStep} aria-labelledby="workspace-next-step">
        <p className={workspace.eyebrow}>Next step</p>
        <h2 id="workspace-next-step">{nextStep.title}</h2>
        <p>{nextStep.detail}</p>
        <div className={workspace.nextActions}>
          <Link className={workspace.primaryButton} href={nextStep.href}>{nextStep.action}</Link>

        </div>
      </section>
      <section className={workspace.section} aria-labelledby="workspace-status">
        <h2 id="workspace-status">Store setup</h2>
        <div className={workspace.cardGrid}>
          {setupCards.map(({ title, detail, href, action, complete }) => (
            <article className={workspace.card} key={title}>
              <div className={workspace.cardHeading}><h3>{title}</h3>{complete && <span className={styles.workspaceComplete}>Ready</span>}</div>
              <p>{detail}</p>
              <Link href={href} className={workspace.secondaryButton}>{action}</Link>
            </article>
          ))}
        </div>
      </section>
      {(nextStep.href !== "/platform/app/workspace/preview") && (
        <Link className={workspace.secondaryButton} href="/platform/app/workspace/preview">Open buyer preview</Link>
      )}
      <StoreOperations orders={recentOrders} />
      <details className={workspace.testTools}>
        <summary>Test checkout</summary>
        <div className={workspace.tests}>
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
        </div>
      </details>
      {!product && (
        <section id="first-product" className={styles.onboardingForm} aria-labelledby="first-product-heading">
          {product === undefined ? (
            <>
              <h2 id="first-product-heading">First product</h2>
              <p role="status">The catalogue is temporarily unavailable.</p>
            </>
          ) : <FirstProductForm storeName={store.name} />}
        </section>
      )}
    </div>
  );
}
