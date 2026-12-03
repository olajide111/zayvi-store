import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { parseDeliveryMarket } from "@/lib/merchant-delivery";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";
import DeliveryForm from "./DeliveryForm";
import styles from "../../../platform.module.css";

export const metadata: Metadata = { title: "Delivery settings | Zayvi", robots: { index: false } };

export default async function MerchantDeliveryPage({ searchParams }: { searchParams: Promise<{ market?: string | string[] }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const requestedMarket = parseDeliveryMarket((await searchParams).market);
  const firstProduct = requestedMarket ? null : await session.runtime.firstProduct.read(session.token).catch(() => null);
  const market = requestedMarket ?? firstProduct?.market ?? "GB";
  const delivery = await session.runtime.delivery.read(session.token, market).catch(() => undefined);

  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app/workspace" className={styles.textLink}>Back to {store.name}</Link>
      <h1>Set up delivery<span>.</span></h1>
      <nav className={styles.actions} aria-label="Delivery market">
        {Object.values(INITIAL_MARKETS).map((country) => (
          <Link key={country.countryCode} href={`/platform/app/workspace/delivery?market=${country.countryCode}`}
            className={country.countryCode === market ? styles.primary : styles.textLink}
            aria-current={country.countryCode === market ? "page" : undefined}>
            {country.name} · {country.currency}
          </Link>
        ))}
      </nav>
      <div className={styles.onboardingGrid}>
        <section className={styles.onboardingForm} aria-labelledby="standard-delivery">
          <h2 id="standard-delivery">Standard delivery</h2>
          {delivery ? (
            <>
              <p>{INITIAL_MARKETS[delivery.market].name} · {INITIAL_MARKETS[delivery.market].currency}</p>
              <DeliveryForm key={delivery.market} delivery={delivery} />
            </>
          ) : (
            <p role="status">Delivery setup is unavailable in this Preview.</p>
          )}
        </section>
        <aside className={styles.onboardingChecklist} aria-labelledby="delivery-next">
          <h2 id="delivery-next">Before checkout</h2>
          <ul>
            <li><strong>Save your delivery terms</strong><p>Set the area, fee and estimated business days for the selected market.</p></li>
            <li>{delivery?.market === "NG" ? (
              <Link className={styles.textLink} href="/platform/app/workspace/payments">Connect payments</Link>
            ) : <Link className={styles.textLink} href="/platform/app/workspace/checkout?market=GB">Test UK checkout</Link>}</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
