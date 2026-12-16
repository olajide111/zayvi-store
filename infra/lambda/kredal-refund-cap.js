const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const reserved = "kredal_refund.reserved";
const confirmed = "kredal_refund.confirmed";

function conflict(message) {
  return Object.assign(new Error(message), { statusCode: 409 });
}

function minorUnits(amount) {
  const scaled = Number(amount) * 100;
  const minor = Math.round(scaled);
  if (!Number.isSafeInteger(minor) || minor <= 0 || Math.abs(scaled - minor) > 0.000001) {
    throw conflict("The saved refund or payment amount is invalid.");
  }
  return minor;
}

function refundSnapshot(payment, attempt, totalMinor) {
  if (!payment || ![payment.id, payment.reference].includes(attempt.provider_reference) ||
      payment.currency !== "NGN" || payment.amount_minor !== totalMinor ||
      !["succeeded", "partially_refunded", "refunded"].includes(payment.payment_state) ||
      (payment.hold_state != null && !["", "released"].includes(payment.hold_state))) {
    throw conflict("Kredal did not verify the captured payment for this order.");
  }

  const entries = payment.refunds ?? [];
  const refunds = new Map();
  const ids = new Set();
  let unsettled = false;
  let refundedMinor = 0;
  if (!Array.isArray(entries)) throw conflict("Kredal returned invalid refund history.");
  for (const entry of entries) {
    if (typeof entry?.id !== "string" || !entry.id || ids.has(entry.id) ||
        (entry.currency != null && entry.currency !== "NGN") ||
        !Number.isSafeInteger(entry.amount_minor) || entry.amount_minor <= 0 || entry.amount_minor > totalMinor) {
      throw conflict("Kredal returned invalid refund history.");
    }
    ids.add(entry.id);
    if (["succeeded", "completed"].includes(entry.status)) {
      refundedMinor += entry.amount_minor;
      refunds.set(entry.id, entry.amount_minor);
    } else if (!["failed", "cancelled", "rejected"].includes(entry.status)) {
      unsettled = true;
    }
  }
  if (refundedMinor > totalMinor || (payment.refunded_minor != null && payment.refunded_minor !== refundedMinor) ||
      (payment.payment_state === "refunded" && refundedMinor !== totalMinor) ||
      (payment.payment_state === "partially_refunded" && (refundedMinor <= 0 || refundedMinor >= totalMinor))) {
    throw conflict("Kredal has not verified the cumulative refund amount.");
  }
  return { refunds, refundedMinor, unsettled, ids };
}

async function reserveOrVerifyKredalRefund(tx, tenantId, input, recordAudit) {
  const { orderId, attemptId, returnId = null, payment } = input ?? {};
  if (![orderId, attemptId].every(value => typeof value === "string" && uuid.test(value)) ||
      (returnId !== null && (typeof returnId !== "string" || !uuid.test(returnId)))) {
    throw Object.assign(new Error("Invalid refund identifiers."), { statusCode: 400 });
  }

  // Existing attempt creation, reconciliation and webhook processing use this order lock.
  const order = await tx.query(
    "SELECT id FROM commerce_orders WHERE tenant_id = $1 AND id = $2 AND source = 'preview' AND market_code = 'NG' FOR UPDATE",
    [tenantId, orderId]
  );
  if (!order.rowCount) throw conflict("The refundable Preview order was not found.");

  const result = await tx.query(
    `SELECT id, provider_reference, amount, currency_code, status
      FROM commerce_payment_attempts
      WHERE tenant_id = $1 AND order_id = $2 AND provider = 'kredal'
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    [tenantId, orderId]
  );
  const attempt = result.rows[0];
  if (!attempt?.provider_reference || attempt.id !== attemptId || attempt.currency_code !== "NGN" ||
      !["captured", "partially_refunded", "refunded"].includes(attempt.status)) {
    throw conflict("The captured Kredal payment attempt changed or is unavailable.");
  }

  const totalMinor = minorUnits(attempt.amount);
  const snapshot = refundSnapshot(payment, attempt, totalMinor);
  const history = await tx.query(
    `SELECT action, metadata FROM commerce_operations_audit_events
      WHERE tenant_id = $1 AND entity_type = 'payment_attempt' AND entity_id = $2
        AND action = ANY($3::text[])`,
    [tenantId, attempt.id, [reserved, confirmed]]
  );
  const confirmations = history.rows.filter(row => row.action === confirmed).map(row => row.metadata);
  const confirmedKeys = new Set(confirmations.map(row => row.key));
  const pending = history.rows.filter(row => row.action === reserved && !confirmedKeys.has(row.metadata.key));
  const key = returnId ?? "remaining";
  const audit = (action, summary, metadata) => recordAudit(tx, tenantId, {
    actorType: "admin", actorReference: "admin", action, entityType: "payment_attempt",
    entityId: attempt.id, marketCode: "NG", summary, metadata: { key, orderId, ...metadata }
  });

  if (confirmations.some(row => !snapshot.refunds.has(row.providerRefundReference) ||
      snapshot.refundedMinor < row.refundedMinor)) {
    throw conflict("Kredal refund history is awaiting reconciliation.");
  }
  const providerKey = (baselineMinor) => returnId
    ? `kredal-refund-${returnId}`
    : baselineMinor === 0
      ? `kredal-refund-${orderId.replaceAll("-", "")}-${totalMinor}`
      : `kredal-refund-remaining-${attempt.id}`;

  if (confirmedKeys.has(key)) return { state: "confirmed" };
  if (pending.length > 1) throw conflict("Multiple unresolved refund reservations require reconciliation.");
  if (pending.length === 1) {
    const entry = pending[0].metadata;
    if (entry.key !== key) throw conflict("A refund on this payment is awaiting provider confirmation.");
    const newRefunds = [...snapshot.refunds].filter(([id]) => !entry.baselineRefs.includes(id));
    if (snapshot.unsettled || newRefunds.length !== 1 || newRefunds[0][1] !== entry.amountMinor ||
        snapshot.refundedMinor !== entry.baselineMinor + entry.amountMinor) {
      // Only retry the same request when settlement has not moved since it was reserved.
      // A failed provider entry does not count as a completed or in-flight refund.
      const retryAllowed = !snapshot.unsettled && newRefunds.length === 0 &&
        snapshot.refundedMinor === entry.baselineMinor &&
        entry.baselineRefs.every(id => snapshot.ids.has(id));
      return {
        state: "pending",
        amountMinor: entry.amountMinor,
        idempotencyKey: entry.idempotencyKey ?? providerKey(entry.baselineMinor),
        retryAllowed
      };
    }
    await audit(confirmed, "Verified the reserved Kredal refund.", {
      providerRefundReference: newRefunds[0][0], refundedMinor: snapshot.refundedMinor, amountMinor: entry.amountMinor
    });
    return { state: "confirmed" };
  }

  if (snapshot.unsettled) {
    throw conflict("Kredal refund history is awaiting reconciliation.");
  }
  const remaining = totalMinor - snapshot.refundedMinor;
  let amountMinor = remaining;
  if (returnId) {
    const saved = await tx.query(
      `SELECT requested_refund_amount
        FROM commerce_returns r
        WHERE r.tenant_id = $1 AND r.order_id = $2 AND r.id = $3 AND r.currency_code = 'NGN'
          AND r.status IN ('approved','received') AND r.refund_status = 'pending_provider'
          AND NOT EXISTS (
            SELECT 1 FROM commerce_operations_audit_events a
            WHERE a.tenant_id = r.tenant_id AND a.entity_type = 'return' AND a.entity_id = r.id
              AND a.action = 'return.refund_reconciled' AND a.metadata ? 'providerRefundReference'
          )`,
      [tenantId, orderId, returnId]
    );
    if (!saved.rowCount) throw conflict("The saved return is no longer eligible for a refund.");
    amountMinor = minorUnits(saved.rows[0].requested_refund_amount);
  }
  if (amountMinor <= 0 || amountMinor > remaining) {
    throw conflict("The requested refund exceeds the remaining captured payment amount.");
  }

  const idempotencyKey = providerKey(snapshot.refundedMinor);
  await audit(reserved, "Reserved funds for a Kredal refund.", {
    amountMinor, idempotencyKey, baselineMinor: snapshot.refundedMinor, baselineRefs: [...snapshot.ids]
  });
  return { state: "reserved", amountMinor, idempotencyKey };
}

module.exports = { reserveOrVerifyKredalRefund };
