import { randomUUID } from "node:crypto";
import { Boxes, Link2, Shirt, Truck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { managedSourcingMethod, sourcingMethodLabels } from "@/lib/sourcing-methods";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { marketCode } from "@/lib/storefront-market";
import { parseMerchantCheckoutProduct } from "@/lib/merchant-first-product";
import { sourceCurrency, sourcingPage, sourcingPageSize } from "@/lib/merchant-sourcing";
import { getMerchantPreviewSession } from "../../merchant-session";
import { updateSellerSourcing } from "./actions";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";

const status = {
  requested: "Awaiting Zayvi review", offered: "Offer ready", declined: "Declined by Zayvi",
  accepted: "Catalogue draft created", closed: "Closed by you",
};

export default async function SourcingPage({ searchParams }: { searchParams: Promise<{ result?: string; page?: string; draft?: string | string[]; method?: string | string[]; market?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const { result, page, draft, method, market } = await searchParams;
  const current = sourcingPage(page);
  const requestedMethod = managedSourcingMethod(method);
  const draftId = parseMerchantCheckoutProduct(draft);
  const [store, requests, products] = await Promise.all([
    session.runtime.readStore(session.token).catch(() => null),
    session.runtime.sourcing.read(session.token, current).catch(() => null),
    draftId ? session.runtime.firstProduct.list(session.token).catch(() => null) : null,
  ]);
  if (!store) redirect("/platform/app/onboarding");
  const isHammy = isHammyMerchantStore(store);
  const productDraft = products?.find(product => product.id === draftId);
  const requestMarket = isHammy ? "GB" : productDraft?.market ?? marketCode(market) ?? "GB";
  const catalogueHref = `/platform/app/workspace/catalogue?market=${requestMarket}`;
  const sourcingHref = `?market=${requestMarket}`;
  const methods = [
    { key: "own", icon: Boxes, detail: "Sell stock you own or products you make under your brand.", href: `${catalogueHref}&source=own#first-product`, action: "Add your product" },
    { key: "print", icon: Shirt, detail: "Request a product to print with your artwork through Printful.", href: requests !== null ? `${sourcingHref}&method=print#request-product` : undefined, action: "Request a print product" },
    { key: "cj", icon: Truck, detail: "Review a CJ product’s price and delivery before accepting it.", href: requests !== null ? `${sourcingHref}&method=cj#request-product` : undefined, action: "Request a CJ product" },
    { key: "link", icon: Link2, detail: "Save a supplier link, exact variant and costs on a draft.", href: `${catalogueHref}&source=link#source-by-link`, action: "Add a supplier link" },
  ] as const;

  return (
    <main className={styles.innerPage}>
      <h1>Product sourcing<span>.</span></h1>
      <p className={styles.lead}>Tell Zayvi what you need. Review the supplier terms and add an offer you accept to your catalogue as a draft.</p>
      {!draftId && (
        <section className={workspace.section} aria-labelledby="merchant-sourcing-methods">
          <h2 id="merchant-sourcing-methods">Choose how to source</h2>
          <div className={`${workspace.cardGrid} ${workspace.sourcingOptions}`}>
            {methods.map(({ key, icon: Icon, detail, href, action }) => (
              <article className={workspace.card} key={key} data-selected={requestedMethod === key || undefined}>
                <span className={workspace.sourcingIcon} data-method={key}><Icon size={22} strokeWidth={1.7} aria-hidden /></span>
                <h3>{sourcingMethodLabels[key]}</h3>
                <p>{detail}</p>
                {href && <Link className={workspace.secondaryButton} href={href}>{action}</Link>}
              </article>
            ))}
          </div>
        </section>
      )}
      {result === "saved" && <p role="status">Request updated.</p>}
      {result === "unavailable" && <p role="alert">We couldn’t save that change. Check the fields and the current request status, then try again.</p>}
      {requests === null ? <p id="request-product" role="status">Product sourcing is temporarily unavailable.</p> : (
        <div className={styles.onboardingGrid}>
          <form key={`${requestedMethod}-${requestMarket}-${draftId}`} id="request-product" className={`${styles.onboardingForm} ${workspace.sourceRequestForm}`} action={updateSellerSourcing}>
            <h2>{requestedMethod === "print" ? "Request a print product" : "Request a product"}</h2>
            {productDraft ? (
              <p>Check the details below and add your maximum landed cost. An accepted offer creates its own catalogue draft.{" "}
                <Link href={`/platform/app/workspace/catalogue?draft=${encodeURIComponent(productDraft.id)}`} className={styles.textLink}>Open original draft</Link>
              </p>
            ) : draft !== undefined && <p role="status">The draft is unavailable. You can still enter the request details here.</p>}
            <input type="hidden" name="intent" value="request" />
            <input type="hidden" name="request" value={randomUUID()} />
            <label>Product<input name="product" required maxLength={120} defaultValue={productDraft?.name} /></label>
            <label>Market
              <select name="market" required defaultValue={requestMarket}>
                {Object.values(INITIAL_MARKETS).filter(item => !isHammy || item.countryCode === "GB").map(item => (
                  <option key={item.countryCode} value={item.countryCode}>{item.name} · {item.currency}</option>
                ))}
              </select>
            </label>
            <label>Preferred sourcing method
              <select name="method" defaultValue={requestedMethod ?? ""}>
                <option value="">Any Zayvi-reviewed supplier</option>
                <option value="print">{sourcingMethodLabels.print} · Printful</option>
                <option value="cj">{sourcingMethodLabels.cj}</option>
              </select>
            </label>
            <label>Maximum landed cost per unit in market currency<input name="budget" type="number" inputMode="decimal" min="0.01" step="0.01" max="99999999.99" required /></label>
            <label>Requirements<textarea name="details" maxLength={960} placeholder={requestedMethod === "print"
              ? "Include the product style, colours and where your artwork should go."
              : "Include quantities, variants and delivery requirements."} /></label>
            <button className={styles.primary}>Submit request</button>
          </form>
          <section className={styles.onboardingAside} aria-label="Recent sourcing requests">
            <h2>Recent requests</h2>
            {requests.length === 0 && <p>Your sourcing requests will appear here.</p>}
            {requests.map(request => (
              <article key={request.id} className={styles.onboardingForm}>
                <h3>{request.product}</h3>
                <p>{status[request.status]} · {request.market === "GB" ? "UK" : "Nigeria"} · Budget {sourceCurrency(request.market, request.budgetMinor)}</p>
                {request.details && <p>{request.details}</p>}
                {request.reviewNote && <p>{request.reviewNote}</p>}
                {request.offer && (
                  <>
                    <p><strong>{request.offer.name}</strong> from {request.offer.supplier}</p>
                    <p>{sourceCurrency(request.market, request.offer.landedMinor)} landed per unit · Minimum {request.offer.minimumUnits} · {request.offer.leadDays} days lead time</p>
                    <p>{request.offer.terms}</p>
                  </>
                )}
                {request.status === "offered" && (
                  <form action={updateSellerSourcing} className={styles.onboardingForm}>
                    <input type="hidden" name="intent" value="accept" />
                    <input type="hidden" name="request" value={request.id} />
                    <label>Customer price in market currency<input name="price" type="number" inputMode="decimal" min="0.01" step="0.01" max="99999999.99" required /></label>
                    <button className={styles.primary}>Accept and create draft</button>
                  </form>
                )}
                {(request.status === "offered" || request.status === "requested") && (
                  <form action={updateSellerSourcing}>
                    <input type="hidden" name="intent" value="close" />
                    <input type="hidden" name="request" value={request.id} />
                    <button className={styles.textLink}>{request.status === "offered" ? "Decline offer" : "Close request"}</button>
                  </form>
                )}
                {request.draftId && <Link className={workspace.secondaryButton} href={`/platform/app/workspace/catalogue?draft=${encodeURIComponent(request.draftId)}`}>Open draft</Link>}
              </article>
            ))}
          </section>
        </div>
      )}
      {requests && (current > 1 || requests.length === sourcingPageSize) && (
        <nav className={styles.actions} aria-label="Sourcing pages">
          {current > 1 && <Link className={styles.textLink} href={`${sourcingHref}&page=${current - 1}`}>Previous page</Link>}
          {requests.length === sourcingPageSize && current < 10_000 && <Link className={styles.textLink} href={`${sourcingHref}&page=${current + 1}`}>Next page</Link>}
        </nav>
      )}
    </main>
  );
}
