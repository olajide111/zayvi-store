import { isOlaMarketplaceStore, marketplaceReviewStates } from "@/lib/marketplace-review";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { updateMarketplaceSubmission } from "./marketplace-actions";
import { merchantSalesChannels, supplierPlatforms } from "@/lib/merchant-first-product";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { marketCode } from "@/lib/storefront-market";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { isOlaCollectionStore, isOlaProductPhotosTab, olaArtworkOverrides, olaProductPhoto } from "@/lib/ola-collection-designs";
import { getMerchantPreviewSession } from "../../merchant-session";
import FirstProductForm from "../FirstProductForm";
import DescriptionForm from "./DescriptionForm";
import HammyListingEditor from "./HammyListingEditor";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";

const cataloguePath = "/platform/app/workspace/catalogue";
const catalogueMarkets = [null, "GB", "NG"] as const;

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ saved?: string; market?: string; source?: string; listing?: string; hammyEdit?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding");
  const olaPhotos = isOlaCollectionStore(store);
  const olaMarketplace = isOlaMarketplaceStore(store.name);
  const isHammy = isHammyMerchantStore(store);
  const [products, content, reviews, hammyCatalogue] = await Promise.all([
    session.runtime.firstProduct.list(session.token).catch(() => null),
    olaPhotos ? session.runtime.content.read(session.token).catch(() => null) : null,
    olaMarketplace ? session.runtime.firstProduct.marketplaceRead(session.token).catch(() => null) : null,
    isHammy ? session.runtime.firstProduct.readHammy(session.token).catch(() => null) : null,
  ]);
  const draftPhotos = olaArtworkOverrides((content?.draft ?? content?.published)?.tabs?.find(tab => isOlaProductPhotosTab(tab.title))?.body);
  const publishedPhotos = olaArtworkOverrides(content?.published?.tabs?.find(tab => isOlaProductPhotosTab(tab.title))?.body);
  const { saved, market, source, listing, hammyEdit } = await searchParams;
  const preferredMarket = isHammy ? "GB" : marketCode(market);
  const preferredFulfilment = source === "own" ? "own_stock" : source === "link" ? "supplier_fulfilled" : undefined;
  const visibleProducts = products?.filter(product => !preferredMarket || product.market === preferredMarket) ?? [];
  const addProductForm = products !== null && (
    <section id="first-product" className={`${styles.onboardingForm} ${workspace.catalogueCard}`} aria-labelledby="first-product-heading">
      <FirstProductForm key={`${preferredMarket}-${preferredFulfilment}`} storeName={store.name} inCatalogue
        requestId={products.length ? randomUUID() : undefined} preferredMarket={preferredMarket} preferredFulfilment={preferredFulfilment}
        ukOnly={isHammy} showSalesChannel={olaMarketplace}
        categories={[...new Set(products.map(product => product.category ?? product.industry))].sort()} />
    </section>
  );

  return (
    <main className={`${styles.innerPage} ${workspace.cataloguePage}`}>
      <Link className={styles.textLink} href={`/platform/app/workspace${preferredMarket ? `?market=${preferredMarket}` : ""}`}>Back to store overview</Link>
      <h1>Catalogue<span>.</span></h1>
      <p className={styles.lead}>{isHammy ? "Manage Hammy’s UK listings and product drafts in one place." : "Add product drafts for the UK or Nigeria. Review your products and descriptions in your private buyer preview."}</p>
      <div className={workspace.catalogueActions}>
        {isHammy && <Link className={workspace.secondaryButton} href="#hammy-listings">Existing Hammy listings</Link>}
        <Link className={workspace.secondaryButton} href={`/platform/app/workspace/sourcing${preferredMarket ? `?market=${preferredMarket}` : ""}`}>Request products or review supplier offers</Link>
        <Link className={workspace.secondaryButton} href={`/platform/app/workspace/preview?market=${preferredMarket ?? "GB"}&shop=collections`}>Own storefront preview</Link>
        <Link className={workspace.secondaryButton} href={`/platform/app/workspace/preview?market=${preferredMarket ?? "GB"}&channel=marketplace`}>Marketplace listings preview</Link>
        {products && products.length > 0 && <Link className={workspace.secondaryButton} href="#product-drafts">View product drafts</Link>}
      </div>
      {isHammy && <HammyListingEditor catalogue={hammyCatalogue} result={hammyEdit} />}
      {listing === "saved" && <p role="status">Marketplace submission updated.</p>}
      {listing === "failed" && <p role="alert">The Marketplace submission could not be updated. Check the product and try again.</p>}
      {products === null ? (
        <p role="status">The catalogue is unavailable in this deployment.</p>
      ) : products.length === 0 ? addProductForm : (
        <>
          {saved === "1" && (
            <div className={styles.actions}>
              <p role="status">Product draft saved.</p>
              {preferredMarket && <Link className={styles.textLink} href={`/platform/app/workspace/preview?market=${preferredMarket}&shop=collections`}>Preview this market</Link>}
            </div>
          )}
          <div className={workspace.catalogueStack}>
            {addProductForm}
            <section id="product-drafts" className={styles.onboardingAside} aria-label="Product drafts">
              <h2>Product drafts</h2>
              {!isHammy && <nav className={workspace.tabs} aria-label="Filter drafts by market">
                {catalogueMarkets.map(filter => {
                  const selected = filter === (preferredMarket ?? null);
                  return (
                    <Link key={filter ?? "all"} href={filter ? `${cataloguePath}?market=${filter}` : cataloguePath}
                      aria-current={selected ? "page" : undefined}>
                      {filter ? INITIAL_MARKETS[filter].name : "All markets"}
                    </Link>
                  );
                })}
              </nav>}
              {visibleProducts.length === 0 && <p role="status">There are no drafts in this market among the products loaded.</p>}
              {visibleProducts.map(product => {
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
                return (
                  <article key={product.id} id={`draft-${product.id}`} className={`${styles.onboardingForm} ${workspace.catalogueCard} ${workspace.catalogueDraft}`}>
                    <h3>{product.name}</h3>
                    <p>{market.name} · {price} · {product.category ?? product.industry} · Draft · {merchantSalesChannels[product.salesChannel ?? "storefront"]}</p>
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
                    <DescriptionForm id={product.id} description={product.description} category={product.category} supplier={product.supplier} videoUrl={product.videoUrl} brand={product.brand} salesChannel={product.salesChannel} />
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
              })}
              {products.length === 100 && <p>Showing up to 100 product drafts.</p>}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
