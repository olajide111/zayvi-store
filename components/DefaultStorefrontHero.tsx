import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { productPath } from "@/lib/storefront-market";
import type { StorefrontProduct } from "@/lib/storefront-products";
import CatalogueImage from "./CatalogueImage";
import styles from "./default-storefront.module.css";

export default function DefaultStorefrontHero({ products, loading, onShopAll, onCategory }: {
  products: StorefrontProduct[];
  loading: boolean;
  onShopAll: () => void;
  onCategory: (category: string) => void;
}) {
  const categories = [...new Set(products.map(product => product.category).filter(Boolean))].slice(0, 4);
  const featured = products.filter(product => product.image).slice(0, 2);

  const formatPrice = (product: StorefrontProduct) => new Intl.NumberFormat(
    product.marketCode === "NG" ? "en-NG" : "en-GB",
    { style: "currency", currency: product.currency || (product.marketCode === "NG" ? "NGN" : "GBP") },
  ).format(product.price);

  return (
    <section className={styles.hero} aria-labelledby="default-storefront-heading">
      <div className={styles.copy}>
        <h1 id="default-storefront-heading">The everyday<br /><em>edit.</em></h1>
        <p>Find your next favourite in the Zayvi collection.</p>
        <button type="button" className={styles.primary} onClick={onShopAll}>
          Shop all products <ArrowUpRight size={18} aria-hidden="true" />
        </button>
        {categories.length > 1 && (
          <ul className={styles.heroCategories} aria-label="Shop by category">
            {categories.map(category => (
              <li key={category}><button type="button" onClick={() => onCategory(category)}>{category}</button></li>
            ))}
          </ul>
        )}
      </div>
      {featured.length > 0 ? (
        <div className={styles.collage}>
          {featured.map((product, index) => (
            <Link key={product.id} href={productPath(product.id, product.marketCode)} className={styles.feature}>
              <CatalogueImage src={product.image} alt="" fallback={product.name} loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"} />
              <span className={styles.featureDetails}>
                <strong>{product.name}</strong>
                <span className={styles.featurePrice}>{formatPrice(product)} <ArrowUpRight size={15} aria-hidden="true" /></span>
              </span>
            </Link>
          ))}

        </div>
      ) : loading ? <p className={styles.loading} role="status">Loading the current collection…</p> : null}
    </section>
  );
}
