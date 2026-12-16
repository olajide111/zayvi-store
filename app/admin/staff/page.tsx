import MarketplaceLink from "next/link";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { adminStaffTasks, canReviewSellerSourcing, canReviewStaffTask, readAdminStaffConfig, readAdminStaffSession, staffRoles } from "@/lib/admin-staff";
import { callZayviAwsApi } from "@/lib/aws-api";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import { recordStaffTaskReview } from "./actions";
import ZayviWordmark from "@/components/ZayviWordmark";

export const metadata: Metadata = { title: "Staff workspace | Zayvi", robots: { index: false } };

type TaskReview = { taskKey: string; actor: string; note: string; reviewedAt: string };

export default async function AdminStaffPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const config = readAdminStaffConfig();
  const staff = readAdminStaffSession(await cookies(), config);
  if (!staff) {
    const configured = Boolean(config);
    return (
      <main className="mx-auto max-w-2xl px-5 py-10">
        <Link href="/admin/dashboard" className="font-semibold underline">Commerce Admin</Link>
        <h1 className="mt-4 text-3xl font-semibold">Staff workspace</h1>
        {configured ? (
          <form method="post" action="/api/admin/staff/start" className="mt-4">
            <button className="min-h-11 rounded-lg bg-[#215241] px-4 font-semibold text-white">Sign in with a named account</button>
          </form>
        ) : <p className="mt-3">Named staff accounts are unavailable in this environment.</p>}
      </main>
    );
  }
  const runtime = getMerchantPreviewRuntime();
  const [response, reviewRows, { result }] = await Promise.all([
    callZayviAwsApi("/operations-inbox").catch(() => null),
    staff.role !== "viewer" && runtime ? runtime.staffSourcing(staff, { action: "task.list" }).catch(() => null) : null,
    searchParams,
  ]);
  const reviews = Array.isArray(reviewRows) ? reviewRows as TaskReview[] : [];
  const tasks = response?.ok ? adminStaffTasks(staff.role, response.data) : null;

  return (
    <main className="min-h-screen bg-[#f5f7f3] px-4 py-8 text-[#172a21] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#dfe6e1] pb-5">
          <ZayviWordmark />
          <form method="post" action="/api/admin/staff/logout">
            <button className="min-h-11 rounded-lg border border-[#b9cfc1] px-4 text-sm font-semibold">Sign out</button>
          </form>
        </header>
        <h1 className="mt-7 text-3xl font-semibold tracking-tight">Staff workspace</h1>
        <p className="mt-2 text-[#52635b]">{staff.name} · {staffRoles[staff.role]}</p>
        {staff.role === "owner" && <Link href="/admin/dashboard" className="mt-3 inline-flex min-h-11 items-center font-semibold underline">Open Commerce Admin</Link>}
        {canReviewSellerSourcing(staff.role) && <Link href="/admin/staff/sourcing" className="ml-3 inline-flex min-h-11 items-center font-semibold underline">Review seller sourcing requests</Link>}
        <section className="mt-7 rounded-xl border border-[#dfe6e1] bg-white p-5" aria-labelledby="staff-tasks">
          <h2 id="staff-tasks" className="text-xl font-semibold">Operations queue</h2>
          <p className="mt-2 text-sm text-[#52635b]">Review issues visible to your role for the current admin store.</p>
          {result === "saved" && <p role="status" className="mt-3">Review recorded.</p>}
          {result === "unavailable" && <p role="alert" className="mt-3">Review could not be saved. Check the current queue and try again.</p>}
          {tasks === null ? <p className="mt-4" role="status">The queue is temporarily unavailable.</p>
            : tasks.length === 0 ? <p className="mt-4">There are no items for your role.</p>
              : <ul className="mt-4 divide-y divide-[#dfe6e1]">{tasks.map(task => {
                const own = reviews.find(review => review.taskKey === task.id && review.actor === staff.subject);
                return (
                  <li key={task.id} className="space-y-2 py-3 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium">{task.title}</span>
                      {task.market && <span className="text-[#52635b]">{task.market === "GB" ? "UK" : "Nigeria"}</span>}
                    </div>
                    {own ? <p className="text-[#52635b]">Your review · {own.note}</p> :
                      Array.isArray(reviewRows) && canReviewStaffTask(staff.role, task.id) && (
                        <form action={recordStaffTaskReview} className="flex flex-wrap items-end gap-2">
                          <input type="hidden" name="task" value={task.id} />
                          <label className="min-w-48 flex-1">Follow-up note<textarea name="note" required maxLength={500} className="mt-1 block w-full rounded-md border border-[#b9cfc1] p-2" /></label>
                          <button className="min-h-11 rounded-lg border border-[#b9cfc1] px-3 font-semibold">Record review</button>
                        </form>
                      )}
                  </li>
                );
              })}</ul>}
        </section>
        {staff.role === "owner" && process.env.VERCEL_ENV === "preview" && (
          <MarketplaceLink className="mt-6 inline-block rounded-lg border px-4 py-2" href="/admin/staff/marketplace">Ola marketplace reviews</MarketplaceLink>
        )}
        {staff.role === "owner" && reviews.length > 0 && (
          <section className="mt-7 rounded-xl border border-[#dfe6e1] bg-white p-5">
            <h2 className="text-xl font-semibold">Recent staff reviews</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {reviews.map(review => <li key={review.actor + review.taskKey}><p>{review.note}</p>
                <p className="text-[#52635b]">{review.taskKey} · {config?.accounts.get(review.actor)?.name ?? review.actor} · {new Date(review.reviewedAt).toLocaleString("en-GB", { timeZone: "Europe/London" })}</p>
              </li>)}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
