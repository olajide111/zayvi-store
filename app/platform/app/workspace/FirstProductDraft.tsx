import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import Link from "next/link";
import { merchantFulfilmentOptions, type MerchantFirstProduct } from "@/lib/merchant-first-product";
import styles from "../../platform.module.css";

export default function FirstProductDraft({ product }: {
  product: MerchantFirstProduct;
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
      <Link className={styles.textLink} href={`/platform/app/workspace/preview?market=${product.market}`}>View buyer preview</Link>
    </>
  );
}
