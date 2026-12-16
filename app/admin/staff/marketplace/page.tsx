import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { readAdminStaffSession } from "@/lib/admin-staff";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import { marketplacePrice, marketplaceReviewStates } from "@/lib/marketplace-review";
import { decideMarketplaceListing } from "./actions";

export default async function MarketplaceReviewPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const runtime = getMerchantPreviewRuntime();
  if (!runtime) notFound();
  const staff = readAdminStaffSession(await cookies());
  if (staff?.role !== "owner") redirect("/admin/staff");
  const [reviews, { result }] = await Promise.all([
    runtime.marketplace.reviews(staff).catch(() => null),
    searchParams,
  ]);
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <Link className="underline" href="/admin/staff">Staff workspace</Link>
      <h1 className="text-3xl font-semibold">Ola marketplace reviews</h1>
      <p>Review a submitted draft before publishing it to Zayvi Marketplace in Preview.</p>
      {result === "saved" && <p role="status">Listing status updated.</p>}
      {result === "failed" && <p role="alert">The listing could not be updated. Check its current status and try again.</p>}
      {reviews === null && <p role="alert">Marketplace reviews are temporarily unavailable.</p>}
      {reviews?.length === 0 && <p>No Ola submissions yet.</p>}
      {reviews?.map(review => (
        <article id={`listing-${review.draftId}`} key={review.draftId} className="space-y-3 rounded-xl border p-5">
          <h2 className="text-xl font-semibold">{review.snapshot.name}</h2>
          <p>{marketplaceReviewStates[review.state]} · {review.snapshot.market} · {marketplacePrice(review.snapshot.price, review.snapshot.market)}</p>
          <p>{review.snapshot.category}</p>
          <p>{review.snapshot.description}</p>
          {review.note && <p>Review note: {review.note}</p>}
          {!review.current && <p>The draft changed or left this channel. Ola can submit the current version for a new review.</p>}
          {["submitted", "approved", "published"].includes(review.state) && (
            <form action={decideMarketplaceListing} className="space-y-3">
              <input type="hidden" name="draftId" value={review.draftId} />
              <input type="hidden" name="revision" value={review.revision} />
              {review.state === "submitted" && (
                <label className="block">Review note (required when requesting changes)
                  <textarea className="block w-full rounded border p-2" name="note" maxLength={500} rows={2} />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                {review.state === "submitted" && review.current && <button className="rounded border px-3 py-2" name="reviewAction" value="approve">Approve listing</button>}
                {review.state === "submitted" && <button className="rounded border px-3 py-2" name="reviewAction" value="reject">Request changes</button>}
                {review.state === "approved" && review.current && <button className="rounded bg-slate-900 px-3 py-2 text-white" name="reviewAction" value="publish">Publish to Preview marketplace</button>}
                <button className="rounded border px-3 py-2" name="reviewAction" value="withdraw">Withdraw listing</button>
              </div>
            </form>
          )}
          {review.state === "published" && review.current &&
            <Link className="underline" href={`/marketplace?market=${review.snapshot.market}&q=${encodeURIComponent(review.snapshot.name)}`}>View Preview listing</Link>}
        </article>
      ))}
    </main>
  );
}
