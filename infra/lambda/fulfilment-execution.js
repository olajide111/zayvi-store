/** Apply one fulfilment transition inside the caller's tenant transaction. */
async function applyFulfilmentExecution(tx, tenantId, orderId, allocationId, input) {
  const { action, carrier, trackingNumber, storeId = null, actor = "admin" } = input;
  const orderResult = await tx.query(
    `
      SELECT id, payment_status, source, fulfilment_status, order_status
      FROM commerce_orders
      WHERE tenant_id = $1 AND id = $2
        AND ($3::uuid IS NULL OR store_id = $3::uuid)
      FOR UPDATE
    `,
    [tenantId, orderId, storeId]
  );

  if (!orderResult.rows.length) {
    const error = new Error("Order not found.");
    error.statusCode = 404;
    throw error;
  }

  const order = orderResult.rows[0];

  if (order.payment_status !== "paid") {
    const error = new Error("Payment must be confirmed before fulfilment execution.");
    error.statusCode = 409;
    throw error;
  }

  if (order.source === "preview") {
    const error = new Error("Preview/test orders cannot execute real fulfilment.");
    error.statusCode = 409;
    throw error;
  }

  const allocationResult = await tx.query(
    `
      SELECT
        a.id,
        a.fulfilment_plan_id,
        a.source_type,
        a.inventory_level_id,
        a.quantity,
        a.reservation_status,
        a.execution_status,
        a.carrier,
        a.tracking_number,
        p.status AS plan_status
      FROM commerce_fulfilment_allocations a
      JOIN commerce_fulfilment_plans p
        ON p.tenant_id = a.tenant_id
       AND p.id = a.fulfilment_plan_id
      WHERE a.tenant_id = $1
        AND a.id = $2
        AND p.order_id = $3
        AND ($4::uuid IS NULL OR (
          a.source_type = 'own_stock'
          AND EXISTS (
            SELECT 1 FROM commerce_inventory_levels l
            JOIN commerce_inventory_locations loc ON loc.tenant_id = l.tenant_id AND loc.id = l.location_id
            JOIN commerce_order_items i ON i.tenant_id = a.tenant_id AND i.id = a.order_item_id
            WHERE l.tenant_id = a.tenant_id AND l.id = a.inventory_level_id
              AND loc.store_id = $4::uuid AND loc.location_type = 'own_stock'
              AND i.order_id = p.order_id AND i.tenant_catalogue_product_id = l.tenant_catalogue_product_id
          )
        ))
      FOR UPDATE
    `,
    [tenantId, allocationId, orderId, storeId]
  );

  if (!allocationResult.rows.length) {
    const error = new Error("Fulfilment allocation not found.");
    error.statusCode = 404;
    throw error;
  }

  const allocation = allocationResult.rows[0];

  if (storeId && (order.order_status === "cancelled" || order.fulfilment_status === "cancelled")) {
    const error = new Error("Cancelled orders cannot be fulfilled.");
    error.statusCode = 409;
    throw error;
  }

  if (storeId && ((action === "deliver" && allocation.execution_status === "delivered") ||
    (action === "dispatch" && ["dispatched", "delivered"].includes(allocation.execution_status) &&
      allocation.carrier === carrier && allocation.tracking_number === trackingNumber))) {
    return allocation;
  }

  if (storeId && order.order_status !== "confirmed") {
    const error = new Error("The order must be confirmed before fulfilment.");
    error.statusCode = 409;
    throw error;
  }

  if (allocation.plan_status !== "approved") {
    const error = new Error("The fulfilment plan must be approved before execution.");
    error.statusCode = 409;
    throw error;
  }

  if (action === "dispatch") {
    if (allocation.execution_status !== "pending") {
      const error = new Error("Only pending allocations can be marked dispatched.");
      error.statusCode = 409;
      throw error;
    }

    if (
      allocation.source_type === "own_stock" &&
      allocation.reservation_status !== "reserved"
    ) {
      const error = new Error("Owned stock must be reserved before dispatch.");
      error.statusCode = 409;
      throw error;
    }

    if (allocation.source_type === "own_stock") {
      const levelResult = await tx.query(
        `
          SELECT id, on_hand, reserved
          FROM commerce_inventory_levels
          WHERE tenant_id = $1 AND id = $2
          FOR UPDATE
        `,
        [tenantId, allocation.inventory_level_id]
      );

      if (!levelResult.rows.length) {
        const error = new Error("Reserved inventory level not found.");
        error.statusCode = 409;
        throw error;
      }

      const level = levelResult.rows[0];
      const quantity = Number(allocation.quantity);

      if (
        Number(level.on_hand) < quantity ||
        Number(level.reserved) < quantity
      ) {
        const error = new Error("Reserved owned stock is no longer consistent.");
        error.statusCode = 409;
        throw error;
      }

      await tx.query(
        `
          UPDATE commerce_inventory_levels
          SET
            on_hand = on_hand - $1,
            reserved = reserved - $1,
            updated_at = now()
          WHERE tenant_id = $2 AND id = $3
        `,
        [quantity, tenantId, level.id]
      );

      await tx.query(
        `
          INSERT INTO commerce_inventory_movements (
            tenant_id,
            inventory_level_id,
            movement_type,
            quantity_delta,
            reserved_delta,
            reference_type,
            reference_id,
            note,
            actor
          )
          VALUES ($1,$2,'sale',$3,$3,'fulfilment_allocation',$4,$5,$6)
        `,
        [
          tenantId,
          level.id,
          -quantity,
          allocation.id,
          "Consumed reserved stock on manual dispatch confirmation",
          actor
        ]
      );
    }

    const updated = await tx.query(
      `
        UPDATE commerce_fulfilment_allocations
        SET
          execution_status = 'dispatched',
          reservation_status = CASE
            WHEN source_type = 'own_stock' THEN 'consumed'
            ELSE reservation_status
          END,
          carrier = COALESCE($1, carrier),
          tracking_number = COALESCE($2, tracking_number),
          dispatched_at = now(),
          updated_at = now()
        WHERE tenant_id = $3 AND id = $4
        RETURNING id, execution_status, carrier, tracking_number, dispatched_at
      `,
      [carrier, trackingNumber, tenantId, allocation.id]
    );

    await tx.query(
      `
        UPDATE commerce_orders
        SET fulfilment_status = 'processing', updated_at = now()
        WHERE tenant_id = $1
          AND id = $2
          AND fulfilment_status = 'unfulfilled'
      `,
      [tenantId, orderId]
    );

    return updated.rows[0];
  }

  if (allocation.execution_status !== "dispatched") {
    const error = new Error("Only dispatched allocations can be marked delivered.");
    error.statusCode = 409;
    throw error;
  }

  const delivered = await tx.query(
    `
      UPDATE commerce_fulfilment_allocations
      SET
        execution_status = 'delivered',
        carrier = COALESCE($1, carrier),
        tracking_number = COALESCE($2, tracking_number),
        delivered_at = now(),
        updated_at = now()
      WHERE tenant_id = $3 AND id = $4
      RETURNING id, execution_status, carrier, tracking_number, delivered_at
    `,
    [carrier, trackingNumber, tenantId, allocation.id]
  );

  const remaining = await tx.query(
    `
      SELECT COUNT(*)::int AS remaining
      FROM commerce_fulfilment_allocations
      WHERE tenant_id = $1
        AND fulfilment_plan_id = $2
        AND execution_status <> 'delivered'
    `,
    [tenantId, allocation.fulfilment_plan_id]
  );

  if (Number(remaining.rows[0]?.remaining || 0) === 0) {
    await tx.query(
      `
        UPDATE commerce_fulfilment_plans
        SET status = 'completed', updated_at = now()
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, allocation.fulfilment_plan_id]
    );

    await tx.query(
      `
        UPDATE commerce_orders
        SET
          fulfilment_status = 'fulfilled',
          order_status = 'completed',
          updated_at = now()
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, orderId]
    );
  }

  return delivered.rows[0];
}

module.exports = { applyFulfilmentExecution };
