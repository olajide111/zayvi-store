import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ArrowUpRight, Globe2, Search } from "lucide-react";
import ZayviWordmark from "@/components/ZayviWordmark";
import { callZayviAwsApi } from "@/lib/aws-api";
import { marketplaceBrowse, marketplaceBrowseHref, marketplaceSellers, type MarketplaceQuery } from "@/lib/marketplace";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import { marketCode, marketDetails, marketPath } from "@/lib/storefront-market";
import { resolveStorefrontMarket } from "@/lib/storefront-market-server";
import type { StorefrontProduct } from "@/lib/storefront-products";
import styles from "./marketplace.module.css";

export const metadata: Metadata = {
  title: "Zayvi Marketplace",
  robots: { index: false, follow: false },
};

export default async function Marketplace({ searchParams }: { searchParams: Promise<MarketplaceQuery> }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const query = await searchParams;
  const selection = await resolveStorefrontMarket(query.market).catch(() => null);
  const market = selection?.market ?? "GB";
  const unavailable = Boolean(selection?.unavailable || (query.market !== undefined && !marketCode(query.market)));
  const { currency, name: marketName } = marketDetails[market];
  const baseHref = marketplaceBrowseHref(market);
  const [response, olaListings] = selection && !unavailable ? await Promise.all([
    callZayviAwsApi(`/products?market=${market}`).catch(() => null),
    getMerchantPreviewRuntime()?.marketplace.listings(market).catch(() => null) ?? null,
  ]) : [null, null];

  const data = response?.data as { products?: StorefrontProduct[] } | null;
  const houseProducts = response?.ok && Array.isArray(data?.products) ? data.products : null;
  const { categories, sellers, results, filters } = marketplaceBrowse(market, query, houseProducts ?? [], olaListings ?? []);
  const hasCatalogue = houseProducts !== null || olaListings !== null;
  const partialCatalogue = hasCatalogue && (houseProducts === null || olaListings === null);
  const filtered = Boolean(filters.q || filters.seller || filters.category);
  const price = new Intl.NumberFormat(market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency });

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#marketplace-content">Skip to Marketplace</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href={baseHref} aria-label="Zayvi Marketplace home">
            <ZayviWordmark className={styles.logo} alt="" />
            <span>Marketplace</span>
          </Link>
          <nav aria-label="Zayvi navigation">
            <Link href={marketPath("/", market)}>Zayvi Store</Link>
            <Link className={styles.sell} href="/platform">Sell on Zayvi <ArrowUpRight size={15} aria-hidden /></Link>
          </nav>
        </div>
      </header>

      <main className={styles.main} id="marketplace-content" tabIndex={-1}>
        <div className={styles.intro}>
          <h1>Zayvi Marketplace</h1>
          {selection && (
            <nav className={styles.marketPicker} aria-label="Shopping market">
              <span><Globe2 size={16} aria-hidden /> Deliver to</span>
              <div>
                {selection.settings.enabledMarkets.map(code => (
                  <Link key={code}
                    href={marketplaceBrowseHref(code, { q: filters.q, sort: filters.sort })}
                    aria-current={!unavailable && market === code ? "page" : undefined}>
                    {marketDetails[code].name} <small>{marketDetails[code].currency}</small>
                  </Link>
                ))}
              </div>
            </nav>
          )}
        </div>

        {unavailable ? (
          <section className={styles.empty} aria-labelledby="market-unavailable">
            <h2 id="market-unavailable">Marketplace is unavailable in this market</h2>
            <p>Choose an available delivery market to see its products.</p>
          </section>
        ) : <>
          <form key={marketplaceBrowseHref(market, filters)} className={styles.filters} action="/marketplace"
            role="search" aria-label="Search marketplace products">
            <input type="hidden" name="market" value={market} />
            <label className={styles.search}>
              <span>Search products</span>
              <input name="q" type="search" placeholder="Product, category or seller" defaultValue={filters.q} maxLength={100} />
            </label>
            {categories.length > 0 && (
              <label>
                <span>Category</span>
                <select name="category" defaultValue={filters.category}>
                  <option value="">All categories</option>
                  {categories.map(category => <option key={category}>{category}</option>)}
                </select>
              </label>
            )}
            {sellers.length > 0 && (
              <label>
                <span>Seller</span>
                <select name="seller" defaultValue={filters.seller}>
                  <option value="">All sellers</option>
                  {sellers.map(seller => <option key={seller} value={seller}>{marketplaceSellers[seller]}</option>)}
                </select>
              </label>
            )}
            {hasCatalogue && (
              <label>
                <span>Sort</span>
                <select name="sort" defaultValue={filters.sort}>
                  <option value="recommended">Recommended</option>
                  <option value="price-low">Price: low to high</option>
                  <option value="price-high">Price: high to low</option>
                </select>
              </label>
            )}
            <button type="submit"><Search size={17} aria-hidden /> Search</button>
          </form>

          {categories.length > 0 && (
            <nav className={styles.categories} aria-label="Shop by category">
              {["", ...categories].map(category => (
                <Link key={category} href={marketplaceBrowseHref(market, { ...filters, category })}
                  aria-current={filters.category === category ? "page" : undefined}>
                  {category || "All products"}
                </Link>
              ))}
            </nav>
          )}

          <section className={styles.products} aria-labelledby="marketplace-results">
            <div className={styles.results}>
              <div>
                <h2 id="marketplace-results">{filters.category || "Shop products"}</h2>
                {hasCatalogue && <p>{results.length} {results.length === 1 ? "product" : "products"} in {marketName}</p>}
              </div>
              {(filtered || filters.sort !== "recommended") && <Link href={baseHref}>Clear filters</Link>}
            </div>
            {partialCatalogue && (
              <p className={styles.notice} role="status">Some listings are temporarily unavailable. You can still browse the products shown here.</p>
            )}
            {!hasCatalogue ? (
              <div className={styles.empty} role="status">
                <h3>The catalogue is temporarily unavailable</h3>
                <a href={marketplaceBrowseHref(market, filters)}>Try again <ArrowRight size={16} aria-hidden /></a>
              </div>
            ) : results.length === 0 ? (
              <div className={styles.empty}>
                <h3>{filtered ? "No products match your filters" : "No products available in this market yet"}</h3>
                {filtered
                  ? <Link href={baseHref}>Browse all products <ArrowRight size={16} aria-hidden /></Link>
                  : <Link href={marketPath("/", market)}>Browse Zayvi Store <ArrowRight size={16} aria-hidden /></Link>}
              </div>
            ) : (
              <ul className={styles.grid}>
                {results.map(product => {
                  const safeImage = product.image && (/^https:\/\//.test(product.image) || /^\/(?!\/)/.test(product.image))
                    ? product.image : undefined;
                  const fromOla = product.seller === "ola";
                  return (
                    <li key={`${product.seller}-${product.id}`} className={styles.card}>
                      {safeImage && (
                        <Link href={product.href} className={styles.photo} tabIndex={-1} aria-hidden="true">
                          <Image src={safeImage} alt="" fill unoptimized sizes="(max-width: 650px) 44vw, (max-width: 990px) 30vw, 24vw" />
                        </Link>
                      )}
                      <div className={styles.cardCopy}>
                        <Link className={styles.seller} href={marketplaceBrowseHref(market, { seller: product.seller })}>
                          Sold by {marketplaceSellers[product.seller]}
                        </Link>
                        <h3>{fromOla ? product.name : <Link href={product.href}>{product.name}</Link>}</h3>
                        <strong>{price.format(product.price)}</strong>
                        {fromOla && (
                          <>
                            <details>
                              <summary>Product details</summary>
                              <p>{product.description}</p>
                            </details>
                            <Link className={styles.checkout} href={product.href}>
                              Open Ola’s test checkout <ArrowUpRight size={16} aria-hidden />
                            </Link>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>}
      </main>

      <footer className={styles.footer}>
        <span>Zayvi Marketplace</span>
        <Link href="/platform">Merchant platform</Link>
      </footer>
    </div>
  );
}
