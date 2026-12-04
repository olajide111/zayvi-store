"use client";

import Link from "next/link";
import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";

import { useEffect, useMemo, useState } from "react";
import { useAdminDialog } from "@/components/admin/useAdminDialog";

type FallbackSupplier = {
  supplierId: string;
  supplierName: string;
  supplierOfferId: string;
  supplierSku?: string | null;
  unitCost: number | null;
  leadTimeDays: number | null;
  stockStatus: string;
  externalStockQuantity: number | null;
  sourceUpdatedAt?: string | null;
};

type ReplenishmentItem = {
  tenantProductId: string;
  productId: string;
  productName: string;
  canonicalCode: string;
  image: string;
  marketCode: "GB" | "NG";
  currency: string;
  sellingPrice: number | null;
  publicationStatus: string;
  availabilityStatus: string;
  inventoryTracked: boolean;
  inventoryLevelId: string | null;
  locationName?: string | null;
  onHand: number | null;
  reserved: number;
  safetyStock: number;
  availableToSell: number | null;
  attentionReason:
    | "inventory_not_tracked"
    | "no_sellable_stock"
    | "at_safety_threshold";
  severity: "setup" | "critical" | "warning";
  inventoryUpdatedAt?: string | null;
  fallbackSupplier?: FallbackSupplier | null;
};

type ReplenishmentResponse = {
  source: string;
  marketCode: "GB" | "NG";
  generatedAt: string;
  autoReorderEnabled: boolean;
  total: number;
  items: ReplenishmentItem[];
};

function money(value: number | null, currency: string) {
  if (value === null) return "—";
  return new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "NGN" ? 0 : 2,
  }).format(value);
}

function reasonLabel(reason: ReplenishmentItem["attentionReason"]) {
  if (reason === "inventory_not_tracked") return "Inventory not tracked";
  if (reason === "no_sellable_stock") return "No sellable stock";
  return "At safety threshold";
}

export default function AdminReplenishmentPage() {
  const [market, setMarket] = useState<"GB" | "NG">("GB");
  const [data, setData] = useState<ReplenishmentResponse | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const ask = useAdminDialog();
  const [creatingOfferId, setCreatingOfferId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          "/api/admin/replenishment?market=" + encodeURIComponent(market),
          { credentials: "include", cache: "no-store" }
        );

        if (response.status === 401) {
          window.location.href = "/admin";
          return;
        }

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Unable to load replenishment watchlist.");
        }

        setData(payload);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load replenishment watchlist."
        );
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [market]);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (data?.items ?? []).filter(
      (item) =>
        !normalized ||
        item.productName.toLowerCase().includes(normalized) ||
        item.canonicalCode.toLowerCase().includes(normalized)
    );
  }, [data, query]);

  async function createDraftPurchaseOrder(item: ReplenishmentItem) {
    if (!item.fallbackSupplier) return;

    const raw = await ask.prompt({
      title: `Draft purchase order for ${item.productName}`,
      detail: "This creates a draft only. Nothing is sent to the supplier.",
      field: {
        name: "quantity",
        label: "Purchase quantity",
        initial: "1",
        required: true,
        inputMode: "numeric",
        validate: (value) =>
          Number.isSafeInteger(Number(value)) && Number(value) >= 1 ? null : "Enter a whole number, 1 or more.",
      },
      submitLabel: "Create draft",
    });
    if (raw === null) return;

    const quantity = Number(raw);
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      setError("Purchase quantity must be a positive whole number.");
      return;
    }

    setCreatingOfferId(item.fallbackSupplier.supplierOfferId);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/purchase-orders", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          supplierOfferId: item.fallbackSupplier.supplierOfferId,
          quantity,
          notes: `Created from replenishment watchlist for ${item.productName}.`,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Unable to create purchase order.");
      }

      const created = payload.purchaseOrder;
      setNotice(`Draft purchase order ${created.poNumber} created.`);

      if (created?.id) {
        window.location.href = `/admin/purchase-orders/${created.id}`;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to create purchase order."
      );
    } finally {
      setCreatingOfferId("");
    }
  }

  const critical =
    data?.items.filter((item) => item.severity === "critical").length ?? 0;
  const warnings =
    data?.items.filter((item) => item.severity === "warning").length ?? 0;
  const setup =
    data?.items.filter((item) => item.severity === "setup").length ?? 0;

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading section="Operations" title="Replenishment watchlist" description="Review stock gaps and create draft purchase orders from verified offers.">
        <Link href="/admin/inventory" prefetch={false} className={adminAction}>Inventory</Link>
        <Link href="/admin/purchase-orders" prefetch={false} className={adminAction}>Purchase orders</Link>
      </AdminPageHeading>

      <section className="mx-auto max-w-[1500px] px-4 py-5 sm:px-7 lg:px-8">
        <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-sm font-semibold text-amber-800">
                Inventory attention only
              </div>
              <p className="mt-1 max-w-4xl text-xs leading-5 text-amber-700">
                This view flags real stock gaps and shows the best verified supplier fallback when one exists.
                Zayvi does not invent reorder quantities and automatic purchasing is disabled.
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-amber-200 bg-white p-1">
              {(["GB", "NG"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setMarket(code)}
                  className={
                    "rounded-lg px-4 py-2 text-xs font-semibold " +
                    (market === code
                      ? "bg-[#17251e] text-white"
                      : "text-gray-600")
                  }
                >
                  {code === "GB" ? "UK · GBP" : "Nigeria · NGN"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-red-100 bg-white p-5">
            <div className="text-xs text-[#52635b]">No sellable stock</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{critical}</div>
          </div>
          <div className="rounded-2xl border border-amber-100 bg-white p-5">
            <div className="text-xs text-[#52635b]">At safety threshold</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{warnings}</div>
          </div>
          <div className="rounded-2xl border border-blue-100 bg-white p-5">
            <div className="text-xs text-[#52635b]">Inventory setup needed</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{setup}</div>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-4">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search product or SKU"
            className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#78927d]"
          />
        </div>

        {loading && (
          <div className="py-16 text-center text-sm text-gray-400">
            Loading replenishment watchlist...
          </div>
        )}

        {notice && (
          <div className="mt-6 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
            {notice}
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && visible.length > 0 && (
          <div className="mt-6 space-y-4">
            {visible.map((item) => (
              <section
                key={item.tenantProductId}
                className="rounded-2xl border border-gray-200 bg-white p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 gap-4">
                    <img
                      src={item.image}
                      alt=""
                      className="h-14 w-14 rounded-xl border border-gray-100 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {item.productName}
                      </div>
                      <div className="mt-1 text-xs text-[#52635b]">
                        {item.canonicalCode} · {item.publicationStatus.replaceAll("_", " ")}
                      </div>
                      <div className="mt-2 inline-flex rounded-full bg-gray-100 px-2.5 py-1 text-[10px] font-semibold text-gray-600">
                        {reasonLabel(item.attentionReason)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-gray-400">On hand</div>
                      <div className="mt-1 font-semibold">{item.onHand ?? "—"}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Reserved</div>
                      <div className="mt-1 font-semibold">{item.reserved}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Safety</div>
                      <div className="mt-1 font-semibold">{item.safetyStock}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Available</div>
                      <div className="mt-1 font-semibold">{item.availableToSell ?? "—"}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl bg-[#fafbf9] p-4">
                    <div className="text-[11px] uppercase tracking-wide text-gray-400">
                      Current product economics
                    </div>
                    <div className="mt-2 text-sm font-semibold">
                      Selling price: {money(item.sellingPrice, item.currency)}
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      Location: {item.locationName || "Not configured"}
                    </div>
                  </div>

                  <div
                    className={
                      "rounded-xl p-4 " +
                      (item.fallbackSupplier
                        ? "border border-emerald-100 bg-emerald-50"
                        : "border border-dashed border-gray-200 bg-white")
                    }
                  >
                    <div className="text-[11px] uppercase tracking-wide text-gray-400">
                      Verified supplier fallback
                    </div>

                    {item.fallbackSupplier ? (
                      <>
                        <div className="mt-2 text-sm font-semibold">
                          {item.fallbackSupplier.supplierName}
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-3 text-xs">
                          <div>
                            <div className="text-gray-400">Unit cost</div>
                            <div className="mt-1 font-semibold">
                              {money(item.fallbackSupplier.unitCost, item.currency)}
                            </div>
                          </div>
                          <div>
                            <div className="text-gray-400">Lead</div>
                            <div className="mt-1 font-semibold">
                              {item.fallbackSupplier.leadTimeDays === null
                                ? "Unknown"
                                : item.fallbackSupplier.leadTimeDays + "d"}
                            </div>
                          </div>
                          <div>
                            <div className="text-gray-400">Reported qty</div>
                            <div className="mt-1 font-semibold">
                              {item.fallbackSupplier.externalStockQuantity ?? "Unknown"}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <a
                            href={`/admin/suppliers/${item.fallbackSupplier.supplierId}`}
                            className="rounded-lg border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            Review supplier
                          </a>
                          <button
                            type="button"
                            disabled={
                              creatingOfferId ===
                              item.fallbackSupplier.supplierOfferId
                            }
                            onClick={() => void createDraftPurchaseOrder(item)}
                            className="rounded-lg bg-[#17251e] px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-40"
                          >
                            Create draft PO
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="mt-2 text-sm text-gray-500">
                        No verified supplier fallback with available stock is recorded.
                      </div>
                    )}
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}

        {!loading && !error && visible.length === 0 && (
          <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-12 text-center">
            <h2 className="text-base font-semibold">No inventory attention items</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-gray-500">
              No tracked products in this market are currently below their configured stock controls.
            </p>
          </div>
        )}

        {data && (
          <div className="mt-5 flex flex-col gap-1 text-[11px] text-gray-400 md:flex-row md:justify-between">
            <span>
              Automatic reordering: {data.autoReorderEnabled ? "enabled" : "disabled"}
            </span>
            <span>
              Generated {new Date(data.generatedAt).toLocaleString("en-GB")}
            </span>
          </div>
        )}
      </section>
      {ask.dialog}
    </main>
  );
}
