"use client";

import Link from "next/link";
import { useState } from "react";
import { PRINTFUL_SUPPLIER, findPrintfulRegistryRecord, printfulSupplierProducts } from "@/lib/hammy-printful";

type RegistrySupplier = { id: string; name: string; supplierCode: string; website?: string | null; verificationStatus?: string };

/** Printful on the Suppliers page: status, the Hammy products it handles, and a staff-only button to add its registry record. */
export default function PrintfulSupplierCard({ suppliers, loaded, onAdded }: { suppliers: RegistrySupplier[]; loaded: boolean; onAdded: () => Promise<void> | void }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const record = findPrintfulRegistryRecord(suppliers);
  const products = printfulSupplierProducts();

  async function addRecord() {
    if (saving || record) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/suppliers", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerKey: PRINTFUL_SUPPLIER.code, name: PRINTFUL_SUPPLIER.name, website: PRINTFUL_SUPPLIER.website, ...PRINTFUL_SUPPLIER.registry }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || "Could not add Printful to the supplier registry.");
      setMessage(payload?.supplier?.created === false ? "Printful was already in the supplier registry (added in another session)." : "Printful added to the supplier registry. It stays pending review.");
      await onAdded();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add Printful to the supplier registry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="printful-supplier" className="mt-6 rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="printful-supplier" className="text-sm font-semibold">{PRINTFUL_SUPPLIER.name} <span className="font-normal text-[#52635b]">· {PRINTFUL_SUPPLIER.kind} for {PRINTFUL_SUPPLIER.store}</span></h2>
          <p className="mt-1"><span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">{PRINTFUL_SUPPLIER.status}</span></p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href={PRINTFUL_SUPPLIER.draftsPage} prefetch={false} className="rounded-xl border border-gray-200 px-3 py-2 font-medium">Printful drafts</Link>
          {record
            ? <Link href={`/admin/suppliers/${record.id}`} prefetch={false} className="rounded-xl border border-gray-200 px-3 py-2 font-medium">Registry record</Link>
            : <button type="button" onClick={addRecord} disabled={saving || !loaded} className="rounded-xl bg-[#23432d] px-3 py-2 font-medium text-white disabled:opacity-60">{saving ? "Adding…" : "Add Printful to registry"}</button>}
        </div>
      </div>
      {message && <p role="status" className="mt-3 text-xs text-[#23432d]">{message}</p>}
      <p className="mt-3 text-xs leading-5 text-[#52635b]">Drafts only: nothing is confirmed, paid or made until staff confirm it in Printful. Hammy checkout is not live, so Printful handles no customer orders yet.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <caption className="sr-only">Hammy products handled by Printful</caption>
          <thead><tr className="border-b border-gray-200 text-[#52635b]"><th className="py-2 pr-3 font-medium">Hammy product</th><th className="py-2 pr-3 font-medium">Printful product</th><th className="py-2 pr-3 font-medium">Artwork</th><th className="py-2 pr-3 font-medium">Placement</th><th className="py-2 pr-3 font-medium">Price</th><th className="py-2 font-medium">Test draft</th></tr></thead>
          <tbody>
            {products.map(product => (
              <tr key={product.productId} className="border-b border-gray-100">
                <td className="py-2 pr-3 font-medium">{product.name}</td><td className="py-2 pr-3">{product.printfulProduct}</td><td className="py-2 pr-3">{product.artwork}</td><td className="py-2 pr-3">{product.placement}</td><td className="py-2 pr-3">£{product.price}</td><td className="py-2">#{product.testDraftOrderId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-[#52635b]">Orders handled by Printful: none yet.</p>
    </section>
  );
}
