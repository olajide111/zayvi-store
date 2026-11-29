import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { productPath } from "@/lib/storefront-market";
import type { StorefrontProduct } from "@/lib/storefront-products";
import CatalogueImage from "./CatalogueImage";
import styles from "./default-storefront.module.css";

export default function DefaultStorefrontHero({ products, loading, onShopAll }: {
  products: StorefrontProduct[];
  loading: boolean;
  onShopAll: () => void;
}) {
  const featured = products.filter(product => product.image).slice(0, 2);

  return (
    <section className={styles.hero} aria-labelledby="default-storefront-heading">
      <div className={styles.copy}>
        <h1 id="default-storefront-heading">Every kind<br />of <em>you.</em></h1>
        <p>Discover products for your everyday.</p>
        <button type="button" className={styles.primary} onClick={onShopAll}>
          Shop all products <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      </div>
      {featured.length > 0 ? (
        <div className={styles.collage}>
          {featured.map(product => (
            <Link key={product.id} href={productPath(product.id, product.marketCode)} className={styles.feature}>
              <CatalogueImage src={product.image} alt="" fallback={product.name} />
              <span>{product.name}<ArrowUpRight size={15} aria-hidden="true" /></span>
            </Link>
          ))}
          {featured.length === 1 && (
            <div className={`${styles.feature} ${styles.sampleFeature}`} data-preview-placeholder>
              <Image src="/demo-photos/textiles-display.webp" alt="" width={900} height={1350} sizes="(max-width: 640px) 40vw, 20vw" />
              <span>Sample image</span>
            </div>
          )}
        </div>
      ) : loading ? <p className={styles.loading} role="status">Loading the current collection…</p> : null}
    </section>
  );
}
