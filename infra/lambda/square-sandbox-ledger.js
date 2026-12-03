async function recordSquareSandboxPayment(tx, tenantId, input) {
  const { orderNumber, squareOrderId, paymentId, amountMinor } = input ?? {};
  const validReference = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,192}$/.test(value);
  if (!validReference(orderNumber) || orderNumber.length > 64 ||
      !validReference(squareOrderId) || !validReference(paymentId) ||
      !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw Object.assign(new Error("Invalid Square verification details."), { statusCode: 400 });
  }

  const { rows: [order] } = await tx.query(`
    SELECT id, order_status, payment_status,
           total * 100 = $3::numeric AS amount_matches
    FROM commerce_orders
    WHERE tenant_id = $1 AND order_number = $2 AND source = 'preview'
      AND market_code = 'GB' AND currency_code = 'GBP'
    FOR UPDATE
  `, [tenantId, orderNumber, String(amountMinor)]);

  if (!order?.amount_matches) {
    throw Object.assign(new Error("Square payment does not match a UK Preview order."), { statusCode: 409 });
  }

  const { rows: [existing] } = await tx.query(`
    SELECT provider, provider_reference, status, provider_payload
    FROM commerce_payment_attempts
    WHERE tenant_id = $1 AND order_id = $2
    ORDER BY (provider = 'square') DESC, created_at DESC
    LIMIT 1
  `, [tenantId, order.id]);
  if (existing?.provider === "square" && existing.provider_reference === paymentId && existing.status === "captured" &&
      existing.provider_payload?.squareOrderId === squareOrderId && order.payment_status === "paid") {
    return { recorded: true };
  }

  if (existing || order.order_status !== "draft" || order.payment_status !== "unpaid") {
    throw Object.assign(new Error("This Preview order cannot accept another payment."), { statusCode: 409 });
  }

  const inserted = await tx.query(`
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

module.exports = { recordSquareSandboxPayment };
