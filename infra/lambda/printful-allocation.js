const crypto = require("node:crypto");

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states = ["draft", "pending", "failed", "canceled", "onhold", "inprocess", "partial", "fulfilled"];

function failure(message, statusCode) {
  return Object.assign(new Error(message), { statusCode });
}

/** Stable key for one Zayvi order + allocation: "zv" + 30 hex = 32 characters (Printful's external_id limit). */
function printfulExternalKey(orderId, allocationId) {
  return "zv" + crypto.createHash("sha256").update(`${orderId.toLowerCase()}:${allocationId.toLowerCase()}`).digest("hex").slice(0, 30);
}

function view(row, shipments) {
  return {
    allocationId: row.id,
    externalKey: row.printful_external_key,
    printfulOrderId: row.printful_order_id === null || row.printful_order_id === undefined ? null : Number(row.printful_order_id),
    state: row.printful_state,
    checkedAt: row.printful_checked_at,
    lastError: row.printful_last_error,
    shipments: shipments ?? []
  };
}

async function lockAllocation(tx, tenantId, orderId, allocationId) {
  if (!uuid.test(orderId) || !uuid.test(allocationId)) throw failure("Supply a valid order and allocation ID.", 400);
  // Lock the order first, as the other fulfilment writers do, so simultaneous staff clicks are serialised.
  const order = await tx.query(`
    SELECT id, order_status, payment_status, fulfilment_status, customer_name, customer_email, delivery_address
      FROM commerce_orders WHERE tenant_id = $1 AND id = $2 FOR UPDATE
  `, [tenantId, orderId]);
  if (!order.rows.length) throw failure("Order not found.", 404);

  // The allocation must belong to this order's plan, be a supplier allocation, and point at the PRINTFUL supplier.
  const found = await tx.query(`
    SELECT a.*, i.merchant_sku, i.product_name, i.selected_options
      FROM commerce_fulfilment_allocations a
      JOIN commerce_fulfilment_plans p ON p.tenant_id = a.tenant_id AND p.id = a.fulfilment_plan_id
      JOIN commerce_supplier_offers o ON o.tenant_id = a.tenant_id AND o.id = a.supplier_offer_id
      JOIN commerce_suppliers s ON s.tenant_id = o.tenant_id AND s.id = o.supplier_id
      JOIN commerce_order_items i ON i.tenant_id = a.tenant_id AND i.id = a.order_item_id AND i.order_id = p.order_id
     WHERE a.tenant_id = $1 AND a.id = $2 AND p.order_id = $3
       AND a.source_type = 'supplier' AND s.supplier_code = 'PRINTFUL'
     FOR UPDATE OF a
  `, [tenantId, allocationId, orderId]);
  if (!found.rows.length) throw failure("Printful supplier allocation not found for this order.", 404);
  return { order: order.rows[0], allocation: found.rows[0] };
}

async function shipmentRows(tx, tenantId, allocationId) {
  const { rows } = await tx.query(`
    SELECT printful_shipment_id, carrier, tracking_number, tracking_url, status, shipped_at
      FROM commerce_printful_shipments WHERE tenant_id = $1 AND allocation_id = $2 ORDER BY shipped_at NULLS LAST, printful_shipment_id
  `, [tenantId, allocationId]);
  return rows.map((row) => ({
    shipmentId: Number(row.printful_shipment_id), carrier: row.carrier, trackingNumber: row.tracking_number,
    trackingUrl: row.tracking_url, status: row.status, shippedAt: row.shipped_at
  }));
}

/**
 * Staff action on a PAID order. Reserves the stable key (once) and returns everything needed to build the draft.
 * Never talks to Printful. A second call returns the same key and any Printful order already recorded.
 */
async function reservePrintfulAllocation(tx, tenantId, orderId, allocationId) {
  const { order, allocation } = await lockAllocation(tx, tenantId, orderId, allocationId);
  if (order.payment_status !== "paid") throw failure("Printful drafts can only be created from a paid order.", 409);
  if (order.order_status === "cancelled" || order.fulfilment_status === "cancelled" || allocation.execution_status === "cancelled") {
    throw failure("A cancelled order or allocation cannot be sent to Printful.", 409);
  }

  const key = allocation.printful_external_key || printfulExternalKey(orderId, allocationId);
  // A short lease stops two staff clicks from submitting at once. A lease older than 90 seconds is treated as abandoned.
  const leaseHeld = allocation.printful_order_id === null && allocation.printful_state === "submitting" &&
    allocation.printful_reserved_at && Date.now() - new Date(allocation.printful_reserved_at).getTime() < 90_000;
  let current = allocation;
  if (!leaseHeld) {
    const updated = await tx.query(`
      UPDATE commerce_fulfilment_allocations
         SET printful_external_key = $3,
             printful_state = CASE WHEN printful_order_id IS NULL THEN 'submitting' ELSE printful_state END,
             printful_reserved_at = CASE WHEN printful_order_id IS NULL THEN now() ELSE printful_reserved_at END,
             updated_at = now()
       WHERE tenant_id = $1 AND id = $2 RETURNING *
    `, [tenantId, allocationId, key]);
    current = { ...allocation, ...updated.rows[0] };
  }
  return {
    ...view(current, await shipmentRows(tx, tenantId, allocationId)),
    leaseHeld: Boolean(leaseHeld),
    order: {
      customerName: order.customer_name, customerEmail: order.customer_email, deliveryAddress: order.delivery_address
    },
    item: {
      sku: current.merchant_sku, productName: current.product_name, quantity: current.quantity, selectedOptions: current.selected_options
    }
  };
}

/** Read-only: the allocation's Printful link, state, last-checked time and shipments. Takes no lease and changes nothing. */
async function readPrintfulAllocation(tx, tenantId, orderId, allocationId) {
  const { allocation } = await lockAllocation(tx, tenantId, orderId, allocationId);
  return view(allocation, await shipmentRows(tx, tenantId, allocationId));
}

/** Records the Printful order against the allocation. Safe to repeat; refuses a different Printful order. */
async function attachPrintfulOrder(tx, tenantId, orderId, allocationId, input) {
  const { printfulOrderId, state } = input ?? {};
  if (!Number.isSafeInteger(printfulOrderId) || printfulOrderId < 1 || !states.includes(state)) {
    throw failure("Supply the Printful order ID and a known state.", 400);
  }
  const { allocation } = await lockAllocation(tx, tenantId, orderId, allocationId);
  if (!allocation.printful_external_key) throw failure("Reserve the allocation before recording a Printful order.", 409);
  if (allocation.printful_order_id !== null && Number(allocation.printful_order_id) !== printfulOrderId) {
    throw failure("This allocation is already linked to a different Printful order.", 409);
  }
  const updated = await tx.query(`
    UPDATE commerce_fulfilment_allocations
       SET printful_order_id = $3, printful_state = $4, printful_checked_at = now(), printful_last_error = NULL, updated_at = now()
     WHERE tenant_id = $1 AND id = $2 RETURNING *
  `, [tenantId, allocationId, printfulOrderId, state]);
  return view(updated.rows[0], await shipmentRows(tx, tenantId, allocationId));
}

/** Records a refresh: state, last-checked time and every shipment (split shipments each keep their own tracking). */
async function recordPrintfulStatus(tx, tenantId, orderId, allocationId, input) {
  const { state, shipments = [] } = input ?? {};
  if (!states.includes(state) || !Array.isArray(shipments) || shipments.length > 20) {
    throw failure("Supply a known Printful state and up to 20 shipments.", 400);
  }
  const { allocation } = await lockAllocation(tx, tenantId, orderId, allocationId);
  if (allocation.printful_order_id === null) throw failure("No Printful order is linked to this allocation.", 409);
  for (const s of shipments) {
    const text = (v, max) => (typeof v === "string" && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) ? v : null);
    if (!Number.isSafeInteger(s?.shipmentId) || s.shipmentId < 1) throw failure("Each shipment needs an ID.", 400);
    const url = text(s.trackingUrl, 500);
    await tx.query(`
      INSERT INTO commerce_printful_shipments (tenant_id, allocation_id, printful_shipment_id, carrier, tracking_number, tracking_url, status, shipped_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (tenant_id, allocation_id, printful_shipment_id) DO UPDATE
        SET carrier = EXCLUDED.carrier, tracking_number = EXCLUDED.tracking_number, tracking_url = EXCLUDED.tracking_url,
            status = EXCLUDED.status, shipped_at = EXCLUDED.shipped_at, updated_at = now()
    `, [tenantId, allocationId, s.shipmentId, text(s.carrier, 120), text(s.trackingNumber, 180),
        url && /^https:\/\//.test(url) ? url : null, text(s.status, 40), Number.isFinite(Date.parse(s.shippedAt)) ? new Date(s.shippedAt).toISOString() : null]);
  }
  const updated = await tx.query(`
    UPDATE commerce_fulfilment_allocations
       SET printful_state = $3, printful_checked_at = now(), printful_last_error = NULL, updated_at = now()
     WHERE tenant_id = $1 AND id = $2 RETURNING *
  `, [tenantId, allocationId, state]);
  return view(updated.rows[0], await shipmentRows(tx, tenantId, allocationId));
}

/** A failed submission or refresh stays visible and recoverable: the last known state is kept, only the error is recorded. */
async function recordPrintfulFailure(tx, tenantId, orderId, allocationId, input) {
  const message = typeof input?.message === "string" ? input.message.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 300) : "";
  if (!message) throw failure("Supply the failure message.", 400);
  await lockAllocation(tx, tenantId, orderId, allocationId);
  const updated = await tx.query(`
    UPDATE commerce_fulfilment_allocations SET printful_last_error = $3,
           printful_state = CASE WHEN printful_order_id IS NULL THEN 'reserved' ELSE printful_state END, updated_at = now()
     WHERE tenant_id = $1 AND id = $2 RETURNING *
  `, [tenantId, allocationId, message]);
  return view(updated.rows[0], await shipmentRows(tx, tenantId, allocationId));
}

module.exports = { readPrintfulAllocation, printfulExternalKey, reservePrintfulAllocation, attachPrintfulOrder, recordPrintfulStatus, recordPrintfulFailure };
