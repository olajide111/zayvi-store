import Link from "next/link";
import { ArrowUpRight, ArrowRight, Package, Store, WalletCards } from "lucide-react";
import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";
import { HAMMY_PILOT } from "@/lib/hammy-pilot";
import { hammyMerchantCataloguePath } from "@/lib/hammy-merchant-catalogue";

const root = "/admin/pilots/hammy";
const links = [
  { title: "Review the storefront", description: "Check product pages, department links and the Preview bag.", href: `${root}/preview`, icon: Store },
  { title: "Test UK checkout", description: "Verify the order total and Square Sandbox payment using Hammy’s test catalogue.", href: `${root}/test-checkout`, icon: WalletCards },
  { title: "Check fulfilment", description: "Review supplier connections and setup status before sending any orders.", href: `${root}/integrations`, icon: Package },
];

export default function HammyPilot() {
  return (
    <main className="min-h-screen bg-[#f5f7fb]">
      <AdminPageHeading section="Platform Admin · Store pilot" title={HAMMY_PILOT.name} description="Manage the Hammy pilot’s storefront review, checkout tests and supplier readiness.">
        <Link className={adminAction} href={`${root}/preview`} target="_blank" rel="noopener noreferrer">
          Open storefront <ArrowUpRight size={16} aria-hidden />
        </Link>
      </AdminPageHeading>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
        <section aria-labelledby="hammy-ready" className="grid gap-5 rounded-2xl bg-[#18284b] p-6 text-white sm:grid-cols-[1fr_auto] sm:p-8">
          <div><h2 id="hammy-ready" className="text-3xl font-semibold tracking-tight">Check the shopper journey</h2>
            <p className="mt-3 max-w-2xl leading-7 text-[#dae4f8]">Start with the UK catalogue. Confirm products and variants, check delivery and returns, then verify that a sandbox order stays with Hammy.</p></div>
          <div className="rounded-xl border border-[#8096bd] px-5 py-4 text-sm"><p className="font-semibold">United Kingdom · GBP</p>
            <p className="mt-1 text-[#dae4f8]">Storefront in review</p><p className="mt-1 text-[#dae4f8]">Checkout for staff testing</p></div>
        </section>
        <section aria-labelledby="hammy-workspace-actions"><h2 id="hammy-workspace-actions" className="mb-4 text-xl font-semibold">Pilot tasks</h2>
          <div className="grid gap-4 md:grid-cols-3">{links.map(({ title, description, href, icon: Icon }) => (
            <Link key={title} href={href} className="group rounded-xl border border-[#dce2ed] bg-white p-5 hover:bg-[#eef2fb] focus-visible:outline-2 focus-visible:outline-offset-2">
              <Icon aria-hidden size={22} className="mb-3 text-[#334d8b]" />
              <h3 className="flex items-center gap-2 font-semibold">{title} <ArrowRight aria-hidden size={16} /></h3>
              <p className="mt-2 leading-6 text-[#45516a]">{description}</p>
            </Link>
          ))}</div>
        </section>
        <section aria-labelledby="hammy-merchant-access" className="rounded-xl border border-[#dce2ed] bg-white p-5 sm:p-7">
          <h2 id="hammy-merchant-access" className="text-xl font-semibold">Hammy merchant access</h2>
          <p className="mt-2 max-w-2xl leading-6 text-[#45516a]">The merchant app will be Hammy’s day-to-day workspace once the verified owner account is linked to the existing store and its catalogue can be managed there.</p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {process.env.VERCEL_ENV === "preview" && <Link className="underline" href={`${root}/inventory`}>Check stored catalogue and orders</Link>}
            {process.env.VERCEL_ENV === "preview" && <Link className="underline" href={hammyMerchantCataloguePath}>Open Hammy merchant catalogue</Link>}
            <Link className="underline" href={`${root}/integrations`}>Review store access and integrations</Link>
          </div>
        </section>
        <section aria-labelledby="hammy-launch" className="rounded-xl border border-[#dce2ed] bg-white p-5 sm:p-7">
          <h2 id="hammy-launch" className="text-xl font-semibold">Before taking customer orders</h2>
          <ul className="mt-4 list-disc space-y-3 ps-5 text-[#45516a]">
            <li>Confirm which products, photos and variants are approved for buyers.</li>
            <li>Validate Hammy’s UK delivery fees, promised times, returns and seller details.</li>
            <li>Verify a test payment, order, refund and fulfilment record under Hammy’s store.</li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-5">
            <Link className="underline" href={`${root}/demo`}>Open device previews</Link>
          </div>
        </section>
        <details className="rounded-xl border border-[#dce2ed] bg-white p-5">
          <summary className="cursor-pointer font-semibold">Product photos</summary>
          <Link className="mt-3 inline-block underline" href={`${root}/photos`}>Open photo workspace</Link>
        </details>
      </div>
    </main>
  );
}
