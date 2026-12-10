import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { productPath } from "@/lib/storefront-market";
import type { StorefrontProduct } from "@/lib/storefront-products";
import { cleanProductTitle } from "@/lib/product-cleaning";
import CatalogueImage from "./CatalogueImage";
import styles from "./default-storefront.module.css";
import DefaultStoreHeroFrame from "./pilots/DefaultStoreHeroFrame";
import layout from "./pilots/default-store-shop.module.css";

export default function DefaultStorefrontHero({ products, loading, onShopAll }: {
  products: StorefrontProduct[];
  loading: boolean;
  onShopAll: () => void;
}) {
  const featured = products.filter(product => product.image).slice(0, 2);

  const formatPrice = (product: StorefrontProduct) => new Intl.NumberFormat(
    product.marketCode === "NG" ? "en-NG" : "en-GB",
    { style: "currency", currency: product.currency || (product.marketCode === "NG" ? "NGN" : "GBP") },
  ).format(product.price);

  return (
    <DefaultStoreHeroFrame
      headingId="default-storefront-heading"
      intro="Find your everyday favourites."
      actions={
        <button type="button" className={layout.primary} onClick={onShopAll}>
          Shop the collection <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      }
      collection={featured.length ? featured.map((product, index) => (
        <Link key={product.id} href={productPath(product.id, product.marketCode)} className={index === 0 ? layout.heroMain : layout.heroInset}>
          <CatalogueImage src={product.image} alt="" fallback={product.name} loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"} />
          <span>{cleanProductTitle(product.name)} · {formatPrice(product)} <ArrowUpRight size={15} aria-hidden="true" /></span>
        </Link>
      )) : loading ? <p className={styles.loading} role="status">Loading the current collection…</p> : null}
    />
  );
}
