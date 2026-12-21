import { Check, Circle, Clock3 } from "lucide-react";
import type { MerchantOrderSummary } from "@/lib/merchant-orders";
import { testReturnLabels, testReturnSteps } from "@/lib/merchant-test-return";
import styles from "./order-detail.module.css";

export const orderLabel = (value: string) => value === "pending_provider" ? "Awaiting payment provider"
  : value.replaceAll("_", " ").replace(/^./u, character => character.toUpperCase());
export const orderMarket = (market: string) => market === "GB" ? "United Kingdom" : market === "NG" ? "Nigeria" : market;
export const orderMoney = (order: MerchantOrderSummary) => new Intl.NumberFormat(order.market === "NG" ? "en-NG" : "en-GB", {
  style: "currency", currency: order.currency,
}).format(Number(order.total));

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const pendingLabels = ["Dispatch", "Delivery", "Return request", "Return approval", "Return receipt", "Refund verification"];

type TimelineEntry = { id: string; label: string; at?: string | null; state: "complete" | "current" | "upcoming"; detail?: string };

function timeline(order: MerchantOrderSummary): TimelineEntry[] {
  const entries: TimelineEntry[] = [{ id: "order", label: "Order recorded", at: order.createdAt, state: "complete" }];
  if (order.testReturnAvailable) {
    const progress = order.testReturn;
    const completed = progress ? testReturnSteps.indexOf(progress.step) : -1;
    return entries.concat(testReturnSteps.map((step, index) => ({
      id: step, label: index <= completed ? testReturnLabels[step] : pendingLabels[index],
      at: progress?.events?.[step] ?? (step === progress?.step ? progress.updatedAt : undefined),
      state: index <= completed ? "complete" : index === completed + 1 ? "current" : "upcoming",
    })));
  }

  for (const [index, shipment] of (order.shipments ?? []).entries()) {
    if (shipment.dispatchedAt) entries.push({ id: `dispatch-${index}`, label: "Dispatched", at: shipment.dispatchedAt, detail: shipment.productName, state: "complete" });
    if (shipment.deliveredAt) entries.push({ id: `delivery-${index}`, label: "Delivered", at: shipment.deliveredAt, detail: shipment.productName, state: "complete" });
  }
  for (const entry of order.returns ?? []) {
    entries.push({
      id: entry.reference, label: "Return requested", at: entry.requestedAt,
      detail: `${entry.reference} · ${orderLabel(entry.status)} · ${orderLabel(entry.refundStatus)}`, state: "complete",
    });
  }
  return entries.sort((left, right) => Date.parse(left.at ?? "") - Date.parse(right.at ?? ""));
}

export default function OrderTimeline({ order }: { order: MerchantOrderSummary }) {
  return (
    <ol className={styles.timeline} aria-label="Order timeline" role="list">
      {timeline(order).map(({ id, label, state, at, detail }) => {
        const Icon = state === "complete" ? Check : state === "current" ? Clock3 : Circle;
        return (
          <li key={id} data-stage={state} aria-current={state === "current" ? "step" : undefined}>
            <span className={styles.marker}><Icon size={15} aria-hidden="true" /></span>
            <div>
              <strong>{label}</strong>
              {at && <time dateTime={at}>{date.format(new Date(at))} UK time</time>}
              {detail && <p>{detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
