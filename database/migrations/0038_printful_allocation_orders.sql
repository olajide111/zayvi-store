BEGIN;

-- One Printful order per supplier allocation. The stable key is derived from the Zayvi order and allocation
-- (32 characters, Printful's external_id limit) and is reserved BEFORE Printful is called, so a retry or a
-- second staff click can look the order up by key instead of creating another.
ALTER TABLE commerce_fulfilment_allocations
  ADD COLUMN printful_external_key text,
  ADD COLUMN printful_order_id bigint,
  ADD COLUMN printful_state text,
  ADD COLUMN printful_reserved_at timestamptz,
  ADD COLUMN printful_checked_at timestamptz,
  ADD COLUMN printful_last_error text,
  ADD CONSTRAINT commerce_fulfilment_allocations_printful_check CHECK (
    (printful_external_key IS NULL AND printful_order_id IS NULL AND printful_state IS NULL)
    OR (source_type = 'supplier' AND printful_external_key ~ '^zv[0-9a-f]{30}$')
  );

CREATE UNIQUE INDEX commerce_fulfilment_allocations_printful_key_idx
  ON commerce_fulfilment_allocations (tenant_id, printful_external_key)
  WHERE printful_external_key IS NOT NULL;

CREATE UNIQUE INDEX commerce_fulfilment_allocations_printful_order_idx
  ON commerce_fulfilment_allocations (tenant_id, printful_order_id)
  WHERE printful_order_id IS NOT NULL;

-- Split shipments: several tracking entries per allocation.
CREATE TABLE commerce_printful_shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  allocation_id uuid NOT NULL,
  printful_shipment_id bigint NOT NULL,
  carrier text,
  tracking_number text,
  tracking_url text,
  status text,
  shipped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, allocation_id, printful_shipment_id),
  FOREIGN KEY (tenant_id, allocation_id)
    REFERENCES commerce_fulfilment_allocations(tenant_id, id) ON DELETE RESTRICT
);

COMMIT;
