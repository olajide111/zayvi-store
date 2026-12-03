"use client";

import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {returnedKredalOrderId} from "@/lib/kredal-test-return";

import { Suspense, useEffect, useMemo, useState } from "react";

type OrderSummary = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  total: number;
  currency: string;
  paymentStatus: string;
  fulfilmentStatus: string;
  orderStatus: string;
  createdAt: string;
};

type OrderItem = {
  id: string;
  productName: string;
  sku?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  currency: string;
};

type OrderDetail = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  currency: string;
  paymentStatus: string;
  fulfilmentStatus: string;
  items: OrderItem[];
};

type ReturnRow = {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  marketCode: string;
  status: string;
  reason: string;
  refundStatus: string;
  needsRefundMatch?: boolean;
  requestedRefundAmount: number;
  currency: string;
  quantityRequested: number;
  quantityReceived: number;
  quantityRestocked: number;
  requestedAt: string;
  updatedAt: string;
};

function money(value: number, currency: string) {
  return new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "NGN" ? 0 : 2,
  }).format(Number(value || 0));
}

function pill(value: string) {
  if (["completed", "refunded", "received"].includes(value)) {
    return "bg-emerald-50 text-emerald-700";
  }
  if (["requested", "approved", "pending_provider", "partially_refunded"].includes(value)) {
    return "bg-amber-50 text-amber-700";
  }
  if (["rejected", "cancelled"].includes(value)) {
    return "bg-red-50 text-red-700";
  }
  return "bg-gray-100 text-gray-600";
}

export default function AdminReturnsPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm">Loading returns…</p>}>
      <ReturnsRoute />
    </Suspense>
  );
}

function ReturnsRoute() {
  const params = useSearchParams();
  const scope = returnedKredalOrderId(params.get("order_id"));
  const refundQueue = params.get("queue") === "refunds";
  return <ReturnsWorkspace key={`${scope}:${refundQueue}`} scope={scope} refundQueue={refundQueue} />;
}

function ReturnsWorkspace({ scope, refundQueue }: { scope: string; refundQueue: boolean }) {
  const [returns, setReturns] = useState<ReturnRow[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [orderId, setOrderId] = useState(scope);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createdReturnId, setCreatedReturnId] = useState("");
  const [orderError, setOrderError] = useState("");
  const selectedOrder = order?.id === orderId ? order : null;
  const eligibleOrder = selectedOrder && ["paid", "partially_refunded"].includes(selectedOrder.paymentStatus)
    ? selectedOrder
    : null;

  async function load() {
    setLoading(true);
    setError("");

    try {
      const options = { credentials: "include", cache: "no-store" } as const;
      const params = new URLSearchParams();
      if (scope) params.set("order_id", scope);
      if (refundQueue) params.set("queue", "refunds");
      const [returnsResponse, ordersResponse] = await Promise.all([
        fetch(params.size ? `/api/admin/returns?${params}` : "/api/admin/returns", options),
        scope || refundQueue ? null : fetch("/api/admin/orders", options),
      ]);

      if (returnsResponse.status === 401 || ordersResponse?.status === 401) {
        window.location.href = "/admin";
        return;
      }

      const returnsPayload = await returnsResponse.json();
      if (!returnsResponse.ok) {
        throw new Error(returnsPayload?.error || "Unable to load returns.");
      }
      const loadedReturns: ReturnRow[] = Array.isArray(returnsPayload.returns) ? returnsPayload.returns : [];
      setReturns(loadedReturns.filter((item) =>
        (!scope || item.orderId === scope) && (!refundQueue || item.needsRefundMatch === true)
      ));

      if (ordersResponse) {
        const ordersPayload = await ordersResponse.json();
        if (!ordersResponse.ok) {
          throw new Error(ordersPayload?.error || "Unable to load orders.");
        }
        setOrders(Array.isArray(ordersPayload.orders) ? ordersPayload.orders.filter(
          (item: OrderSummary) => ["paid", "partially_refunded"].includes(item.paymentStatus)
        ) : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load returns.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!orderId) {
      setOrder(null);
      setOrderError("");
      setQuantities({});
      return;
    }

    const controller = new AbortController();
    setOrder(null);
    setOrderError("");
    setQuantities({});

    async function loadOrder() {
      try {
        const response = await fetch(
          "/api/admin/orders/" + encodeURIComponent(orderId),
          {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          }
        );
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Unable to load order detail.");
        }

        if (controller.signal.aborted) return;
        setOrder(payload.order || payload);
        const next: Record<string, string> = {};
        for (const item of (payload.order || payload).items || []) {
          next[item.id] = "0";
        }
        setQuantities(next);
      } catch (err) {
        if (controller.signal.aborted) return;
        setOrderError(
          err instanceof Error ? err.message : "Unable to load order detail."
        );
      }
    }

    void loadOrder();
    return () => controller.abort();
  }, [orderId]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();

    return returns.filter((item) => {
      const matchesQuery =
        !term ||
        item.returnNumber.toLowerCase().includes(term) ||
        item.orderNumber.toLowerCase().includes(term) ||
        item.customerName.toLowerCase().includes(term) ||
        item.customerEmail.toLowerCase().includes(term);

      const matchesStatus = status === "all" || item.status === status;

      return matchesQuery && matchesStatus;
    });
  }, [returns, query, status]);

  async function createReturn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!eligibleOrder || working) {
      setError("Select a paid order first.");
      return;
    }

    const items = eligibleOrder.items
      .map((item) => ({
        orderItemId: item.id,
        quantity: Number(quantities[item.id] || 0),
      }))
      .filter((item) => item.quantity > 0);

    if (items.length === 0) {
      setError("Select at least one item quantity to return.");
      return;
    }

    setWorking(true);
    setError("");
    setNotice("");
    setCreatedReturnId("");

    try {
      const response = await fetch("/api/admin/returns", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderId: eligibleOrder.id,
          reason,
          items,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Unable to create return.");
      }

      setNotice(
        `${payload.return?.returnNumber || "Return"} created and awaiting review.`
      );
      setCreatedReturnId(returnedKredalOrderId(payload.return?.id));
      if (!scope) setOrderId("");
      setReason("");
      setQuantities({});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create return.");
    } finally {
      setWorking(false);
    }
  }

  const activeCount = returns.filter((item) =>
    ["requested", "approved", "received"].includes(item.status)
  ).length;
  const pendingRefunds = returns.filter(
    (item) => item.needsRefundMatch ?? (item.refundStatus === "pending_provider" && ["approved", "received"].includes(item.status))
  ).length;
  const returnsHref = scope ? `/admin/returns?order_id=${scope}` : "/admin/returns";
  const restocked = returns.reduce(
    (sum, item) => sum + Number(item.quantityRestocked || 0),
    0
  );

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading section="Operations" title={refundQueue ? "Refunds to match" : "Returns"} description={refundQueue ? "Open returns that need a provider refund match, oldest updated first." : "Review requests, reconcile refunds and inspect goods before restocking."}>
        {scope ? (
          <>
            <Link href={`/admin/orders/${scope}`} prefetch={false} className={adminAction}>Back to order</Link>
            <Link href="/admin/returns" prefetch={false} className={adminAction}>All returns</Link>
          </>
        ) : <Link href="/admin/orders" prefetch={false} className={adminAction}>Orders</Link>}
        {refundQueue && <Link href={returnsHref} prefetch={false} className={adminAction}>{scope ? "All returns for this order" : "All returns"}</Link>}
      </AdminPageHeading>

      <section className="mx-auto max-w-[1500px] px-4 py-5 sm:px-7 lg:px-8">
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-xs text-[#52635b]">Active returns</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{activeCount}</div>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            {refundQueue
              ? <div className="text-xs text-[#52635b]">Refunds to match in this list</div>
              : <Link href={`${returnsHref}${scope ? "&" : "?"}queue=refunds`} className="text-xs font-semibold text-[#215241] underline">Refunds to match</Link>}
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{pendingRefunds}</div>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-xs text-[#52635b]">Units restocked</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{restocked}</div>
          </div>
        </div>

        {notice && (
          <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
            {notice}
            {createdReturnId && <Link href={`/admin/returns/${createdReturnId}`} className="ml-2 font-semibold underline">Open return</Link>}
          </div>
        )}
        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {scope && selectedOrder && (
          <h2 className="mt-6 text-lg font-semibold">Returns for {selectedOrder.orderNumber}</h2>
        )}
        {orderError && <p role="alert" className="mt-4 text-sm text-red-700">{orderError}</p>}
        {scope && selectedOrder && !eligibleOrder && (
          <p className="mt-4 text-sm text-[#52635b]">A new return requires a paid or partially refunded order. Existing returns are shown below.</p>
        )}
        {!refundQueue && (scope ? Boolean(eligibleOrder) : orders.length > 0) && (
          <form
            onSubmit={createReturn}
            className="mt-6 rounded-2xl border border-gray-200 bg-white p-5"
          >
            <div>
              <h2 className="text-sm font-semibold">Create return request</h2>
              <p className="mt-1 text-xs text-[#52635b]">
                {scope ? "Enter the quantities being returned." : "Select a paid order and the exact quantities being returned."}
              </p>
            </div>

            {!scope && <select
              aria-label="Paid order"
              disabled={working}
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              className="mt-4 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm"
            >
              <option value="">Select paid order</option>
              {orders.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.orderNumber} · {item.customerName} ·{" "}
                  {money(item.total, item.currency)}
                </option>
              ))}
            </select>}

            {eligibleOrder && (
              <div className="mt-4 overflow-hidden rounded-xl border border-gray-100">
                {eligibleOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="grid gap-3 border-b border-gray-100 px-4 py-3 last:border-b-0 md:grid-cols-[minmax(0,1fr)_120px_140px]"
                  >
                    <div>
                      <div className="text-sm font-semibold">{item.productName}</div>
                      <div className="mt-1 text-xs text-[#52635b]">
                        {item.sku || "No SKU"} · ordered {item.quantity} ·{" "}
                        {money(item.unitPrice, item.currency)} each
                      </div>
                    </div>
                    <div className="text-xs text-gray-500 md:text-right">
                      {money(item.lineTotal, item.currency)}
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={item.quantity}
                      step="1"
                      value={quantities[item.id] || "0"}
                      onChange={(event) =>
                        setQuantities((current) => ({
                          ...current,
                          [item.id]: event.target.value,
                        }))
                      }
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      aria-label={`Return quantity for ${item.productName}`}
                    />
                  </div>
                ))}
              </div>
            )}

            <textarea
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              aria-label="Reason for return"
              placeholder="Reason for return"
              className="mt-4 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm"
            />

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={working || !eligibleOrder}
                className="rounded-xl bg-[#17251e] px-5 py-3 text-xs font-semibold text-white disabled:opacity-40"
              >
                {working ? "Creating..." : "Create return"}
              </button>
            </div>
          </form>
        )}
        {!scope && !refundQueue && !loading && !error && orders.length === 0 && (
          <div className="mt-5 rounded-xl border border-[#dfe6e1] bg-white p-4">
            <h2 className="text-sm font-semibold">No paid orders available for a return</h2>
            <p className="mt-1 text-sm text-[#52635b]">You can start a return when an eligible paid order appears in Preview.</p>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 md:flex-row">
          <input
            aria-label="Search returns"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={scope ? "Search returns for this order" : "Search return, order or customer"}
            className="min-w-0 flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm"
          />
          <select
            aria-label="Return status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="requested">Requested</option>
            <option value="approved">Approved</option>
            <option value="received">Received</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-gray-400">
            Loading returns...
          </div>
        ) : error && returns.length === 0 ? null : visible.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-12 text-center">
            <h2 className="text-base font-semibold">No matching returns</h2>
            <p className="mt-2 text-sm text-gray-500">
              {refundQueue ? "No open refund matches need attention under these filters." : scope ? "No returns match these filters for this order." : "Create a return from a paid order when goods need to come back."}
            </p>
          </div>
        ) : (
          <div className="mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="divide-y divide-gray-100">
              {visible.map((item) => (
                <a
                  key={item.id}
                  href={`/admin/returns/${item.id}`}
                  className="grid gap-4 px-5 py-4 hover:bg-[#fafbf9] xl:grid-cols-[135px_minmax(0,1fr)_112px_120px_110px]"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#23432d]">
                      {item.returnNumber}
                    </div>
                    <div className="mt-1 text-xs text-[#52635b]">
                      {item.orderNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-medium">{item.customerName}</div>
                    <div className="mt-1 truncate text-xs text-[#52635b]">
                      {item.reason}
                    </div>
                  </div>
                  <div>
                    <span
                      className={
                        "inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold " +
                        pill(item.status)
                      }
                    >
                      {item.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs text-[#52635b]">Refund</div>
                    <div className="mt-1 text-sm font-semibold">
                      {money(item.requestedRefundAmount, item.currency)}
                    </div>
                    <div className="mt-1 text-[11px] text-gray-400">
                      {item.refundStatus.replaceAll("_", " ")}
                    </div>
                  </div>
                  <div className="text-xs text-gray-500">
                    {item.quantityRequested} requested · {item.quantityReceived} received ·{" "}
                    {item.quantityRestocked} restocked
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
