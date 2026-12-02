import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ImageIcon } from "lucide-react";
import DefaultStoreHeroFrame from "@/components/pilots/DefaultStoreHeroFrame";
import shop from "@/components/pilots/default-store-shop.module.css";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";

import PreviewBag from "./PreviewBag";

export const metadata: Metadata = { title: "Merchant storefront preview | Zayvi", robots: { index: false, follow: false } };

export default async function MerchantStorefrontPreview() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const product = await session.runtime.firstProduct.read(session.token).catch(() => undefined);
  const market = product && INITIAL_MARKETS[product.market];
  const price = market && product && new Intl.NumberFormat(market.locale, {
    style: "currency", currency: market.currency,
  }).format(Number(product.price));

  return (
    <div className={shop.shop}>
      <div className={shop.preview}>Private storefront preview · Test mode</div>
      <header className={shop.header}>
        <span className={shop.brand}>{store.name}</span>
        <Link className={shop.textLink} href="/platform/app/workspace">Back to setup</Link>
      </header>
      <DefaultStoreHeroFrame
        headingId="merchant-preview-title"
        intro={`Welcome to ${store.name}.`}
        actions={<a className={shop.primary} href="#merchant-preview-collection">View collection</a>}
        collection={null}
      />
      <section id="merchant-preview-collection" className={`${shop.section} ${shop.homeProducts}`} aria-labelledby="merchant-preview-products">
        <div className={shop.sectionHeading}><h2 id="merchant-preview-products">The current collection.</h2>{market && <span>{market.name} · {market.currency}</span>}</div>
        {product ? (
          <div className={shop.grid}>
            <article className={shop.card}>
              <div className={`${shop.cardPhoto} ${shop.placeholder}`}><ImageIcon size={22} aria-hidden="true" /><p>No product photo</p></div>
              <PreviewBag name={product.name} price={price || product.price} testMarket={product.market === "NG"}>
                <p className={shop.cardCategory}>{product.industry}</p>
                <h3 className={shop.cardTitle}>{product.name}</h3>
                <p className={shop.cardPrice}>{price}</p>
                {product.description && <p>{product.description}</p>}
              </PreviewBag>
            </article>
          </div>
        ) : (
          <p role="status">{product === null ? "Add your first product to see it here." : "Your catalogue is temporarily unavailable. Try again shortly."}</p>
        )}
      </section>
    </div>
  );
}
