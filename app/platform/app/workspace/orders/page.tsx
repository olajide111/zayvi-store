import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import type { Metadata } from "next";
import SupplierBuyingQueue from "./SupplierBuyingQueue";
import { saveShipment, saveSupplierPurchase } from "./actions";
import Link from "next/link";
import Form from "next/form";
import { ClipboardList, Info, Search } from "lucide-react";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";
import ordersStyles from "./orders.module.css";

export const metadata: Metadata = { title: "Seller orders | Zayvi", robots: { index: false } };

const label = (value: string) => value.replaceAll("_", " ");
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const shipmentFeedback = new Map([
  ["dispatched", "Dispatch recorded."],
  ["delivered", "Delivery recorded."],
  ["invalid", "Enter a carrier or delivery method and a tracking or handover reference."],
  ["unavailable", "This shipment could not be updated. Check its current status and try again."],
]);

const purchaseFeedback = new Map([
  ["recorded", "Supplier order recorded."],
  ["invalid", "Enter a valid supplier order reference."],
  ["unavailable", "The supplier purchase could not be recorded. Check the order and any existing supplier reference."],
]);

const ordersPath = "/platform/app/workspace/orders";
const kredalPayments = "/platform/app/workspace/payments?market=NG#test-checkout";

export default async function SellerOrders({ searchParams }: { searchParams: Promise<{
  purchase?: string | string[];
  shipment?: string | string[];
  view?: string;
  q?: string;
}> }) {
  const { purchase, shipment, view, q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const matchesReference = (reference: string) => reference.toLowerCase().includes(query.toLowerCase());
  const purchaseMessage = typeof purchase === "string" ? purchaseFeedback.get(purchase) : undefined;
  const feedback = typeof shipment === "string" ? shipmentFeedback.get(shipment) : undefined;
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect(merchantWorkspaceSignIn(view === "test" ? ordersPath + "?view=test" : ordersPath));

  const [orders, kredal] = await Promise.all([
    session.runtime.readOrders(session.token).catch(() => null),
    session.runtime.checkout.read(session.token).catch(() => null),
  ]);
  const current = kredal?.order;
  const payment = current?.payment;
  const showKredal = current && payment &&
    ["paid", "partially_refunded", "refunded"].includes(payment.status) &&
    !orders?.some(order => order.preview && order.orderNumber === current.reference);
  const showTests = view === "test";
  const customerOrders = orders?.filter(order => !order.preview);
  const testOrders = orders?.filter(order => order.preview);
  const viewOrders = showTests ? testOrders : customerOrders;
  const visibleOrders = viewOrders?.filter(order => matchesReference(order.orderNumber));
  const visibleKredal = showTests && showKredal && matchesReference(current.reference);
  const viewHref = showTests ? ordersPath + "?view=test" : ordersPath;

  return (
    <div className={ordersStyles.page}>
      <header className={ordersStyles.heading}>
        <div>
          <h1>Orders</h1>
          <p>Track payments, dispatch and returns for your store.</p>
        </div>
        <Link className={workspace.secondaryButton} href="/platform/app/workspace#checkout-tests">Run a checkout test</Link>
      </header>
      <nav className={`${workspace.tabs} ${ordersStyles.filters}`} aria-label="Order views">
        <Link href={ordersPath} aria-current={showTests ? undefined : "page"}>Customer orders{customerOrders && ` (${customerOrders.length})`}</Link>
        <Link href={ordersPath + "?view=test"} aria-current={showTests ? "page" : undefined}>Test orders{testOrders && ` (${testOrders.length + (showKredal ? 1 : 0)})`}</Link>
      </nav>
      {!showTests && customerOrders && <dl className={ordersStyles.overview} aria-label="Recent customer order summary">
        <div><dt>Customer orders</dt><dd>{customerOrders.length}</dd></div>
        <div><dt>Paid · to fulfil</dt><dd>{customerOrders.filter(order => order.paymentStatus === "paid" &&
          (order.fulfilmentStatus === "unfulfilled" || order.fulfilmentStatus === "processing") && order.orderStatus !== "cancelled").length}</dd></div>
        <div><dt>Open returns</dt><dd>{customerOrders.reduce((total, order) => total + order.openReturns, 0)}</dd></div>
      </dl>}
      {showTests && <p className={workspace.banner}><Info size={17} aria-hidden="true" /> <span>These orders are from test checkouts. Check <Link className={workspace.inlineLink} href="/platform/app/workspace/payments#test-checkout">Payments</Link> for provider setup.</span></p>}
      {(Boolean(viewOrders?.length) || (showTests && showKredal) || query) && (
        <Form key={query} action={ordersPath} className={ordersStyles.search} role="search">
          {showTests && <input type="hidden" name="view" value="test" />}
          <label htmlFor="order-reference-search">Find an order</label>
          <div>
            <input id="order-reference-search" name="q" type="search" defaultValue={query} maxLength={80} placeholder="Order reference" />
            <button className={workspace.secondaryButton} type="submit"><Search size={16} aria-hidden="true" /> Search</button>
            {query && <Link className={workspace.inlineLink} href={viewHref}>Clear search</Link>}
          </div>
        </Form>
      )}
      {visibleKredal && (
        <section className={ordersStyles.order} aria-labelledby="current-kredal-test">
          <div className={ordersStyles.orderHeading}>
            <div>
              <h2 id="current-kredal-test">Current Kredal Pay test</h2>
              <p>Nigeria · {current.quote.product}</p>
            </div>
            <strong>{new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(
              (current.quote.priceMinor + current.quote.deliveryMinor) / 100
            )}</strong>
          </div>
          <dl className={styles.onboardingSummary}>
            <div><dt>Order reference</dt><dd>{current.reference}</dd></div>
            <div><dt>Payment</dt><dd>{label(payment.status)}</dd></div>
          </dl>
          <Link className={workspace.inlineLink} href={kredalPayments}>View Kredal test payment</Link>
        </section>
      )}
      {purchaseMessage && !showTests && <p className={workspace.banner} role="status">{purchaseMessage}</p>}
      {!showTests && customerOrders && <SupplierBuyingQueue recordPurchase={saveSupplierPurchase} orders={customerOrders.flatMap(order => {
        if (!order.supplierDelivery || !order.supplierItems?.length) return [];
        const purchased = new Set(order.supplierPurchases?.map(item => item.itemId));
        const items = order.supplierItems.filter(item => !purchased.has(item.id));
        return [{ reference: order.orderNumber, currency: order.currency, delivery: order.supplierDelivery, items }];
      })} />}
      {feedback && <p className={workspace.banner} role="status">{feedback}</p>}
      {!visibleOrders ? (
        <p className={workspace.banner} role="status">Orders are temporarily unavailable. Reload this page to try again.</p>
      ) : visibleOrders.length === 0 && visibleKredal ? null : visibleOrders.length === 0 ? (
        <section className={ordersStyles.empty} aria-labelledby="seller-orders-empty">
          <span className={ordersStyles.emptyIcon}><ClipboardList size={22} aria-hidden="true" /></span>
          <h2 id="seller-orders-empty">{query ? "No matching orders" : showTests ? "No test orders yet" : "No customer orders yet"}</h2>
          <p>{query ? "Check the order reference and try again." : showTests ? "Recorded orders appear here after a test checkout." : "Orders appear here when customers buy from your store."}</p>
          <Link className={workspace.secondaryButton} href={query ? viewHref : showTests ? "/platform/app/workspace/payments#test-checkout" : "/platform/app/workspace/preview"}>
            {query ? "Clear search" : showTests ? "Open payment setup" : "Open buyer preview"}
          </Link>
        </section>
      ) : (
        <section className={ordersStyles.list} aria-labelledby="seller-orders-list">
          <h2 id="seller-orders-list">{showTests ? "Recent test orders" : "Recent customer orders"}</h2>
          <ul>
            {visibleOrders.map((order) => (
              <li className={ordersStyles.order} key={order.orderNumber}>
                <div className={ordersStyles.orderHeading}>
                  <div>
                    <h3>{order.orderNumber}</h3>
                    <p>{order.market === "NG" ? "Nigeria" : "United Kingdom"} · <time dateTime={order.createdAt}>{date.format(new Date(order.createdAt))}</time></p>
                  </div>
                  <strong>{new Intl.NumberFormat(order.market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency: order.currency }).format(Number(order.total))}</strong>
                </div>
                <dl className={styles.onboardingSummary}>
                  <div><dt>Order</dt><dd>{label(order.orderStatus)}</dd></div>
                  <div><dt>Payment</dt><dd><span className={workspace.statusBadge} data-status={order.paymentStatus === "paid" ? "ready" : undefined}>{label(order.paymentStatus)}</span></dd></div>
                  <div><dt>Fulfilment</dt><dd>{label(order.fulfilmentStatus)}</dd></div>
                  <div><dt>Open returns</dt><dd>{order.openReturns}</dd></div>
                </dl>
                {order.supplierItems?.length ? (
                  <details>
                    <summary>Supplier purchase details</summary>
                    <p>{order.preview ? "Preview only. Do not place a supplier order for this test." : "Review the current listing, cost and availability before ordering."}</p>
                    <ul>
                      {order.supplierItems.map(({ name, quantity, source }, index) => (
                        <li key={index}>
                          <strong>{name} × {quantity}</strong>
                          {source.variant && <p>Variant or SKU: {source.variant}</p>}
                          <p>Current supplier cost per unit: {order.currency} {source.itemCost} + {source.shipping} shipping</p>
                          <a className={workspace.inlineLink} href={source.url} target="_blank" rel="noopener noreferrer">Open supplier listing</a>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {order.supplierPurchases?.length ? (
                  <details open>
                    <summary>Recorded supplier orders ({order.supplierPurchases.length})</summary>
                    <ul>
                      {order.supplierPurchases.map(item => (
                        <li key={item.itemId}>{item.name} × {item.quantity} · {item.reference}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                <details>
                  <summary>Shipment tracking {order.shipments?.length ? `(${order.shipments.length})` : null}</summary>
                  {order.shipments === null ? (
                    <p>Shipment tracking is temporarily unavailable.</p>
                  ) : order.shipments.length === 0 ? (
                    <p>No dispatch recorded yet.</p>
                  ) : (
                    <ul>
                      {order.shipments.map((shipment, index) => (
                        <li key={index}>
                          <strong>{shipment.productName} × {shipment.quantity}</strong>
                          <dl className={styles.onboardingSummary}>
                            <div><dt>Status</dt><dd>{label(shipment.status)}</dd></div>
                            {shipment.carrier && <div><dt>Carrier</dt><dd>{shipment.carrier}</dd></div>}
                            <div><dt>Tracking or handover reference</dt><dd>{shipment.trackingNumber ?? "Pending"}</dd></div>
                            {shipment.dispatchedAt && <div><dt>Dispatched</dt><dd><time dateTime={shipment.dispatchedAt}>{date.format(new Date(shipment.dispatchedAt))}</time></dd></div>}
                            {shipment.deliveredAt && <div><dt>Delivered</dt><dd><time dateTime={shipment.deliveredAt}>{date.format(new Date(shipment.deliveredAt))}</time></dd></div>}
                          </dl>
                          {shipment.nextAction && (
                            <form action={saveShipment}>
                              <input type="hidden" name="orderId" value={shipment.orderId} />
                              <input type="hidden" name="allocationId" value={shipment.allocationId} />
                              <input type="hidden" name="action" value={shipment.nextAction} />
                              {shipment.nextAction === "dispatch" && (
                                <>
                                  <label>Carrier or delivery method <input name="carrier" maxLength={120} required /></label>
                                  <label>Tracking or handover reference <input name="trackingNumber" maxLength={180} required /></label>
                                </>
                              )}
                              <button className={styles.primary} type="submit">{shipment.nextAction === "dispatch" ? "Record dispatch" : "Confirm delivery"}</button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
                <details>
                  <summary>Recent returns and refunds</summary>
                  {order.returns === null ? (
                    <p>Return details are temporarily unavailable.</p>
                  ) : order.returns.length === 0 ? (
                    <p>No returns recorded for this order.</p>
                  ) : (
                    <ul>
                      {order.returns.map((entry) => (
                        <li key={entry.reference}>
                          <strong>{entry.reference}</strong>
                          <dl className={styles.onboardingSummary}>
                            <div><dt>Return</dt><dd>{label(entry.status)}</dd></div>
                            <div><dt>Refund</dt><dd>{entry.refundStatus === "pending_provider" ? "Awaiting payment provider" : label(entry.refundStatus)}</dd></div>
                            <div><dt>Requested</dt><dd><time dateTime={entry.requestedAt}>{date.format(new Date(entry.requestedAt))}</time></dd></div>
                          </dl>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
