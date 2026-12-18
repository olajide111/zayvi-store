import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CircleCheck, CircleDashed, CircleHelp, Clock3 } from "lucide-react";
import { redirect } from "next/navigation";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import { isOnMerchantSalesChannel } from "@/lib/merchant-first-product";
import { resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { squareSandboxConfigured } from "@/lib/merchant-preview-connection";
import { MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import { getMerchantPreviewSession } from "../merchant-session";
import MerchantAccountAction from "../onboarding/MerchantAccountAction";
import ProductStartPanel from "./ProductStartPanel";
import StoreOperations from "./StoreOperations";
import styles from "../../platform.module.css";
import workspace from "./workspace.module.css";

export const metadata: Metadata = { title: "Store overview | Zayvi", robots: { index: false } };
const workspacePath = "/platform/app/workspace";
const markets = {
  GB: { label: "United Kingdom", currency: "GBP", provider: "Square Sandbox" },
  NG: { label: "Nigeria", currency: "NGN", provider: "Kredal Pay test mode" },
} as const;
type Status = "ready" | "needed" | "pending" | "unavailable";
const statusLabels = { ready: "Ready", needed: "To do", pending: "Pending", unavailable: "Unavailable" };
type Step = { title: string; detail: string; href: string; action: string; status: Status };

export default async function MerchantWorkspace({ searchParams }: { searchParams: Promise<{ market?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const [store, catalogue, recentOrders, content, query] = await Promise.all([
    session.runtime.readStore(session.token).catch(() => null),
    session.runtime.firstProduct.list(session.token).catch(() => null),
    session.runtime.readOrders(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
    searchParams,
  ]);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  // The provisioned Hammy store has a legacy internal name and a separate brand.
  const isHammy = isHammyMerchantStore(store);
  const storeHeading = isHammy && store.name === "My Store - Hammy" ? "Hammy Store" : store.name;
  const storefrontProducts = catalogue?.filter(item => isOnMerchantSalesChannel(item.salesChannel, "storefront"));
  const market = isHammy ? "GB" : query.market === "GB" || query.market === "NG" ? query.market
    : storefrontProducts?.find(item => item.isFirst)?.market ?? storefrontProducts?.[0]?.market ?? "GB";
  const { label, currency, provider } = markets[market];
  const products = storefrontProducts?.filter(product => product.market === market);
  const kredalEnabled = process.env.KREDAL_MODE === "test" && Boolean(process.env.KREDAL_PLATFORM_KEY);
  const [delivery, paymentSetup, hammyCatalogue] = await Promise.all([
    session.runtime.delivery.read(session.token, market).catch(() => undefined),
    market === "NG" && kredalEnabled ? session.runtime.kredal.read(session.token).catch(() => null) : null,
    isHammy ? session.runtime.firstProduct.readHammy(session.token).catch(() => null) : null,
  ]);
  const hammyListings = hammyCatalogue?.listings.filter(listing =>
    listing.status === "active" && listing.details && listing.ukPrice !== null).length ?? 0;
  const productCount = isHammy && hammyCatalogue === null ? undefined
    : products || hammyListings > 0 ? (products?.length ?? 0) + hammyListings : undefined;
  const activeKredal = paymentSetup?.ready && paymentSetup.connection?.status === "active" ? paymentSetup.connection : null;
  const payee = activeKredal ? kredalSellerBinding(
    await getKredalStoreConnection(activeKredal.id).catch(() => null), activeKredal.id, store,
  ) : null;
  const theme = resolveMerchantStorefrontDesign(content?.published?.design)?.theme.name;
  const paymentReady = market === "GB" ? squareSandboxConfigured() : payee === "active";
  const previewHref = `${workspacePath}/preview?market=${market}`;
  const catalogueHref = `${workspacePath}/catalogue?market=${market}`;
  const deliveryHref = `${workspacePath}/delivery?market=${market}`;
  const productCheckoutHref = products?.[0]
    ? `${workspacePath}/checkout?market=${market}&product=${encodeURIComponent(products[0].id)}` : previewHref;
  const testOrder = recentOrders?.some(order => order.preview && order.market === market && order.paymentStatus === "paid");
  const marketOrders = recentOrders?.filter(order => order.market === market) ?? (recentOrders === null ? null : []);
  const canTestOwnProduct = Boolean(products?.length && delivery?.settings && paymentReady);
  const paymentDetail = market === "GB" ? (paymentReady ? "Square Sandbox is available in Preview." : "Square Sandbox is unavailable in this deployment.")
    : paymentReady ? "Kredal Pay test payee verified."
    : activeKredal ? "Confirm the payee for this store."
    : paymentSetup?.connection?.status === "pending" ? "Approve your connection in Kredal Pay."
    : kredalEnabled ? "Connect the store’s Kredal Pay test account." : "Kredal Pay testing is unavailable in this deployment.";
  const steps: Step[] = [
    { title: "Products", detail: productCount === undefined ? "Catalogue status could not be loaded." : hammyListings
        ? `${hammyListings} existing UK ${hammyListings === 1 ? "listing" : "listings"} available in buyer preview.` : productCount
        ? `${productCount} ${productCount === 1 ? "draft available" : "drafts available"} in your own storefront preview.`
        : "Add a product with a price in the selected country.",
      href: hammyListings ? catalogueHref + "#hammy-listings" : productCount === 0 ? "#add-a-product" : catalogueHref,
      action: productCount ? "Manage products" : productCount === 0 ? "Add a product" : "Check catalogue",
      status: productCount === undefined ? "unavailable" : productCount ? "ready" : "needed" },
    { title: "Storefront", detail: theme ? `${theme} is published to your private buyer preview.` : content === null
        ? "Storefront status could not be loaded." : "Choose a design and publish it to your private Preview.",
      href: `${workspacePath}/content#storefront-design`, action: "Edit storefront",
      status: content === null ? "unavailable" : theme ? "ready" : "needed" },
    { title: "Delivery", detail: delivery === undefined ? "Delivery status could not be loaded."
        : delivery?.settings ? delivery.settings.area : `Set delivery coverage and fees for ${label}.`,
      href: deliveryHref, action: "Open delivery", status: delivery === undefined ? "unavailable" : delivery?.settings ? "ready" : "needed" },
    { title: "Test payments", detail: paymentDetail,
      href: market === "GB" ? "#checkout-tests" : `${workspacePath}/payments`,
      action: market === "GB" ? "Open UK payment test" : "Open payment setup",
      status: paymentReady ? "ready" : (market === "GB" || !kredalEnabled) ? "unavailable"
        : paymentSetup?.connection?.status === "pending" ? "pending" : "needed" },
  ];
  const next = steps.find(step => step.status !== "ready") ?? (testOrder
    ? { title: "Review your buyer experience", detail: "A paid Preview order is recorded for this market.", href: previewHref, action: "Open buyer preview" }
    : { title: "Run a checkout test", detail: "Check the order total, delivery fee and test payment.", href: "#checkout-tests", action: "Open checkout tests" });
  const readyCount = steps.filter(step => step.status === "ready").length;

  return (
    <div className={`${styles.innerPage} ${workspace.overview} ${workspace.merchantOverview}`}>
      <header className={workspace.heading}>
        <div><h1>{storeHeading}</h1><p>Set up your store and check what’s ready by market.</p></div>
        <div className={workspace.accountActions}>
          <Link className={workspace.secondaryButton} href={previewHref}>Buyer preview</Link>
          <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
        </div>
      </header>
      <nav className={workspace.marketTabs} aria-label="Workspace selling market">
        {Object.entries(markets).filter(([code]) => !isHammy || code === "GB").map(([code, item]) => (
          <Link key={code} href={`${workspacePath}?market=${code}`} aria-current={market === code ? "page" : undefined}>
            {item.label} <span>{item.currency}</span>
          </Link>
        ))}
      </nav>
      <ProductStartPanel market={market} catalogueHref={catalogueHref} />
      <section className={workspace.nextStep} aria-labelledby="workspace-next-step">
        <div><p className={workspace.nextLabel}>Next for {label}</p><h2 id="workspace-next-step">{next.title}</h2><p>{next.detail}</p>
          <div className={workspace.nextActions}><Link className={workspace.primaryButton} href={next.href}>{next.action} <ArrowRight size={17} aria-hidden /></Link></div>
        </div>
        <aside className={workspace.readiness} aria-label="Preview setup progress">
          <h3>Preview setup</h3><p>{readyCount} of {steps.length} steps ready</p>
          <progress aria-label="Store setup completion" value={readyCount} max={steps.length} />
        </aside>
      </section>
      <section className={workspace.section} id="first-product" aria-labelledby="workspace-status">
        <div className={workspace.progress}><h2 id="workspace-status">Setup checklist</h2><Link className={workspace.inlineLink} href={`${workspacePath}/setup-guide`}>Setup guide</Link></div>
        <ul className={workspace.setupRows}>
          {steps.map(step => {
            const Icon = step.status === "ready" ? CircleCheck : step.status === "unavailable" ? CircleHelp : step.status === "pending" ? Clock3 : CircleDashed;
            return <li key={step.title}><Icon size={21} aria-hidden /><div><h3>{step.title}</h3><p>{step.detail}</p></div>
              <span data-status={step.status} className={workspace.stepStatus}>{statusLabels[step.status]}</span>
              <Link href={step.href} className={workspace.inlineLink}>{step.action}</Link></li>;
          })}
        </ul>
      </section>
      <section className={workspace.checkoutPanel} id="checkout-tests" aria-labelledby="checkout-tests-heading">
        <div><h2 id="checkout-tests-heading">Checkout tests</h2><p>{label} · {currency} · {provider}. Test payments never charge customers.</p>
          {!canTestOwnProduct && <p>Complete delivery, product and test payment setup for {label} to test with your catalogue.</p>}
        </div>
        <div className={workspace.testActions}>
          {canTestOwnProduct && <Link className={workspace.primaryButton} href={productCheckoutHref}>Test a catalogue product</Link>}
          {market === "GB" && paymentReady && <Link className={workspace.secondaryButton} href={`${workspacePath}/checkout?market=GB`}>Run UK sample checkout</Link>}
          <Link className={workspace.inlineLink} href={`${workspacePath}/orders?view=test`}>View test orders</Link>
        </div>
      </section>
      <StoreOperations orders={marketOrders} market={market} />
    </div>
  );
}
