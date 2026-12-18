import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, PackageCheck, Truck } from "lucide-react";
import { redirect } from "next/navigation";
import { parseDeliveryMarket } from "@/lib/merchant-delivery";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { getMerchantPreviewSession } from "../../merchant-session";
import MarketPicker from "@/components/MarketPicker";
import DeliveryForm from "./DeliveryForm";
import styles from "../../../platform.module.css";
import selling from "../selling.module.css";

export const metadata: Metadata = { title: "Delivery settings | Zayvi", robots: { index: false } };

export default async function MerchantDeliveryPage({ searchParams }: { searchParams: Promise<{ market?: string | string[] }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const isHammy = isHammyMerchantStore(store);
  const requestedMarket = isHammy ? "GB" : parseDeliveryMarket((await searchParams).market);
  const firstProduct = requestedMarket ? null : await session.runtime.firstProduct.read(session.token).catch(() => null);
  const market = requestedMarket ?? firstProduct?.market ?? "GB";
  const delivery = await session.runtime.delivery.read(session.token, market).catch(() => undefined);
  const { name, currency } = INITIAL_MARKETS[market];

  return (
    <div className={styles.innerPage}>
      <header className={selling.heading}>
        <div>
          <h1>Delivery</h1>
          <p>Set the delivery area, fee and time customers see at checkout.</p>
        </div>
        <MarketPicker action="/platform/app/workspace/delivery" market={market} markets={isHammy ? ["GB"] : ["GB", "NG"]} label="Delivery market" />
      </header>
      <div className={selling.grid}>
        <section className={`${styles.onboardingForm} ${selling.panel}`} aria-labelledby="standard-delivery">
          <div className={selling.panelHeading}>
            <span className={selling.panelIcon}><Truck size={21} aria-hidden="true" /></span>
            <div><h2 id="standard-delivery">Standard delivery</h2><p>{name} · {currency}</p></div>
          </div>
          {delivery
            ? <DeliveryForm key={delivery.market} delivery={delivery} />
            : <p role="status" className={selling.note}>Delivery settings are unavailable. Reload this page to try again.</p>}
        </section>
        <aside className={`${styles.onboardingForm} ${selling.panel}`} aria-labelledby="delivery-next">
          <div className={selling.panelHeading}>
            <span className={selling.panelIcon}><PackageCheck size={21} aria-hidden="true" /></span>
            <h2 id="delivery-next">Test the buyer journey</h2>
          </div>
          <p>After saving, open a product in Buyer preview and check that the delivery charge is included in the order total.</p>
          <Link className={`${styles.onboardingSecondary} ${selling.panelAction}`} href={`/platform/app/workspace/preview?market=${market}&shop=collections`}>
            Open buyer preview <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link className={styles.textLink} href={`/platform/app/workspace/payments?market=${market}`}>Check payment setup</Link>
        </aside>
      </div>
    </div>
  );
}
