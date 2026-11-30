import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { DEFAULT_STORE_THEME } from "@/lib/default-store-pilot";
import { merchantFulfilmentOptions, type MerchantFirstProduct } from "@/lib/merchant-first-product";
import styles from "../../platform.module.css";

export default function FirstProductDraft({ product, storeName }: {
  product: MerchantFirstProduct;
  storeName: string;
}) {
  const market = INITIAL_MARKETS[product.market];
  const price = new Intl.NumberFormat(market.locale, {
    style: "currency", currency: market.currency,
  }).format(Number(product.price));

  return (
    <>
      <p className={styles.merchantDraftSaved} role="status">
        <strong>Draft saved.</strong> {product.name} is in your catalogue and is unpublished.
      </p>
      <dl className={styles.onboardingSummary}>
        <div><dt>Market</dt><dd>{market.name}</dd></div>
        <div><dt>Price</dt><dd>{price}</dd></div>
        <div><dt>Fulfilment</dt><dd>{merchantFulfilmentOptions[product.fulfilment]}</dd></div>
      </dl>
      <details className={styles.onboardingRecovery}>
        <summary>Preview product in {DEFAULT_STORE_THEME.name}</summary>
        <div className={styles.merchantProductPreview} style={{ background: DEFAULT_STORE_THEME.canvas, color: DEFAULT_STORE_THEME.ink }}>
          <p>{storeName}</p>
          <div className={styles.merchantProductPlaceholder}>Product photo goes here</div>
          <h3>{product.name}</h3>
          <p style={{ color: DEFAULT_STORE_THEME.accent }}>{price}</p>
          {product.description && <p>{product.description}</p>}
        </div>
      </details>
    </>
  );
}
