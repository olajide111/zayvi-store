const cjTrackingMigration = "0037_cj_allocation_tracking.sql";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cjId = /^[A-Za-z0-9_-]{1,64}$/;

function failure(message, statusCode) {
  return Object.assign(new Error(message), { statusCode });
}

function trackingResult(row) {
  return {
    allocationId: row.id,
    cjOrderId: row.cj_order_id,
    carrier: row.carrier,
    trackingNumber: row.tracking_number,
    observedAt: row.cj_tracking_observed_at
  };
}

async function recordCjTracking(tx, tenantId, orderId, allocationId, input) {
  const { cjOrderId, observation } = input ?? {};
  if (!uuid.test(orderId) || !uuid.test(allocationId) || typeof cjOrderId !== "string" || !cjId.test(cjOrderId)) {
    throw failure("Supply a valid order ID, allocation ID and CJ order ID.", 400);
  }

  let observedAt = null;
  let carrier = null;
  let trackingNumber = null;
  if (observation != null) {
    const time = typeof observation.observedAt === "string" ? Date.parse(observation.observedAt) : NaN;
    carrier = typeof observation.carrier === "string" ? observation.carrier.trim() : null;
    trackingNumber = typeof observation.trackingNumber === "string" ? observation.trackingNumber.trim() : null;
    if (!["SHIPPED", "DELIVERED"].includes(observation.status) || !Number.isFinite(time) || time > Date.now() + 60_000 ||
        !trackingNumber || trackingNumber.length > 180 || (carrier?.length ?? 0) > 120 ||
        /[\u0000-\u001f\u007f]/.test(trackingNumber + (carrier ?? ""))) {
      throw failure("Supply a verified shipment timestamp, tracking number and supported CJ status.", 400);
    }
    observedAt = new Date(time).toISOString();
  }

  // Serialize with the existing fulfilment and payment writers, which lock the order first.
  const order = await tx.query(`
    SELECT id, order_status, fulfilment_status
      FROM commerce_orders
     WHERE tenant_id = $1 AND id = $2
     FOR UPDATE
  `, [tenantId, orderId]);
  if (!order.rows.length) throw failure("Order not found.", 404);
  if (order.rows[0].order_status === "cancelled" || order.rows[0].fulfilment_status === "cancelled") {
    throw failure("A cancelled order cannot receive CJ tracking updates.", 409);
  }

  const { rows } = await tx.query(`
    SELECT a.id, a.cj_order_id, a.carrier, a.tracking_number, a.cj_tracking_observed_at, a.execution_status
      FROM commerce_fulfilment_allocations a
      JOIN commerce_fulfilment_plans p ON p.tenant_id = a.tenant_id AND p.id = a.fulfilment_plan_id
      JOIN commerce_supplier_offers o ON o.tenant_id = a.tenant_id AND o.id = a.supplier_offer_id
      JOIN commerce_product_discovery_candidates c
        ON c.tenant_id = o.tenant_id AND c.id::text = o.metadata->>'discoveryCandidateId'
       AND c.supplier_id = o.supplier_id AND c.status = 'approved'
      JOIN commerce_supplier_feed_batches b ON b.tenant_id = c.tenant_id AND b.id = c.feed_batch_id
     WHERE a.tenant_id = $1 AND a.id = $2 AND p.order_id = $3 AND a.source_type = 'supplier'
       AND b.source_type = 'connector' AND starts_with(b.source_reference, 'cj-dropshipping listV2 ')
     FOR UPDATE OF a
  `, [tenantId, allocationId, orderId]);
  const current = rows[0];
  if (!current) throw failure("CJ supplier allocation not found for this order.", 404);
  if (current.execution_status === "cancelled" || (current.cj_order_id && current.cj_order_id !== cjOrderId)) {
    throw failure("The allocation is cancelled or linked to a different CJ order.", 409);
  }
  if (current.cj_tracking_observed_at &&
      (!observedAt || Date.parse(observedAt) <= Date.parse(current.cj_tracking_observed_at))) {
    return trackingResult(current);
  }
  if (current.cj_order_id && !observedAt) return trackingResult(current);
  if (!current.cj_tracking_observed_at && trackingNumber && current.tracking_number &&
      current.tracking_number !== trackingNumber) {
    throw failure("Existing tracking differs from CJ. Review the allocation before replacing its tracking.", 409);
  }

  const updated = await tx.query(`
    UPDATE commerce_fulfilment_allocations
       SET cj_order_id = $3,
           carrier = COALESCE($4, carrier),
           tracking_number = COALESCE($5, tracking_number),
           cj_tracking_observed_at = COALESCE($6, cj_tracking_observed_at),
           updated_at = now()
     WHERE tenant_id = $1 AND id = $2
     RETURNING id, cj_order_id, carrier, tracking_number, cj_tracking_observed_at
  `, [tenantId, allocationId, cjOrderId, carrier || null, trackingNumber, observedAt]);
  return trackingResult(updated.rows[0]);
}

module.exports = { cjTrackingMigration, recordCjTracking };
