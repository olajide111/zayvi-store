BEGIN;

ALTER TABLE commerce_fulfilment_allocations
  ADD COLUMN cj_order_id text,
  ADD COLUMN cj_tracking_observed_at timestamptz,
  ADD CONSTRAINT commerce_fulfilment_allocations_cj_order_check
    CHECK (cj_order_id IS NULL OR (source_type = 'supplier' AND cj_order_id ~ '^[A-Za-z0-9_-]{1,64}$'));

CREATE INDEX commerce_fulfilment_allocations_cj_order_idx
  ON commerce_fulfilment_allocations (tenant_id, cj_order_id)
  WHERE cj_order_id IS NOT NULL;

COMMIT;
