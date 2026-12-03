async function recordSquareSandboxPayment(tx, tenantId, input) {
  const { orderNumber, squareOrderId, paymentId, amountMinor } = input ?? {};
  const validReference = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,192}$/.test(value);
  if (!validReference(orderNumber) || orderNumber.length > 64 ||
      !validReference(squareOrderId) || !validReference(paymentId) ||
      !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw Object.assign(new Error("Invalid Square verification details."), { statusCode: 400 });
  }

  const order = await lockOrder(tx, tenantId, orderNumber, amountMinor);

  if (!order?.amount_matches) {
    throw Object.assign(new Error("Square payment does not match a UK Preview order."), { statusCode: 409 });
  }

  const { rows: [existing] } = await tx.query(`
    SELECT id, provider, provider_reference, status, provider_payload
    FROM commerce_payment_attempts
    WHERE tenant_id = $1 AND order_id = $2
    ORDER BY (provider = 'square') DESC, created_at DESC
    LIMIT 1
  `, [tenantId, order.id]);
  if (existing?.provider === "square" && existing.provider_reference === paymentId && existing.status === "captured" &&
      existing.provider_payload?.squareOrderId === squareOrderId && order.payment_status === "paid") {
    return { recorded: true };
  }

  const matchingPending = existing?.provider === "square" && existing.status === "pending" &&
    existing.provider_payload?.squareOrderId === squareOrderId && existing.provider_payload?.mode === "sandbox";
  if ((existing && !matchingPending) || order.order_status !== "draft" || order.payment_status !== "unpaid") {
    throw Object.assign(new Error("This Preview order cannot accept another payment."), { statusCode: 409 });
  }

  const inserted = matchingPending ? await tx.query(`
    UPDATE commerce_payment_attempts
    SET provider_reference = $3, status = 'captured', updated_at = now()
    WHERE tenant_id = $1 AND id = $2 RETURNING id
  `, [tenantId, existing.id, paymentId]) : await tx.query(`
    INSERT INTO commerce_payment_attempts (
      tenant_id, order_id, provider, idempotency_key, provider_reference, status,
      amount, currency_code, provider_payload
    )
    VALUES ($1, $2, 'square', $3, $4, 'captured', $5::numeric / 100, 'GBP', $6::jsonb)
    ON CONFLICT DO NOTHING RETURNING id
  `, [tenantId, order.id, "square-sandbox:" + order.id, paymentId, String(amountMinor),
    JSON.stringify({ squareOrderId, mode: "sandbox" })]);
  if (!inserted.rowCount) {
    throw Object.assign(new Error("Square payment is already linked elsewhere."), { statusCode: 409 });
  }

  await tx.query(`
    UPDATE commerce_orders SET payment_status = 'paid', order_status = 'confirmed', updated_at = now()
    WHERE tenant_id = $1 AND id = $2
  `, [tenantId, order.id]);
  return { recorded: true };
}

async function lockOrder(tx, tenantId, orderNumber, amountMinor) {
  const { rows: [order] } = await tx.query(`
    SELECT id, order_status, payment_status,
           total * 100 = $3::numeric AS amount_matches
    FROM commerce_orders
    WHERE tenant_id = $1 AND order_number = $2 AND source = 'preview'
      AND market_code = 'GB' AND currency_code = 'GBP'
    FOR UPDATE
  `, [tenantId, orderNumber, String(amountMinor)]);

  return order;
}

async function registerSquareSandboxCheckout(tx, tenantId, input) {
  const { orderNumber, squareOrderId, amountMinor } = input ?? {};
  if (typeof orderNumber !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(orderNumber) ||
      typeof squareOrderId !== "string" || !/^[A-Za-z0-9_-]{1,192}$/.test(squareOrderId) ||
      !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw Object.assign(new Error("Invalid Square checkout details."), { statusCode: 400 });
  }
  const order = await lockOrder(tx, tenantId, orderNumber, amountMinor);
  if (!order?.amount_matches || order.order_status !== "draft" || order.payment_status !== "unpaid") {
    throw Object.assign(new Error("Square checkout does not match an unpaid UK Preview order."), { statusCode: 409 });
  }
  const { rows: [attempt] } = await tx.query(`
    SELECT provider, status, provider_payload
    FROM commerce_payment_attempts
    WHERE tenant_id = $1 AND order_id = $2
    ORDER BY created_at DESC LIMIT 1
  `, [tenantId, order.id]);
  if (attempt) {
    if (attempt.provider === "square" && attempt.status === "pending" &&
        attempt.provider_payload?.squareOrderId === squareOrderId && attempt.provider_payload?.mode === "sandbox") {
      return { registered: true };
    }
    throw Object.assign(new Error("An existing payment attempt is linked to this order."), { statusCode: 409 });
  }
  await tx.query(`
    INSERT INTO commerce_payment_attempts (
      tenant_id, order_id, provider, idempotency_key, status, amount, currency_code, provider_payload
    )
    VALUES ($1, $2, 'square', $3, 'pending', $4::numeric / 100, 'GBP', $5::jsonb)
  `, [tenantId, order.id, "square-sandbox:" + order.id, String(amountMinor),
    JSON.stringify({ squareOrderId, mode: "sandbox" })]);
  return { registered: true };
}

async function reconcileSquareSandboxPayment(tx, tenantId, input) {
  const { squareOrderId } = input ?? {};
  if (typeof squareOrderId !== "string" || !/^[A-Za-z0-9_-]{1,192}$/.test(squareOrderId)) {
    throw Object.assign(new Error("Invalid Square order reference."), { statusCode: 400 });
  }
  const { rows } = await tx.query(`
    SELECT o.order_number
    FROM commerce_payment_attempts a
    JOIN commerce_orders o ON o.tenant_id = a.tenant_id AND o.id = a.order_id
    WHERE a.tenant_id = $1 AND a.provider = 'square'
      AND a.provider_payload ->> 'squareOrderId' = $2 AND a.provider_payload ->> 'mode' = 'sandbox'
      AND o.source = 'preview' AND o.market_code = 'GB' AND o.currency_code = 'GBP'
    LIMIT 2
  `, [tenantId, squareOrderId]);
  if (!rows.length) return { recorded: false };
  if (rows.length !== 1) {
    throw Object.assign(new Error("Square order matches multiple Preview orders."), { statusCode: 409 });
  }
  return recordSquareSandboxPayment(tx, tenantId, { ...input, orderNumber: rows[0].order_number });
}

module.exports = { recordSquareSandboxPayment, registerSquareSandboxCheckout, reconcileSquareSandboxPayment };
