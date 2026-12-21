import { merchantOrderHref } from "@/lib/merchant-order-links";
import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import type { Metadata } from "next";
import SupplierBuyingQueue from "./SupplierBuyingQueue";
import { advanceTestReturn, saveShipment, saveSupplierPurchase } from "./actions";
import Link from "next/link";
import { testReturnLabels, testReturnSteps } from "@/lib/merchant-test-return";
import Form from "next/form";
import { ChevronDown, ClipboardList, FlaskConical, Package, RotateCcw, Search } from "lucide-react";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";
import ordersStyles from "./orders.module.css";

export const metadata: Metadata = { title: "Seller orders | Zayvi", robots: { index: false } };

const label = (value: string) => value.replaceAll("_", " ").replace(/^./u, first => first.toUpperCase());
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const formatTotal = (market: string, currency: string, total: number) =>
  new Intl.NumberFormat(market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency }).format(total);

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
  testReturn?: string;
  purchase?: string | string[];
  shipment?: string | string[];
  view?: string;
  q?: string;
  market?: string;
}> }) {
  const { purchase, shipment, view, q, testReturn, market: requestedMarket } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const market = requestedMarket === "GB" || requestedMarket === "NG" ? requestedMarket : "";
  const filtered = Boolean(query || market);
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
  const visibleOrders = viewOrders?.filter(order => matchesReference(order.orderNumber) && (!market || order.market === market));
  const visibleKredal = showTests && showKredal && market !== "GB" && matchesReference(current.reference);
  const viewHref = showTests ? ordersPath + "?view=test" : ordersPath;

  return (
    <div className={ordersStyles.page}>
      <header className={ordersStyles.heading}>
        <div>
          <h1>Orders</h1>
          <p>Track payments, dispatch and returns for your store.</p>
        </div>
        <Link className={workspace.secondaryButton} href="/platform/app/workspace#checkout-tests">
          <FlaskConical size={17} aria-hidden="true" /> Run a checkout test
        </Link>
      </header>
      <nav className={ordersStyles.tabs} aria-label="Order views">
        <Link href={ordersPath} aria-current={showTests ? undefined : "page"}>
          Customer orders {customerOrders && <span>{customerOrders.length}</span>}
        </Link>
        <Link href={ordersPath + "?view=test"} aria-current={showTests ? "page" : undefined}>
          Test orders {testOrders && <span>{testOrders.length + (showKredal ? 1 : 0)}</span>}
        </Link>
      </nav>
      {!showTests && customerOrders && <dl className={ordersStyles.overview} aria-label="Recent customer order summary">
        <div><dt><ClipboardList size={17} aria-hidden="true" /> Customer orders</dt><dd>{customerOrders.length}</dd></div>
        <div><dt><Package size={17} aria-hidden="true" /> Paid to fulfil</dt><dd>{customerOrders.filter(order => order.paymentStatus === "paid" &&
          (order.fulfilmentStatus === "unfulfilled" || order.fulfilmentStatus === "processing") && order.orderStatus !== "cancelled").length}</dd></div>
        <div><dt><RotateCcw size={17} aria-hidden="true" /> Open returns</dt><dd>{customerOrders.reduce((total, order) => total + order.openReturns, 0)}</dd></div>
      </dl>}
      {showTests && <div className={ordersStyles.testNotice}>
        <FlaskConical size={18} aria-hidden="true" />
        <p>Test orders use simulated payments.</p>
        <Link className={workspace.inlineLink} href="/platform/app/workspace/payments#test-checkout">Payment setup</Link>
      </div>}
      {showTests && testReturn === "pending" && <p className={workspace.banner} role="status">
        The payment provider has yet to confirm the full refund. Use Check or retry test refund to verify the same request.
      </p>}
      {showTests && testReturn === "unavailable" && <p className={workspace.banner} role="alert">
        This test step could not be confirmed. Check the current status and try again.
      </p>}
      {purchaseMessage && !showTests && <p className={workspace.banner} role="status">{purchaseMessage}</p>}
      {!showTests && customerOrders && <SupplierBuyingQueue recordPurchase={saveSupplierPurchase} orders={customerOrders.flatMap(order => {
        if (!order.supplierDelivery || !order.supplierItems?.length) return [];
        const purchased = new Set(order.supplierPurchases?.map(item => item.itemId));
        const items = order.supplierItems.filter(item => !purchased.has(item.id));
        return [{ reference: order.orderNumber, currency: order.currency, delivery: order.supplierDelivery, items }];
      })} />}
      {feedback && <p className={workspace.banner} role="status">{feedback}</p>}
      <section className={ordersStyles.panel} aria-labelledby="seller-orders-list">
        <div className={ordersStyles.toolbar}>
          <h2 id="seller-orders-list">{showTests ? "Recent test orders" : "Recent customer orders"}</h2>
          {(viewOrders?.length || visibleKredal || filtered) ? (
            <Form key={`${market}:${query}`} action={ordersPath} className={ordersStyles.search} role="search" aria-label="Find orders">
              {showTests && <input type="hidden" name="view" value="test" />}
              <label className={ordersStyles.searchInput}>
                <Search size={16} aria-hidden="true" />
                <input aria-label="Order reference" name="q" type="search" defaultValue={query} maxLength={80} placeholder="Search order reference" />
              </label>
              <select aria-label="Market" name="market" defaultValue={market}>
                <option value="">All markets</option>
                <option value="GB">United Kingdom</option>
                <option value="NG">Nigeria</option>
              </select>
              <button className={workspace.secondaryButton} type="submit">Apply</button>
              {filtered && <Link className={workspace.inlineLink} href={viewHref}>Clear filters</Link>}
            </Form>
          ) : null}
        </div>
        {visibleKredal && (
          <section className={ordersStyles.kredal} aria-labelledby="current-kredal-test">
            <div>
              <h3 id="current-kredal-test">Current Kredal Pay test</h3>
              <p>Nigeria · {current.quote.product}</p>
              <p className={ordersStyles.reference}>{current.reference}</p>
              {current.quote.variant && <p>Size {current.quote.variant.size} · SKU {current.quote.variant.sku}</p>}
            </div>
            <strong>{formatTotal("NG", "NGN", (current.quote.priceMinor + current.quote.deliveryMinor) / 100)}</strong>
            <span className={ordersStyles.badge} data-status={payment.status}>{label(payment.status)}</span>
            <Link className={workspace.inlineLink} href={kredalPayments}>View Kredal test payment</Link>
          </section>
        )}
        {!visibleOrders ? (
          <p className={ordersStyles.unavailable} role="status">Orders are temporarily unavailable. Reload this page to try again.</p>
        ) : visibleOrders.length === 0 && visibleKredal ? null : visibleOrders.length === 0 ? (
          <div className={ordersStyles.empty}>
            <span className={ordersStyles.emptyIcon}><ClipboardList size={22} aria-hidden="true" /></span>
            <h3>{filtered ? "No matching orders" : showTests ? "No test orders yet" : "No customer orders yet"}</h3>
            <p>{filtered ? "Try a different reference or market." : showTests ? "Recorded orders appear here after a test checkout." : "Orders appear here when customers buy from your store."}</p>
            {!filtered && <Link className={workspace.secondaryButton} href={showTests ? "/platform/app/workspace/payments#test-checkout" : "/platform/app/workspace/preview"}>
              {showTests ? "Open payment setup" : "Open buyer preview"}
            </Link>}
          </div>
        ) : (
          <>
            <div className={ordersStyles.columnHeadings} aria-hidden="true">
              <span>Order</span><span>Market</span><span>Payment</span><span>Fulfilment</span><span>Total</span>
            </div>
            <ul className={ordersStyles.orderList} role="list">
              {visibleOrders.map((order) => {
                const testStep = order.testReturn?.step;
                const nextTestStep = testReturnSteps[testStep ? testReturnSteps.indexOf(testStep) + 1 : 0];
                return (
                <li key={order.orderNumber}>
                  <details className={ordersStyles.orderDetails} open={showTests && query === order.orderNumber ? true : undefined}>
                    <summary className={ordersStyles.row}>
                      <span className={ordersStyles.identity}>
                        <strong className={ordersStyles.reference}>{order.orderNumber}</strong>
                        <time dateTime={order.createdAt}>{date.format(new Date(order.createdAt))}</time>
                        {order.testVariants?.map(({ sku, size }, index) => <span key={`${sku}:${index}`}>Size {size} · SKU {sku}</span>)}
                      </span>
                      <span className={ordersStyles.market}>
                        <span className={ordersStyles.fieldLabel}>Market</span>
                        {order.market === "NG" ? "Nigeria" : order.market === "GB" ? "United Kingdom" : order.market}
                      </span>
                      <span className={ordersStyles.payment}>
                        <span className={ordersStyles.fieldLabel}>Payment</span>
                        <span className={ordersStyles.badge} data-status={order.paymentStatus}>{label(order.paymentStatus)}</span>
                      </span>
                      <span className={ordersStyles.fulfilment}>
                        <span className={ordersStyles.fieldLabel}>Fulfilment</span>
                        <span className={ordersStyles.badge} data-status={order.fulfilmentStatus}>{label(order.fulfilmentStatus)}</span>
                      </span>
                      <span className={ordersStyles.total}>
                        <span className={ordersStyles.fieldLabel}>Total</span>
                        <strong>{formatTotal(order.market, order.currency, Number(order.total))}</strong>
                      </span>
                      <ChevronDown className={ordersStyles.chevron} size={18} aria-hidden="true" />
                    </summary>
                    <div className={ordersStyles.orderBody}>
                      <Link className={workspace.inlineLink} href={merchantOrderHref(order.orderNumber)}>Open order details</Link>
                      {showTests && order.testReturnAvailable && <section aria-label="Preview delivery and return">
                        <h3>Preview delivery and return</h3>
                        <p>Dispatch, delivery and item receipt are simulated. Refunds are verified with the test payment provider.</p>
                        <p><strong>{testStep ? testReturnLabels[testStep] : "Ready to simulate dispatch"}</strong></p>
                        {testStep && <p>Test tracking · SIM-{order.orderNumber.slice(-8).toUpperCase()}</p>}
                        {order.testReturn?.refundId && <p>Provider refund · {order.testReturn.refundId}</p>}
                        {testStep === "refund" && <p>Verified full refund · {formatTotal(order.market, order.currency, Number(order.total))}</p>}
                        {order.testReturn?.restockedAt && <p>One unit returned to test stock.</p>}
                        {nextTestStep && <form action={advanceTestReturn.bind(null, order.orderNumber, "list")}>
                          <button className={workspace.secondaryButton} type="submit" name="step" value={nextTestStep}>
                            {{ dispatch: "Simulate dispatch", deliver: "Simulate delivery", request: "Request test return",
                              approve: "Approve test return", receive: "Receive test return", refund: "Check or retry test refund" }[nextTestStep]}
                          </button>
                        </form>}
                      </section>}
                      <dl className={styles.onboardingSummary}>
                        <div><dt>Order status</dt><dd>{label(order.orderStatus)}</dd></div>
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
                    </div>
                  </details>
                </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
