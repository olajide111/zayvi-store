import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import ConnectionForm from "./ConnectionForm";
import styles from "../../../platform.module.css";

export const metadata: Metadata = { title: "Payments | Zayvi", robots: { index: false } };

export default async function MerchantPaymentsPage() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const enabled = process.env.KREDAL_MODE === "test" && Boolean(process.env.KREDAL_PLATFORM_KEY);
  const setup = enabled ? await session.runtime.kredal.read(session.token).catch(() => null) : null;
  const connection = setup?.connection;
  const status = { pending: "Awaiting approval", active: "Connected in test mode", revoked: "Connection revoked" };

  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app/workspace" className={styles.textLink}>Back to {store.name}</Link>
      <h1>Connect payments<span>.</span></h1>
      <div className={styles.onboardingGrid}>
        <section className={styles.onboardingForm} aria-labelledby="kredal-pay">
          <h2 id="kredal-pay">Kredal Pay</h2>
          <p>Nigeria · NGN · Test mode</p>
          {!setup ? <p role="status">Kredal Pay test setup is unavailable in this Preview.</p> : !setup.ready ? (
            <>
              <p>Save your product and Nigeria delivery settings first.</p>
              <Link href="/platform/app/workspace/delivery" className={styles.textLink}>Open delivery settings</Link>
            </>
          ) : connection ? (
            <>
              <p role="status"><strong>{status[connection.status]}</strong></p>
              {connection.approvalUrl && (
                <a href={connection.approvalUrl} target="_blank" rel="noreferrer" className={styles.textLink}>Approve in Kredal Pay (opens in a new tab)</a>
              )}
              {connection.status === "pending" && <p>After approval in Kredal Pay, return here and check the connection status.</p>}
              {connection.status !== "revoked" && <ConnectionForm key="refresh" intent="refresh" />}
            </>
          ) : <ConnectionForm key="connect" intent="connect" />}
        </section>
        <aside className={styles.onboardingChecklist} aria-labelledby="payment-next">
          <h2 id="payment-next">Before checkout</h2>
          <ul>
            <li><strong>Approve your test connection</strong><p>Use the Kredal business you want linked to {store.name}.</p></li>
            <li><strong>Test checkout</strong><p>Merchant checkout is still in preparation.</p></li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
