import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { sourceCurrency, sourcingPage, sourcingPageSize } from "@/lib/merchant-sourcing";
import { getMerchantPreviewSession } from "../../merchant-session";
import { updateSellerSourcing } from "./actions";
import styles from "../../../platform.module.css";

const status = {
  requested: "Awaiting Zayvi review", offered: "Offer ready", declined: "Declined by Zayvi",
  accepted: "Catalogue draft created", closed: "Closed by you",
};

export default async function SourcingPage({ searchParams }: { searchParams: Promise<{ result?: string; page?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const { result, page } = await searchParams;
  const current = sourcingPage(page);
  const requests = await session.runtime.sourcing.read(session.token, current).catch(() => null);

  return (
    <main className={styles.innerPage}>
      <h1>Product sourcing<span>.</span></h1>
      <p className={styles.lead}>Tell Zayvi what you need. Review the supplier terms and add an offer you accept to your catalogue as a draft.</p>
      {result === "saved" && <p role="status">Request updated.</p>}
      {result === "unavailable" && <p role="alert">We couldn’t save that change. Check the fields and the current request status, then try again.</p>}
      {requests === null ? <p role="status">Product sourcing is temporarily unavailable.</p> : (
        <div className={styles.onboardingGrid}>
          <form className={styles.onboardingForm} action={updateSellerSourcing}>
            <h2>Request a product</h2>
            <input type="hidden" name="intent" value="request" />
            <input type="hidden" name="request" value={randomUUID()} />
            <label>Product<input name="product" required maxLength={120} /></label>
            <label>Market<select name="market" required><option value="GB">United Kingdom · GBP</option><option value="NG">Nigeria · NGN</option></select></label>
            <label>Maximum landed cost per unit in market currency<input name="budget" type="number" inputMode="decimal" min="0.01" step="0.01" max="99999999.99" required /></label>
            <label>Requirements<textarea name="details" maxLength={1000} placeholder="Include quantities, variants and delivery requirements." /></label>
            <button className={styles.primary}>Submit request</button>
          </form>
          <section className={styles.onboardingAside} aria-label="Recent sourcing requests">
            <h2>Recent requests</h2>
            {requests.length === 0 && <p>Your sourcing requests will appear here.</p>}
            {requests.map(request => (
              <article key={request.id} className={styles.onboardingForm}>
                <h3>{request.product}</h3>
                <p>{status[request.status]} · {request.market === "GB" ? "UK" : "Nigeria"} · Budget {sourceCurrency(request.market, request.budgetMinor)}</p>
                {request.reviewNote && <p>{request.reviewNote}</p>}
                {request.offer && (
                  <>
                    <p><strong>{request.offer.name}</strong> from {request.offer.supplier}</p>
                    <p>{sourceCurrency(request.market, request.offer.landedMinor)} landed per unit · Minimum {request.offer.minimumUnits} · {request.offer.leadDays} days lead time</p>
                    <p>{request.offer.terms}</p>
                  </>
                )}
                {request.status === "offered" && (
                  <form action={updateSellerSourcing} className={styles.onboardingForm}>
                    <input type="hidden" name="intent" value="accept" />
                    <input type="hidden" name="request" value={request.id} />
                    <label>Customer price in market currency<input name="price" type="number" inputMode="decimal" min="0.01" step="0.01" max="99999999.99" required /></label>
                    <button className={styles.primary}>Accept and create draft</button>
                  </form>
                )}
                {(request.status === "offered" || request.status === "requested") && (
                  <form action={updateSellerSourcing}>
                    <input type="hidden" name="intent" value="close" />
                    <input type="hidden" name="request" value={request.id} />
                    <button className={styles.textLink}>{request.status === "offered" ? "Decline offer" : "Close request"}</button>
                  </form>
                )}
                {request.draftId && <Link className={styles.textLink} href={`/platform/app/workspace/catalogue#draft-${request.draftId}`}>Open draft</Link>}
              </article>
            ))}
          </section>
        </div>
      )}
      {requests && (current > 1 || requests.length === sourcingPageSize) && (
        <nav className={styles.actions} aria-label="Sourcing pages">
          {current > 1 && <Link className={styles.textLink} href={`/platform/app/workspace/sourcing?page=${current - 1}`}>Previous page</Link>}
          {requests.length === sourcingPageSize && current < 10_000 && <Link className={styles.textLink} href={`/platform/app/workspace/sourcing?page=${current + 1}`}>Next page</Link>}
        </nav>
      )}
    </main>
  );
}
