import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { StorefrontProduct } from "@/lib/storefront-products";
import { productPath } from "@/lib/storefront-market";
import CatalogueImage from "./CatalogueImage";
import styles from "./default-storefront.module.css";

export default function DefaultStorefrontCampaign({ product, productHref, collectionHref, onShopAll }: {
  product?: Pick<StorefrontProduct, "id" | "name" | "image" | "marketCode">;
  productHref?: string;
  collectionHref?: string;
  onShopAll?: () => void;
}) {
  const action = <>Explore the collection <ArrowUpRight size={16} aria-hidden="true" /></>;
  return (
    <section className={styles.campaign} aria-labelledby="default-store-campaign">
      <div className={styles.campaignInner}>
        <div>
          <h2 id="default-store-campaign">Less standing still.<br /><em>More you.</em></h2>
          {collectionHref
            ? <Link className={styles.campaignShop} href={collectionHref}>{action}</Link>
            : <button className={styles.campaignShop} type="button" onClick={onShopAll}>{action}</button>}
        </div>
        {product && (
          <Link className={styles.campaignProduct} href={productHref ?? productPath(product.id, product.marketCode)}>
            <CatalogueImage src={product.image} alt="" fallback={product.name} loading="lazy" />
            <span>{product.name}<ArrowUpRight size={15} aria-hidden="true" /></span>
          </Link>
        )}
      </div>
    </section>
  );
}
