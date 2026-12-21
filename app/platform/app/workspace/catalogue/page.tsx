import { isOlaMarketplaceStore, marketplaceReviewStates } from "@/lib/marketplace-review";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { updateMarketplaceSubmission } from "./marketplace-actions";
import { merchantSalesChannels, supplierPlatforms } from "@/lib/merchant-first-product";
import { previewStockReleaseReasons } from "@/lib/merchant-preview-stock-history";
import { randomUUID } from "node:crypto";
import { ArrowLeft, Box, ChevronRight, Eye, Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { marketCode } from "@/lib/storefront-market";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { isOlaCollectionStore, isOlaProductPhotosTab, olaArtworkOverrides, olaProductPhoto } from "@/lib/ola-collection-designs";
import { getMerchantPreviewSession } from "../../merchant-session";
import FirstProductForm from "../FirstProductForm";
import MarketPicker from "@/components/MarketPicker";
import DescriptionForm from "./DescriptionForm";
import HammyListingEditor from "./HammyListingEditor";
import StockScheduleStatus from "./StockScheduleStatus";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";

const cataloguePath = "/platform/app/workspace/catalogue";

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ saved?: string; market?: string; source?: string; view?: string; draft?: string; listing?: string; hammyEdit?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding");
  const olaPhotos = isOlaCollectionStore(store);
  const olaMarketplace = isOlaMarketplaceStore(store.name);
  const isHammy = isHammyMerchantStore(store);
  const { saved, market, source, view, draft, listing, hammyEdit } = await searchParams;
  const showStockSchedule = olaPhotos && view !== "add" && !source && !draft;
  const [products, content, reviews, hammyCatalogue, stockSchedule] = await Promise.all([
    session.runtime.firstProduct.list(session.token).catch(() => null),
    olaPhotos ? session.runtime.content.read(session.token).catch(() => null) : null,
    olaMarketplace ? session.runtime.firstProduct.marketplaceRead(session.token).catch(() => null) : null,
    isHammy ? session.runtime.firstProduct.readHammy(session.token).catch(() => null) : null,
    showStockSchedule ? session.runtime.firstProduct.stockSchedule(session.token).catch(() => null) : null,
  ]);
  const draftPhotos = olaArtworkOverrides((content?.draft ?? content?.published)?.tabs?.find(tab => isOlaProductPhotosTab(tab.title))?.body);
  const publishedPhotos = olaArtworkOverrides(content?.published?.tabs?.find(tab => isOlaProductPhotosTab(tab.title))?.body);
  const preferredMarket = isHammy ? "GB" : marketCode(market);
  const preferredFulfilment = source === "own" ? "own_stock" : source === "link" ? "supplier_fulfilled" : undefined;
  const visibleProducts = products?.filter(product => !preferredMarket || product.market === preferredMarket) ?? [];
  const showAdd = view === "add" || Boolean(preferredFulfilment);
  const selectedDraft = showAdd ? undefined : visibleProducts.find(product => product.id === draft);
  const listHref = `${cataloguePath}${preferredMarket ? `?market=${preferredMarket}` : ""}`;
  const addHref = `${cataloguePath}?${new URLSearchParams({ view: "add", ...(preferredMarket && { market: preferredMarket }) })}#first-product`;
  const overviewHref = `/platform/app/workspace${preferredMarket ? `?market=${preferredMarket}` : ""}`;
  const addProductForm = products !== null && (
    <section id="first-product" className={`${styles.onboardingForm} ${workspace.catalogueCard}`} aria-labelledby="first-product-heading">
      <FirstProductForm key={`${preferredMarket}-${preferredFulfilment}`} storeName={store.name} inCatalogue
        requestId={products.length ? randomUUID() : undefined} preferredMarket={preferredMarket} preferredFulfilment={preferredFulfilment}
        ukOnly={isHammy} showSalesChannel={olaMarketplace}
        categories={[...new Set(products.map(product => product.category ?? product.industry))].sort()} />
    </section>
  );

  let draftEditor;
  if (selectedDraft) {
    const product = selectedDraft;
    const releaseHistory = await session.runtime.firstProduct.stockHistory(session.token, product.id).catch(() => null);
    const market = INITIAL_MARKETS[product.market];
    const marketPrice = new Intl.NumberFormat(market.locale, { style: "currency", currency: market.currency });
    const price = marketPrice.format(Number(product.price));
    const draftPhoto = olaProductPhoto(draftPhotos, product.id);
    const publishedPhoto = olaProductPhoto(publishedPhotos, product.id);
    const photoStatus = !content ? "Status unavailable" : draftPhoto !== publishedPhoto
      ? (draftPhoto ? "Draft change awaiting publication" : "Draft removal awaiting publication")
      : publishedPhoto ? "Assigned in published Preview" : "No photo assigned";
    const review = reviews?.find(item => item.draftId === product.id);
    const optedIn = product.salesChannel === "marketplace" || product.salesChannel === "both";
    const openReview = review && ["submitted", "approved", "published"].includes(review.state);
    const releasedAt = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", timeZoneName: "short",
    });
    draftEditor = (
      <article key={product.id} id={`draft-${product.id}`} className={`${styles.onboardingForm} ${workspace.catalogueCard} ${workspace.catalogueDraft}`}>
        <header className={workspace.catalogueDraftHeading}>
          <div><h2>{product.name}</h2><p>{market.name} · {price} · {product.category ?? product.industry}</p></div>
          <span className={workspace.catalogueStatus}>Draft</span>
        </header>
        {product.supplier && (
          <details>
            <summary>Source by Link · {supplierPlatforms[product.supplier.platform ?? "unknown"]}</summary>
            <p>Supplier: {product.supplier.company || "Unknown seller"}</p>
            <p>Item {marketPrice.format(Number(product.supplier.itemCost))} · Shipping {marketPrice.format(Number(product.supplier.shipping))}</p>
            <p>Price less supplier item and shipping costs: {marketPrice.format(Number(product.price) - Number(product.supplier.itemCost) - Number(product.supplier.shipping))}</p>
            {product.supplier.variant && <p>Variant or SKU: {product.supplier.variant}</p>}
            <a className={workspace.secondaryButton} href={product.supplier.url} target="_blank" rel="noopener noreferrer">Open supplier listing</a>
          </details>
        )}
        <DescriptionForm key={product.id} id={product.id} market={product.market} variants={product.variants} previewStockTotals={product.previewStockTotals}
          description={product.description} category={product.category} supplier={product.supplier} videoUrl={product.videoUrl}
          brand={product.brand} salesChannel={product.salesChannel} />
        {Boolean(releaseHistory?.length || product.variants?.length) && <section className={workspace.previewStockTotals}
          aria-labelledby={`${product.id}-hold-releases-heading`}>
          <h3 id={`${product.id}-hold-releases-heading`}>Recent test hold releases</h3>
          {releaseHistory === null ? <p role="status">Hold release history is temporarily unavailable.</p>
            : releaseHistory.length === 0 ? <p>There are no recorded releases for this product yet.</p>
            : <ul className={workspace.previewHoldHistory}>
              {releaseHistory.map(entry => <li key={entry.id}>
                <strong>{entry.sku}</strong>
                <span>{entry.provider === "square" ? "Square Sandbox" : "Kredal Pay Test"} · {previewStockReleaseReasons[entry.reason]}</span>
                <time dateTime={entry.recordedAt}>{releasedAt.format(new Date(entry.recordedAt))}</time>
              </li>)}
            </ul>}
        </section>}
        {olaMarketplace && (optedIn || openReview) && (
          <section aria-label="Marketplace review">
            <p><strong>Marketplace:</strong> {reviews === null ? "Status unavailable" :
              review ? (review.current || !openReview ? marketplaceReviewStates[review.state] : "Draft changed · review needed") : "Ready to submit"}</p>
            {review?.note && <p>{review.note}</p>}
            {reviews !== null && (
              <form action={updateMarketplaceSubmission}>
                <input type="hidden" name="draftId" value={product.id} />
                <input type="hidden" name="revision" value={review?.revision ?? ""} />
                {optedIn && (!openReview || !review.current) &&
                  <button className={workspace.secondaryButton} name="reviewAction" value="submit">Submit for Marketplace review</button>}
                {openReview && <button className={workspace.secondaryButton} name="reviewAction" value="withdraw">Withdraw Marketplace submission</button>}
              </form>
            )}
          </section>
        )}
        <Link className={workspace.secondaryButton} href={`/platform/app/workspace/sourcing?draft=${encodeURIComponent(product.id)}#request-product`}>
          Find a supplier for this product
        </Link>
        {olaPhotos && <details>
          <summary>Product photos · {photoStatus}</summary>
          <p>Use this filename when assigning a photo in the storefront editor.</p>
          <p><code>{product.id}.webp</code></p>
          <Link className={workspace.secondaryButton} href="/platform/app/workspace/content#catalogue-photo-guide">Open storefront photo settings</Link>
        </details>}
      </article>
    );
  }

  return (
    <main className={`${styles.innerPage} ${workspace.cataloguePage}`}>
      <Link className={workspace.catalogueBack} href={showAdd || selectedDraft ? listHref : overviewHref}>
        <ArrowLeft size={16} aria-hidden />{showAdd || selectedDraft ? "Back to catalogue" : "Back to store overview"}
      </Link>
      <div className={workspace.catalogueHeading}>
        <div>
          <h1>{selectedDraft ? "Edit product draft" : "Catalogue"}</h1>
          <p className={styles.lead}>{selectedDraft ? "Update how this product appears in buyer preview." : "Manage your products, drafts and sales channels."}</p>
        </div>
        {!showAdd && !selectedDraft && products !== null && <Link className={workspace.primaryButton} href={addHref}><Plus size={16} aria-hidden />Add a product</Link>}
      </div>
      {!showAdd && !selectedDraft && (
        <nav className={workspace.catalogueActions} aria-label="Catalogue tools">
          {isHammy && <Link className={workspace.secondaryButton} href="#hammy-listings">Hammy listings</Link>}
          <Link className={workspace.secondaryButton} href={`/platform/app/workspace/sourcing${preferredMarket ? `?market=${preferredMarket}` : ""}`}>Find suppliers</Link>
          <Link className={workspace.secondaryButton} href={`/platform/app/workspace/preview?market=${preferredMarket ?? "GB"}&shop=collections`}>Storefront preview <Eye size={15} aria-hidden /></Link>
          <Link className={workspace.secondaryButton} href={`/platform/app/workspace/preview?market=${preferredMarket ?? "GB"}&channel=marketplace`}>Marketplace preview <Eye size={15} aria-hidden /></Link>
        </nav>
      )}
      {showStockSchedule && <StockScheduleStatus status={stockSchedule} />}
      {isHammy && !showAdd && !selectedDraft && <HammyListingEditor catalogue={hammyCatalogue} result={hammyEdit} />}
      {listing === "saved" && <p role="status">Marketplace submission updated.</p>}
      {listing === "failed" && <p role="alert">The Marketplace submission could not be updated. Check the product and try again.</p>}
      {saved === "1" && <p className={workspace.banner} role="status">Product draft saved.</p>}
      {products === null ? (
        <p role="status">The catalogue is unavailable in this deployment.</p>
      ) : showAdd ? addProductForm : selectedDraft ? draftEditor : (
        <section id="product-drafts" className={workspace.catalogueList} aria-labelledby="product-drafts-heading">
          <div className={workspace.marketHeading}>
            <h2 id="product-drafts-heading">Product drafts</h2>
            {!isHammy && <MarketPicker action={`${cataloguePath}#product-drafts`} market={preferredMarket}
              markets={["GB", "NG"]} label="Filter drafts by market" allowAll />}
          </div>
          {draft && <p role="status">That draft is unavailable in this view.</p>}
          {visibleProducts.length ? (
            <ul className={workspace.catalogueRows}>
              {visibleProducts.map(product => {
                const market = INITIAL_MARKETS[product.market];
                const price = new Intl.NumberFormat(market.locale, { style: "currency", currency: market.currency }).format(Number(product.price));
                const params = new URLSearchParams({ draft: product.id, ...(preferredMarket && { market: preferredMarket }) });
                return (
                  <li key={product.id} id={`draft-${product.id}`}>
                    <div className={workspace.catalogueRowIdentity}>
                      <span className={workspace.catalogueRowIcon}><Box size={19} aria-hidden /></span>
                      <div><h3>{product.name}</h3><p>{market.name} · {product.category ?? product.industry}</p></div>
                    </div>
                    <div className={workspace.catalogueRowPrice}>
                      <strong>{price}</strong><p>{merchantSalesChannels[product.salesChannel ?? "storefront"]}</p>
                    </div>
                    <Link className={workspace.secondaryButton} href={`${cataloguePath}?${params}`} aria-label={`Edit draft: ${product.name}`}>
                      Edit draft <ChevronRight size={16} aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className={workspace.catalogueEmpty}>{products.length ? "There are no drafts in this market." : "Your product drafts will appear here after you save them."}</p>}
          {products.length === 100 && <p>Showing up to 100 product drafts.</p>}
        </section>
      )}
    </main>
  );
}
