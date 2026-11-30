import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";
import DeliveryForm from "./DeliveryForm";
import styles from "../../../platform.module.css";

export const metadata: Metadata = { title: "Delivery settings | Zayvi", robots: { index: false } };

export default async function MerchantDeliveryPage() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const delivery = await session.runtime.delivery.read(session.token).catch(() => undefined);

  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app/workspace" className={styles.textLink}>Back to {store.name}</Link>
      <h1>Set up delivery<span>.</span></h1>
      <div className={styles.onboardingGrid}>
        <section className={styles.onboardingForm} aria-labelledby="standard-delivery">
          <h2 id="standard-delivery">Standard delivery</h2>
          {delivery ? (
            <>
              <p>{INITIAL_MARKETS[delivery.market].name} · {INITIAL_MARKETS[delivery.market].currency}</p>
              <DeliveryForm delivery={delivery} />
            </>
          ) : (
            <p role="status">{delivery === null
              ? "Save your first product to choose a selling market for delivery."
              : "Delivery setup is unavailable in this Preview."}</p>
          )}
        </section>
        <aside className={styles.onboardingChecklist} aria-labelledby="delivery-next">
          <h2 id="delivery-next">Before checkout</h2>
          <ul>
            <li><strong>Save your delivery terms</strong><p>Set the area, fee and estimated business days for your first market.</p></li>
            <li>{delivery?.market === "NG" ? (
              <Link className={styles.textLink} href="/platform/app/workspace/payments">Connect payments</Link>
            ) : <strong>Connect payments</strong>}</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
