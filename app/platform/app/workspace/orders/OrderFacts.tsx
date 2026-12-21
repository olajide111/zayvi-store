import type { MerchantOrderSummary } from "@/lib/merchant-orders";
import { testReturnSteps } from "@/lib/merchant-test-return";
import { orderLabel, orderMarket, orderMoney } from "./OrderTimeline";
import styles from "./order-detail.module.css";

export default function OrderFacts({ order }: { order: MerchantOrderSummary }) {
  const completed = order.testReturn ? testReturnSteps.indexOf(order.testReturn.step) : -1;
  const delivery = order.testReturnAvailable
    ? completed >= 1 ? "Delivered in Preview" : completed === 0 ? "In transit in Preview" : "Awaiting simulated dispatch"
    : orderLabel(order.fulfilmentStatus);
  const returnStep = order.testReturn?.step;
  const returnStatus = returnStep === "refund" ? "Completed"
    : returnStep === "receive" ? "Received" : returnStep === "approve" ? "Approved" : returnStep === "request" ? "Requested"
    : order.returns?.[0] ? orderLabel(order.returns[0].status) : "No return recorded";
  return (
    <>
      <dl className={styles.facts}>
        <div><dt>Market</dt><dd>{orderMarket(order.market)}</dd></div>
        <div><dt>Payment</dt><dd>{orderLabel(order.paymentStatus)}</dd></div>
        <div><dt>Delivery</dt><dd>{delivery}</dd></div>
        <div><dt>Return</dt><dd>{returnStatus}</dd></div>
        <div><dt>{returnStep === "refund" ? "Full refund verified" : "Order total"}</dt><dd>{orderMoney(order)}</dd></div>
        {order.testReturnAvailable && completed >= 0 && <div><dt>Simulated tracking</dt><dd>SIM-{order.orderNumber.slice(-8).toUpperCase()}</dd></div>}
      </dl>
      {Boolean(order.items?.length || order.testVariants?.length) && (
        <div className={styles.items}>
          <h2>Items</h2>
          {order.items?.map(({ name, quantity }, index) => <p key={`${name}:${index}`}>{name} × {quantity}</p>)}
          {order.testVariants?.map(({ sku, size }, index) => <p key={`${sku}:${index}`}>Size {size} · SKU {sku}</p>)}
        </div>
      )}
    </>
  );
}
