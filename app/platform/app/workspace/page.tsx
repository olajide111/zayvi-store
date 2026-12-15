import type { Metadata } from "next";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import Link from "next/link";
import { Info } from "lucide-react";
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
    { title: "Catalogue", detail: product ? `Draft saved · ${product.name}` : product === undefined ? "Status unavailable" : "Add your first product draft", href: product === null ? "#first-product" : "/platform/app/workspace/catalogue", action: product === null ? "Add first product" : "Manage catalogue", complete: Boolean(product) },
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
  const completedSteps = setupCards.filter(step => step.complete).length;
  const marketDelivery = product?.market === "NG" ? nigeriaDelivery : ukDelivery;
  const nextStep = product === undefined
    ? { title: "Check your catalogue", detail: "Product status is temporarily unavailable.", href: "/platform/app/workspace/catalogue", action: "Open catalogue" }
    : !product
      ? { title: "Add your first product", detail: "Choose where you sell and set a price in that market’s currency.", href: "#first-product", action: "Add a product" }
      : content && !content.published?.design
        ? { title: "Design your storefront", detail: "Choose a theme, organise your collections and publish a private buyer preview.", href: "/platform/app/workspace/content#storefront-design", action: "Design storefront" }
      : !marketDelivery?.settings
        ? { title: "Set delivery for your first market", detail: "Set the delivery area, fee and timing for your first product.", href: `/platform/app/workspace/delivery?market=${product.market}`, action: "Set up delivery" }
        : product.market === "NG" && !paymentConnected
          ? { title: "Set up Nigeria test payments", detail: "Prepare your Kredal Pay connection before testing a Nigeria order.", href: "/platform/app/workspace/payments", action: "Open payment setup" }
          : content === null
            ? { title: "Check your storefront design", detail: "The published design status is temporarily unavailable.", href: "/platform/app/workspace/content", action: "Open storefront editor" }
            : { title: "Review your storefront", detail: "Check your products and store information before running a test order.", href: "/platform/app/workspace/preview", action: "Open buyer preview" };

  return (
    <div className={`${styles.innerPage} ${workspace.overview}`}>
      <div className={workspace.heading}>
        <div>
          <p className={workspace.eyebrow}>{store.name}</p>
          <h1>Store overview</h1>
        </div>
        <div className={workspace.accountActions}>
          <Link className={workspace.secondaryButton} href="/platform/app/workspace/setup-guide">Setup guide</Link>
          <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
        </div>
      </div>
      <section className={workspace.nextStep} aria-labelledby="workspace-next-step">
        <div>
          <p className={workspace.nextLabel}>Next step</p>
          <h2 id="workspace-next-step">{nextStep.title}</h2>
          <p>{nextStep.detail}</p>
          <div className={workspace.nextActions}>
            <Link className={workspace.primaryButton} href={nextStep.href}>{nextStep.action}</Link>
            {nextStep.href !== "/platform/app/workspace/preview" && content?.published?.design && (
              <Link className={workspace.secondaryButton} href="/platform/app/workspace/preview">Open buyer preview</Link>
            )}
            {nextStep.href === "/platform/app/workspace/preview" && (
              <Link className={workspace.secondaryButton} href="#checkout-tests">Open checkout tests</Link>
            )}
          </div>
        </div>
        <aside className={workspace.readiness} aria-label="Setup progress">
          <h3>Launch preparation</h3>
          <p>{completedSteps} of {setupCards.length} setup steps complete</p>
          <progress aria-label="Store setup completion" value={completedSteps} max={setupCards.length} />
        </aside>
      </section>
      <section className={workspace.section} aria-labelledby="workspace-status">
        <div className={workspace.progress}>
          <h2 id="workspace-status">Store setup</h2>
        </div>
        <div className={workspace.cardGrid}>
          {setupCards.map(({ title, detail, href, action, complete }, index) => (
            <article className={workspace.card} key={title}>
              <div className={workspace.cardHeading}>
                <h3>{index + 1}. {title}</h3>
                {complete && <span className={styles.workspaceComplete}>Set up</span>}
              </div>
              <p>{detail}</p>
              <Link href={href} className={workspace.secondaryButton}>{action}</Link>
            </article>
          ))}
        </div>
      </section>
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
      <StoreOperations orders={recentOrders} />
      <section id="checkout-tests" className={workspace.testTools} aria-labelledby="checkout-tests-heading">
        <div className={workspace.testHeading}>
          <h2 id="checkout-tests-heading">Checkout tests</h2>
          <Link className={workspace.secondaryButton} href="/platform/app/workspace/orders?view=test">View test orders</Link>
        </div>
        <p className={workspace.banner}><Info size={17} aria-hidden="true" /> Preview payments use sandbox settings. Customers are never charged by these tests.</p>
        <div className={workspace.tests}>
          <article className={workspace.card}>
            <h3>United Kingdom · GBP</h3>
            <p>Run a sample order through Square Sandbox, or choose a UK product in your store preview.</p>
            <div className={workspace.testActions}>
              <Link className={workspace.primaryButton} href="/platform/app/workspace/checkout?market=GB">Run UK sample checkout</Link>
              <Link className={workspace.secondaryButton} href="/platform/app/workspace/preview?market=GB">Preview UK products</Link>
            </div>
          </article>
          <article className={workspace.card}>
            <h3>Nigeria · NGN</h3>
            <p>{paymentConnected ? "Choose a Nigeria product to test checkout with Kredal Pay." : "Set Nigeria delivery and connect Kredal Pay before testing."}</p>
            <Link className={workspace.primaryButton} href={paymentConnected ? "/platform/app/workspace/preview?market=NG" : "/platform/app/workspace/payments"}>
              {paymentConnected ? "Preview Nigeria products" : "Open Nigeria payment setup"}
            </Link>
          </article>
        </div>
      </section>
    </div>
  );
}
