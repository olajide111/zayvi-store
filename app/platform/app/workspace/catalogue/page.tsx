import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";
import FirstProductForm from "../FirstProductForm";
import styles from "../../../platform.module.css";

export default async function MerchantCatalogue({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const [store, drafts, { saved }] = await Promise.all([
    session.runtime.readStore(session.token).catch(() => null),
    session.runtime.firstProduct.list(session.token).catch(() => null),
    searchParams,
  ]);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  return (
    <div className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to {store.name}</Link>
      <h1>Catalogue<span>.</span></h1>
      {drafts ? (
        <div className={styles.onboardingGrid}>
          <section className={styles.onboardingChecklist} aria-labelledby="catalogue-drafts">
            <h2 id="catalogue-drafts">Product drafts</h2>
            {saved === "1" && <p role="status">Product draft saved.</p>}
            {drafts.length ? (
              <ul>{drafts.map((draft, index) => {
                const market = INITIAL_MARKETS[draft.market];
                const price = new Intl.NumberFormat(market.locale, { style: "currency", currency: market.currency });
                return <li key={index}>
                  <strong>{draft.name}</strong>
                  <p>{market.name} · {price.format(Number(draft.price))}</p>
                  {draft.description && <p>{draft.description}</p>}
                </li>;
              })}</ul>
            ) : <p>No product drafts yet.</p>}
          </section>
          <section className={styles.onboardingForm} aria-labelledby="first-product-heading">
            <FirstProductForm storeName={store.name} draftKey={drafts.length ? randomUUID() : undefined} />
          </section>
        </div>
      ) : <p role="status">The catalogue is temporarily unavailable.</p>}
    </div>
  );
}
