import Link from "next/link";
import { ArrowRight, Layers3, ShieldCheck, Store } from "lucide-react";

import AdminPageHeading, { adminAction, adminPrimaryAction } from "@/components/admin/AdminPageHeading";
import { HAMMY_PILOT } from "@/lib/hammy-pilot";

export default function StorePilotsPage() {
  const preview = process.env.VERCEL_ENV === "preview";
  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading section="Platform Admin" title="Stores & pilots" description="Review store pilots, setup and marketplace submissions." />
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#dbe5dd] bg-[#e9f1eb] p-5 sm:p-7" aria-labelledby="merchant-workspace">
          <div className="max-w-xl">
            <h2 id="merchant-workspace" className="text-xl font-semibold">Merchant workspace</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#42564b]">Store owners manage products, design, delivery and orders in the merchant app. It opens the store linked to their merchant sign-in.</p>
          </div>
          <Link href="/platform/app" className={adminPrimaryAction}>Open merchant app <ArrowRight size={16} aria-hidden /></Link>
        </section>
        <div className="grid gap-4 md:grid-cols-3">
          <section className="rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="ola-pilot">
            <ShieldCheck size={21} className="mb-4 text-[#215241]" aria-hidden />
            <h2 id="ola-pilot" className="text-lg font-semibold">Ola</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#52635b]">Merchant-managed pilot. Products submitted to Zayvi Marketplace are reviewed by a named platform owner.</p>
            {preview && <Link href="/admin/staff/marketplace" className={`${adminAction} mt-4`}>Marketplace review queue</Link>}
          </section>
          <section className="rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="hammy-pilot">
            <Store size={21} className="mb-4 text-[#215241]" aria-hidden />
            <h2 id="hammy-pilot" className="text-lg font-semibold">{HAMMY_PILOT.name}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#52635b]">Platform-created UK pilot. Review the storefront and staff checkout while the Hammy owner’s merchant access is prepared.</p>
            <Link href="/admin/pilots/hammy" className={`${adminAction} mt-4`}>Open Hammy pilot</Link>
          </section>
          <section className="rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="starter-pilot">
            <Layers3 size={21} className="mb-4 text-[#215241]" aria-hidden />
            <h2 id="starter-pilot" className="text-lg font-semibold">Store Templates</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#52635b]">Browse the independent starter design and its example catalogue.</p>
            <Link href="/admin/pilots/default" className={`${adminAction} mt-4`}>Browse starter design</Link>
          </section>
        </div>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="zayvi-storefront-setup">
          <div>
            <h2 id="zayvi-storefront-setup" className="text-lg font-semibold">Zayvi storefront setup</h2>
            <p className="mt-1 text-sm leading-relaxed text-[#52635b]">Manage the Zayvi business profile, storefront design and selling markets.</p>
          </div>
          <Link href="/admin/launch" className={adminAction}>Open launch checklist</Link>
        </section>
      </div>
    </main>
  );
}
