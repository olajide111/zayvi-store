import { recordSquareSandboxPayment } from "../infra/lambda/square-sandbox-ledger";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";
import { parseTestCheckoutOrder, type TestCheckoutOrder } from "./merchant-test-checkout";
import { writeTestCheckoutOrder } from "./merchant-test-checkout-db";
import { restockPreviewSale } from "./merchant-preview-stock-db";
import {
  parseTestRefundTarget, parseTestReturnProgress, testReturnSteps,
  type TestRefundTarget, type TestReturnCommand, type TestReturnProgress,
} from "./merchant-test-return";

async function readSandboxOrder(client: StoreDatabaseClient, context: StoreRequestContext, reference: string) {
  const { tenantId, store } = context;
  const { rows: [profile] } = await client.query(`
    SELECT setup_profile->'merchantTestReturns'->$3::text AS progress,
      setup_profile->'merchantTestCheckout' AS current,
      setup_profile->'merchantKredalTestHistory'->$3::text->'checkout' AS history
    FROM public.stores WHERE tenant_id = $1 AND id = $2
  `, [tenantId, store.id, reference]);
  if (!profile) throw new Error("Preview store is unavailable.");
  const progress = parseTestReturnProgress(profile.progress);

  if (reference.startsWith("SQ-TEST-")) {
    const { rows } = await client.query(`
      SELECT a.provider_reference AS "paymentId", a.provider_payload->>'squareOrderId' AS "squareOrderId",
        (o.total * 100)::bigint::text AS "amountMinor"
      FROM public.commerce_orders o JOIN public.commerce_payment_attempts a
        ON a.tenant_id = o.tenant_id AND a.order_id = o.id
      WHERE o.tenant_id = $1 AND o.store_id = $2 AND o.order_number = $3
        AND o.source = 'preview' AND o.market_code = 'GB' AND o.currency_code = 'GBP'
        AND o.payment_status IN ('paid', 'partially_refunded', 'refunded')
        AND a.provider = 'square' AND a.currency_code = 'GBP' AND a.amount = o.total
        AND a.status IN ('captured', 'partially_refunded', 'refunded') AND a.provider_payload->>'mode' = 'sandbox'
    `, [tenantId, store.id, reference]);
    const row = rows.length === 1 ? rows[0] : null;
    return { progress, target: row && parseTestRefundTarget({ ...row, reference, provider: "square", amountMinor: Number(row.amountMinor) }) };
  }

  const current = parseTestCheckoutOrder(profile.current);
  const checkout = current?.reference === reference ? current : parseTestCheckoutOrder(profile.history);
  if (!checkout?.payeeVerified || checkout.reference !== reference || !checkout.payment ||
      !["paid", "partially_refunded", "refunded"].includes(checkout.payment.status)) return { progress, target: null };
  const { rows } = await client.query(`
    SELECT 1 FROM public.commerce_payment_connections
    WHERE tenant_id=$1 AND store_id=$2 AND platform='kredal'
      AND external_connection_id=$3 AND status='active' AND metadata->>'mode'='test'
  `, [tenantId, store.id, checkout.connectionId]);
  const target = rows.length === 1 ? parseTestRefundTarget({
    provider: "kredal", reference, paymentId: checkout.payment.paymentId, connectionId: checkout.connectionId,
    amountMinor: checkout.quote.priceMinor + checkout.quote.deliveryMinor,
  }) : null;
  return { target, progress, checkout, current };
}

async function updateKredalOrder(client: StoreDatabaseClient, context: StoreRequestContext, checkout: TestCheckoutOrder, current: TestCheckoutOrder | null) {
  if (!checkout.payment) return false;
  const refunded = { ...checkout, payment: { ...checkout.payment, status: "refunded" as const, checkoutUrl: null } };
  // Preserve a more recent checkout while updating the older paid order's history.
  if (current) return writeTestCheckoutOrder(client, context.tenantId, context.store.id,
    current.reference === refunded.reference ? refunded : current, { completed: refunded });
  return false;
}

async function saveReturnProgress(client: StoreDatabaseClient, context: StoreRequestContext, reference: string, progress: TestReturnProgress) {
  const { rows } = await client.query(`
    UPDATE public.stores SET setup_profile = jsonb_set(
      setup_profile, '{merchantTestReturns}', COALESCE(setup_profile->'merchantTestReturns', '{}'::jsonb)
        || jsonb_build_object($3::text,$4::jsonb)
    )
    WHERE tenant_id=$1 AND id=$2 RETURNING id
  `, [context.tenantId, context.store.id, reference, JSON.stringify(progress)]);
  if (rows.length !== 1) throw new Error("Test return could not be recorded.");
}

export async function updateMerchantTestReturn(client: StoreDatabaseClient, context: StoreRequestContext, command: TestReturnCommand): Promise<TestRefundTarget | true> {
  const { tenantId, store } = context;
  // The RPC holds the store row lock across the verification and local state updates.
  const { reference } = command;
  const { target, progress, checkout, current } = await readSandboxOrder(client, context, reference);
  if (command.action === "restock") {
    if (progress?.step !== "refund") throw new Error("Reconcile the full test refund before restocking.");
    if (progress.restockedAt) return true;
    if (!await restockPreviewSale(client, { tenantId, storeId: store.id }, reference)) {
      throw new Error("This test order has no recorded stock sale to restock.");
    }
    await saveReturnProgress(client, context, reference, { ...progress, restockedAt: new Date().toISOString() });
    return true;
  }
  if (!target) throw new Error("No matching paid sandbox order.");
  if (command.action === "read-refund") {
    if (progress?.step !== "receive" && progress?.step !== "refund") throw new Error("Receive the test return before refunding.");
    return target;
  }
  const step = command.action === "record-refund" ? "refund" : command.action;
  if (command.action === "record-refund" && command.amountMinor !== target.amountMinor) throw new Error("Refund total did not match.");
  const previous = progress ? testReturnSteps.indexOf(progress.step) : -1;
  const next = testReturnSteps.indexOf(step);
  if (next <= previous) return true;
  if (next !== previous + 1) throw new Error("Finish the preceding test step first.");

  if (command.action === "record-refund") {
    if (target.provider === "square") {
      await recordSquareSandboxPayment(client, tenantId, {
        orderNumber: target.reference, squareOrderId: target.squareOrderId, paymentId: target.paymentId,
        amountMinor: target.amountMinor, refundedMinor: command.amountMinor,
      });
    } else if (!checkout || !await updateKredalOrder(client, context, checkout, current ?? null)) {
      throw new Error("Kredal refund could not be recorded.");
    }
  }

  const updatedAt = new Date().toISOString();
  const saved: TestReturnProgress = {
    step, updatedAt,
    events: { ...(progress ? { [progress.step]: progress.updatedAt, ...progress.events } : {}), [step]: updatedAt },
    ...(command.action === "record-refund" && command.refundId ? { refundId: command.refundId } : {}),
  };
  await saveReturnProgress(client, context, reference, saved);
  return true;
}
