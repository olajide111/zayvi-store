import Link from "next/link";

import AdminPageHeading, { adminAction, adminPrimaryAction } from "@/components/admin/AdminPageHeading";
import { HAMMY_PILOT } from "@/lib/hammy-pilot";

export default function StorePilotsPage() {
  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading section="Stores" title="Store pilots" description="Open the merchant workspace, review a design pilot, or browse the starter templates." />
      <div className="mx-auto grid max-w-6xl gap-5 p-4 sm:p-6 lg:grid-cols-3">
        <section className="rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="merchant-pilot">
          <p className="text-sm text-[#52635b]">Merchant Preview</p>
          <h2 id="merchant-pilot" className="mt-1 text-xl font-semibold">Ola launch pilot</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52635b]">Sign in with Ola’s merchant account to manage products, preview the storefront, and test orders. The merchant workspace opens for the store attached to the signed-in account.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/platform/app" className={adminPrimaryAction}>Open merchant app</Link>
            <Link href="/platform/app/workspace/content#storefront-design" className={adminAction}>Design Ola’s storefront</Link>
            <Link href="/platform/app/workspace/catalogue" className={adminAction}>Open merchant catalogue</Link>
          </div>
        </section>
        <section className="rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="hammy-pilot">
          <p className="text-sm text-[#52635b]">Design pilot</p>
          <h2 id="hammy-pilot" className="mt-1 text-xl font-semibold">{HAMMY_PILOT.name}</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52635b]">Review the fashion storefront and its setup status before deciding whether to use it for a launch.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/pilots/hammy" className={adminAction}>Open Hammy pilot</Link>
            <Link href="/admin/pilots/hammy/integrations" className={adminAction}>View integrations</Link>
          </div>
        </section>
        <section className="rounded-xl border border-[#dbe5dd] bg-white p-5" aria-labelledby="starter-pilot">
          <p className="text-sm text-[#52635b]">Template reference</p>
          <h2 id="starter-pilot" className="mt-1 text-xl font-semibold">Default Store</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52635b]">Browse the independent starter design and its example catalogue.</p>
          <div className="mt-4">
            <Link href="/admin/pilots/default" className={adminAction}>Browse Store Templates</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
