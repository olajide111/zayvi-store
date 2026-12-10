import Link from "next/link";
import ZayviWordmark from "@/components/ZayviWordmark";
import { redirect } from "next/navigation";
import { getStaffSourcing, readSourcingCandidates } from "@/lib/admin-sourcing-web";
import { sourceCurrency, sourcingPage, sourcingPageSize, type SourceRequest } from "@/lib/merchant-sourcing";
import { reviewSourcingRequest } from "./actions";
import styles from "@/app/platform/platform.module.css";

type StaffRequest = SourceRequest & { storeName: string; reviewedBy: string | null; reviewedAt: string | null };

export default async function SellerSourcingQueue({ searchParams }: { searchParams: Promise<{ result?: string; page?: string }> }) {
  const access = await getStaffSourcing();
  if (!access) redirect("/admin/staff");
  const { result, page } = await searchParams;
  const current = sourcingPage(page);
  const [raw, candidates] = await Promise.all([
    access.run(access.staff, { action: "list", page: current }).catch(() => null),
    readSourcingCandidates().catch(() => null),
  ]);
  const requests = Array.isArray(raw) ? raw as StaffRequest[] : null;
  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href="/admin/staff" aria-label="Zayvi staff workspace">
        <ZayviWordmark alt="" />
      </Link>
      <h1>Seller sourcing requests</h1>
      {result === "saved" && <p role="status">Seller request updated.</p>}
      {result === "unavailable" && <p role="alert">We couldn’t update the request. Check the budget, fields and current status.</p>}
      {requests === null ? <p role="status">The request queue is temporarily unavailable.</p> : requests.length === 0 ? <p>No seller requests yet.</p> : null}
      {requests?.map(request => {
        const options = candidates?.filter(candidate => candidate.market === request.market);
        return (
          <article className={styles.onboardingForm} key={request.id}>
            <h2>{request.product}</h2>
            <p>{request.storeName} · {request.market === "GB" ? "UK" : "Nigeria"} · Maximum landed cost {sourceCurrency(request.market, request.budgetMinor)}</p>
            <p>{request.details}</p>
            {request.status === "requested" ? (
              <>
                <form action={reviewSourcingRequest} className={styles.onboardingForm}>
                  <input type="hidden" name="intent" value="offer" />
                  <input type="hidden" name="request" value={request.id} />
                  <label>Discovery candidate<select name="candidate" required>
                    <option value="">Choose a candidate</option>
                    {options?.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.supplier} · {candidate.stock.replaceAll("_", " ")}</option>)}
                  </select></label>
                  {!options?.length && <p>There are no available discovery candidates for this market.</p>}
                  <label>Landed cost per unit in market currency<input name="landed" type="number" min="0.01" max={request.budgetMinor / 100} step="0.01" required /></label>
                  <label>Minimum units<input name="minimum" type="number" min="1" max="1000000" required /></label>
                  <label>Lead time in days<input name="lead" type="number" min="0" max="365" required /></label>
                  <label>Stock, delivery and offer terms<textarea name="terms" maxLength={1000} required /></label>
                  <label><input type="checkbox" name="checked" value="yes" required /> I confirmed stock, lead time and landed cost with the supplier.</label>
                  <button className={styles.primary} disabled={!options?.length}>Send offer</button>
                </form>
                <form action={reviewSourcingRequest} className={styles.onboardingForm}>
                  <input type="hidden" name="intent" value="decline" />
                  <input type="hidden" name="request" value={request.id} />
                  <label>Reason to decline<textarea name="note" maxLength={1000} required /></label>
                  <button className={styles.textLink}>Decline request</button>
                </form>
              </>
            ) : (
              <>
                <p>Status {request.status}</p>
                {request.offer && <p>{request.offer.name} · {sourceCurrency(request.market, request.offer.landedMinor)}</p>}
                {request.reviewNote && <p>{request.reviewNote}</p>}
                {request.reviewedBy && <p>Reviewer ID {request.reviewedBy}</p>}
                {request.reviewedAt && <p>Reviewed {new Date(request.reviewedAt).toLocaleString("en-GB", { timeZone: "Europe/London" })}</p>}
              </>
            )}
          </article>
        );
      })}
      {requests && (current > 1 || requests.length === sourcingPageSize) && (
        <nav className={styles.actions} aria-label="Sourcing pages">
          {current > 1 && <Link className={styles.textLink} href={`/admin/staff/sourcing?page=${current - 1}`}>Previous page</Link>}
          {requests.length === sourcingPageSize && current < 10_000 && <Link className={styles.textLink} href={`/admin/staff/sourcing?page=${current + 1}`}>Next page</Link>}
        </nav>
      )}
    </main>
  );
}
