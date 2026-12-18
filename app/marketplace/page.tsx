import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, ImageIcon, Search } from "lucide-react";
import ZayviWordmark from "@/components/ZayviWordmark";
import { callZayviAwsApi } from "@/lib/aws-api";
import { isMarketplaceProduct, marketplaceProductHref, olaMarketplaceCheckoutHref } from "@/lib/marketplace";
import { marketDetails, marketPath } from "@/lib/storefront-market";
import { resolveStorefrontMarket } from "@/lib/storefront-market-server";
import type { StorefrontProduct } from "@/lib/storefront-products";
import styles from "./marketplace.module.css";

export const metadata: Metadata = {
  title: "Zayvi Marketplace",
  robots: { index: false, follow: false },
};

type SearchParams = { market?: string; q?: string; category?: string };

export default async function Marketplace({ searchParams }: { searchParams: Promise<SearchParams> }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const query = await searchParams;
  const selection = await resolveStorefrontMarket(query.market).catch(() => null);
  const market = selection?.market ?? "GB";
  const { currency, name: marketName } = marketDetails[market];
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";

  // The existing products endpoint serves Zayvi Store only. Private merchant
  // storefront previews and Hammy's review catalogue use separate sources.
  const [response, olaListings] = selection ? await Promise.all([
    callZayviAwsApi(`/products?market=${market}`),
    getMerchantPreviewRuntime()?.marketplace.listings(market).catch(() => []) ?? [],
  ]) : [null, []];
  const data = response?.data as { products?: StorefrontProduct[] } | null;
  const products = (Array.isArray(data?.products) ? data.products : [])
    .filter(product => isMarketplaceProduct(product, market));
  const categories = [...new Set([...products, ...olaListings].map(product => product.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const category = typeof query.category === "string" && categories.includes(query.category) ? query.category : "";
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  const displayed = products.filter(product =>
    (!category || product.category === category) &&
    terms.every(term => `${product.name} ${product.category} ${product.desc} Zayvi Store`.toLowerCase().includes(term))
  );
  const olaDisplayed = olaListings.filter(product =>
    (!category || product.category === category) &&
    terms.every(term => `${product.name} ${product.category} ${product.description} Ola`.toLowerCase().includes(term))
  );
  const count = displayed.length + olaDisplayed.length;
  const hasHouseCatalogue = response?.ok && Array.isArray(data?.products);
  const price = new Intl.NumberFormat(market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency });

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#marketplace-products">Skip to products</a>
      <header className={styles.header}>
        <Link href={marketPath("/marketplace", market)} aria-label="Zayvi Marketplace">
          <ZayviWordmark className={styles.logo} />
        </Link>
        <nav aria-label="Zayvi navigation">
          <Link href={marketPath("/", market)}>Zayvi Store</Link>
          <Link href="/platform">Sell on Zayvi <ArrowUpRight size={15} aria-hidden /></Link>
        </nav>
      </header>
      <main id="marketplace-products" className={styles.main}>
        <section className={styles.masthead} aria-labelledby="marketplace-title">
          <div>
            <h1 id="marketplace-title">Zayvi Marketplace</h1>
            <p>Browse products and visit the store that sells them.</p>
          </div>
          <nav className={styles.markets} aria-label="Shopping market">
            {(selection?.settings.enabledMarkets ?? []).map(code => (
              <Link key={code} href={marketPath("/marketplace", code)} aria-current={market === code ? "page" : undefined}>
                {marketDetails[code].name} <span>{marketDetails[code].currency}</span>
              </Link>
            ))}
          </nav>
        </section>
        <form className={styles.filters} action="/marketplace" role="search" aria-label="Search marketplace products">
          <input type="hidden" name="market" value={market} />
          <label className={styles.search}>
            <span>Search products</span>
            <input name="q" type="search" placeholder="Product, category or store" defaultValue={search} maxLength={100} />
          </label>
          <label>
            <span>Category</span>
            <select name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.map(item => <option key={item}>{item}</option>)}
            </select>
          </label>
          <button type="submit"><Search size={17} aria-hidden /> Search</button>
        </form>
        {!hasHouseCatalogue && !olaListings.length ? (
          <div className={styles.empty} role="status">
            <h2>The catalogue is temporarily unavailable</h2>
            <Link href={marketPath("/marketplace", market)}>Try again</Link>
          </div>
        ) : <>
          <div className={styles.results}>
            <h2>{count} {count === 1 ? "product" : "products"} <span>in {marketName}</span></h2>
            {(search || category) && <Link href={marketPath("/marketplace", market)}>Clear filters</Link>}
          </div>
          {count === 0 ? (
            <div className={styles.empty}>
              <h2>{products.length || olaListings.length ? "No products match your search" : "No marketplace listings in this market yet"}</h2>
              {products.length + olaListings.length > 0 && <Link href={marketPath("/marketplace", market)}>Browse all products</Link>}
            </div>
          ) : (
            <ul className={styles.grid}>
              {olaDisplayed.map(product => (
                <li key={`ola-${product.id}`} className={styles.card}>
                  <div className={styles.cardCopy}>
                    <p>{product.category}</p>
                    <h3>{product.name}</h3>
                    <strong>{price.format(Number(product.price))}</strong>
                    <p className={styles.seller}>Sold by Ola</p>
                    <details>
                      <summary>Product details</summary>
                      <p>{product.description}</p>
                    </details>
                    <Link className={styles.seller} href={olaMarketplaceCheckoutHref(market, product.id)}>Open Ola’s test checkout <ArrowUpRight size={14} aria-hidden /></Link>
                  </div>
                </li>
              ))}
              {displayed.map(product => (
                <li key={product.id} className={styles.card}>
                  <Link href={marketplaceProductHref(product, market)} className={styles.photo} aria-label={`View ${product.name} at Zayvi Store`}>
                    {/^https:\/\//.test(product.image) || /^\/(?!\/)/.test(product.image)
                      ? <Image src={product.image} alt="" fill unoptimized sizes="(max-width: 650px) 46vw, (max-width: 920px) 32vw, 24vw" />
                      : <ImageIcon size={26} aria-hidden />}
                  </Link>
                  <div className={styles.cardCopy}>
                    <p>{product.category}</p>
                    <h3><Link href={marketplaceProductHref(product, market)}>{product.name}</Link></h3>
                    <strong>{price.format(product.price)}</strong>
                    <Link className={styles.seller} href={marketPath("/", market)}>Sold by Zayvi Store <ArrowUpRight size={14} aria-hidden /></Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>}
      </main>
      <footer className={styles.footer}>
        <span>Zayvi Marketplace</span>
        <Link href="/platform">Merchant platform</Link>
      </footer>
    </div>
  );
}
