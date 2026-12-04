import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { marketCode } from "@/lib/storefront-market";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";
import FirstProductForm from "../FirstProductForm";
import DescriptionForm from "./DescriptionForm";
import styles from "../../../platform.module.css";

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ saved?: string; market?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding");
  const products = await session.runtime.firstProduct.list(session.token).catch(() => null);
  const { saved, market } = await searchParams;
  const preferredMarket = marketCode(market) ?? undefined;

  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>Catalogue<span>.</span></h1>
      <p className={styles.lead}>Add product drafts for the UK or Nigeria. Review your products and descriptions in your private buyer preview.</p>
      {products === null ? (
        <p role="status">The catalogue is unavailable in this deployment. <Link href="/platform/app/workspace#first-product">View first product</Link></p>
      ) : products.length === 0 ? (
        <section id="first-product" className={styles.onboardingForm} aria-labelledby="first-product-heading">
          <FirstProductForm storeName={store.name} inCatalogue preferredMarket={preferredMarket} />
        </section>
      ) : (
        <>
          {saved === "1" && (
            <div className={styles.actions}>
              <p role="status">Product draft saved.</p>
              {preferredMarket && <Link className={styles.textLink} href={`/platform/app/workspace/preview?market=${preferredMarket}#merchant-preview-collection`}>Preview this market</Link>}
            </div>
          )}
          <div className={styles.onboardingGrid}>
            <section id="first-product" className={styles.onboardingForm} aria-labelledby="first-product-heading">
              <FirstProductForm storeName={store.name} requestId={randomUUID()} inCatalogue preferredMarket={preferredMarket} categories={[...new Set(products.map(product => product.category ?? product.industry))].sort()} />
            </section>
            <section className={styles.onboardingAside} aria-label="Product drafts">
              <h2>Product drafts</h2>
              {products.map(product => {
                const market = INITIAL_MARKETS[product.market];
                const price = new Intl.NumberFormat(market.locale, { style: "currency", currency: market.currency }).format(Number(product.price));
                return (
                  <article key={product.id} className={styles.onboardingForm}>
                    <h3>{product.name}</h3>
                    <p>{market.name} · {price} · {product.category ?? product.industry} · Draft</p>
                    <DescriptionForm id={product.id} description={product.description} category={product.category} />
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
