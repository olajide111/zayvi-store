import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";
import { canUseCommerceAdmin } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";

type Listing = {
  listingId: string;
  productId: string;
  name: string;
  sku: string | null;
  status: string;
  ukPrice: string | null;
  ukPublication: string | null;
  activeVariants: number;
  inventoryRecords: number;
  activeOffers: number;
};

type StoreInventory = {
  storeId: string;
  status: string;
  defaultMarket: string | null;
  markets: string[];
  hasThemeSettings: boolean;
  contentRecords: number;
  listingCount: number;
  testOrders: number;
  otherOrders: number;
  ordersWithPayment: number;
  paymentAttempts: number;
  listings: Listing[];
};

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const pilotPath = "/admin/pilots/hammy";

export default async function HammyInventoryPage() {
  if (process.env.VERCEL_ENV !== "preview") notFound();
  if (!canUseCommerceAdmin(await cookies())) redirect("/admin");

  const response = await callZayviAwsApi("/stores/hammy/adoption-inventory");
  const data = response.data as { source?: string; inventory?: StoreInventory | null } | null;
  const inventory = response.ok && data?.source === "postgresql" ? data.inventory : undefined;

  return (
    <main className="min-h-screen bg-[#f7f8f6]">
      <AdminPageHeading section="Platform Admin · Hammy pilot" title="Hammy store inventory"
        description="Verify the stored catalogue, supplier offers and order history before linking a merchant account.">
        <Link href={pilotPath} className={adminAction}>Back to Hammy pilot</Link>
      </AdminPageHeading>
      <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
        {inventory === undefined ? (
          <p className="rounded-xl border bg-white p-5" role="status">The Preview backend did not return an inventory. Hammy’s database record is still unverified.</p>
        ) : inventory === null ? (
          <p className="rounded-xl border bg-white p-5" role="status">The Preview database returned no Hammy store for the configured tenant.</p>
        ) : (
          <>
            <section className="rounded-xl border bg-white p-5 sm:p-6" aria-labelledby="hammy-record">
              <h2 id="hammy-record" className="text-lg font-semibold">Store record</h2>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
                <div><dt className="text-slate-600">Store ID</dt><dd className="break-all font-mono">{inventory.storeId}</dd></div>
                <div><dt className="text-slate-600">Status</dt><dd className="capitalize">{inventory.status}</dd></div>
                <div><dt className="text-slate-600">Markets</dt><dd>{inventory.markets?.join(", ") || inventory.defaultMarket || "No markets saved"}</dd></div>
                <div><dt className="text-slate-600">Theme settings</dt><dd>{inventory.hasThemeSettings ? "Saved" : "No settings saved"}</dd></div>
                <div><dt className="text-slate-600">Storefront content records</dt><dd>{inventory.contentRecords}</dd></div>
              </dl>
            </section>
            <section className="rounded-xl border bg-white p-5 sm:p-6" aria-labelledby="hammy-orders">
              <h2 id="hammy-orders" className="text-lg font-semibold">Order history</h2>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div><dt className="text-slate-600">Test orders</dt><dd>{inventory.testOrders}</dd></div>
                <div><dt className="text-slate-600">Other orders</dt><dd>{inventory.otherOrders}</dd></div>
                <div><dt className="text-slate-600">Orders with payment</dt><dd>{inventory.ordersWithPayment}</dd></div>
                <div><dt className="text-slate-600">Payment attempts</dt><dd>{inventory.paymentAttempts}</dd></div>
              </dl>
            </section>
            <section className="rounded-xl border bg-white p-5 sm:p-6" aria-labelledby="hammy-stored-listings">
              <h2 id="hammy-stored-listings" className="text-lg font-semibold">Stored catalogue</h2>
              <p className="mt-1 text-sm text-slate-600">Showing {inventory.listings.length} of {inventory.listingCount} listings.</p>
              {inventory.listings.length > 0 && (
                <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Hammy catalogue table">
                  <table className="w-full min-w-[46rem] text-left text-sm">
                    <thead className="border-b text-slate-600"><tr>
                      <th scope="col" className="px-3 py-2">Product</th><th scope="col" className="px-3 py-2">Status</th>
                      <th scope="col" className="px-3 py-2">UK price</th><th scope="col" className="px-3 py-2">Active variants</th>
                      <th scope="col" className="px-3 py-2">Inventory records</th><th scope="col" className="px-3 py-2">Active offers</th>
                    </tr></thead>
                    <tbody className="divide-y">{inventory.listings.map(row => (
                      <tr key={row.listingId}>
                        <th scope="row" className="px-3 py-3 font-medium">
                          {row.name}<span className="block text-xs font-normal text-slate-600">{row.sku || "No merchant SKU"}</span>
                          <details className="mt-1 text-xs font-normal"><summary>Record IDs</summary><p>Listing {row.listingId}</p><p>Product {row.productId}</p></details>
                        </th>
                        <td className="px-3 py-3 capitalize">{row.status}{row.ukPublication && ` · ${row.ukPublication.replaceAll("_", " ")}`}</td>
                        <td className="px-3 py-3">{row.ukPrice === null ? "No UK price" : gbp.format(Number(row.ukPrice))}</td>
                        <td className="px-3 py-3">{row.activeVariants}</td><td className="px-3 py-3">{row.inventoryRecords}</td><td className="px-3 py-3">{row.activeOffers}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
