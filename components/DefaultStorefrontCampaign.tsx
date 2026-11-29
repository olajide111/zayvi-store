import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { StorefrontProduct } from "@/lib/storefront-products";
import { productPath } from "@/lib/storefront-market";
import CatalogueImage from "./CatalogueImage";
import styles from "./default-storefront.module.css";

export default function DefaultStorefrontCampaign({ product, onShopAll }: {
  product: Pick<StorefrontProduct, "id" | "name" | "image" | "marketCode"> | undefined;
  onShopAll: () => void;
}) {
  return (
    <section className={styles.campaign} aria-labelledby="default-store-campaign">
      <div className={styles.campaignInner}>
        <div>
          <h2 id="default-store-campaign">Less standing still.<br /><em>More you.</em></h2>
          <button className={styles.campaignShop} type="button" onClick={onShopAll}>
            Explore the collection <ArrowUpRight size={18} aria-hidden="true" />
          </button>
        </div>
        {product && (
          <Link className={styles.campaignProduct} href={productPath(product.id, product.marketCode)}>
            <CatalogueImage src={product.image} alt="" fallback={product.name} loading="lazy" />
            <span>{product.name} <ArrowUpRight size={18} aria-hidden="true" /></span>
          </Link>
        )}
      </div>
    </section>
  );
}
