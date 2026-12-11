import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { defaultMerchantStorefrontDesign, resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import type { getMerchantPreviewSession } from "../../merchant-session";
import platformStyles from "../../../platform.module.css";
import styles from "./store-checkout.module.css";

export default async function StoreCheckout({ market, session, children }: {
  market: "GB" | "NG";
  session: NonNullable<Awaited<ReturnType<typeof getMerchantPreviewSession>>>;
  children: ReactNode;
}) {
  const [store, content] = await Promise.all([
    session.runtime.readStore(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
  ]);
  const design = resolveMerchantStorefrontDesign(content?.published?.design)
    ?? resolveMerchantStorefrontDesign(defaultMerchantStorefrontDesign);
  const colours = design?.appearance.colours;
  const theme = {
    "--checkout-background": colours?.canvas,
    "--checkout-ink": colours?.ink,
    "--checkout-accent": colours?.accent,
    "--checkout-accent-ink": colours?.accentInk,
    "--checkout-font": design?.design.font === "serif" || (design?.design.font === "theme" && design.theme.serif)
      ? 'Georgia, "Times New Roman", serif' : "system-ui, sans-serif",
  } as CSSProperties;
  const shop = `/platform/app/workspace/preview?market=${market}`;

  return (
    <div className={styles.checkout} style={theme} data-merchant-buyer-preview>
      <header className={styles.header}>
        <Link className={styles.brand} href={shop}>{store?.name ?? "Store preview"}</Link>
        <Link href={shop}>Back to shop</Link>
      </header>
      <main className={styles.main}>
        <p className={styles.market}>{market === "GB" ? "United Kingdom · GBP" : "Nigeria · NGN"} · Private test checkout</p>
        <h1>Checkout</h1>
        <div className={`${styles.summary} ${platformStyles.onboardingChecklist}`}>{children}</div>
      </main>
    </div>
  );
}
