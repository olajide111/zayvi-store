BEGIN;

-- "Tell me when it opens" sign-ups from the Preview storefront. Email, market and
-- time only. Rows are private to the tenant through row level security.
CREATE TABLE commerce_storefront_interest (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  market_code char(2) NOT NULL REFERENCES commerce_markets(code),
  email text NOT NULL CHECK (email = lower(email) AND length(email) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, store_id, market_code, email),
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores(tenant_id, id)
);

ALTER TABLE commerce_storefront_interest ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce_storefront_interest FORCE ROW LEVEL SECURITY;

CREATE POLICY commerce_storefront_interest_isolation ON commerce_storefront_interest
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- No UPDATE or DELETE: sign-ups are append only. Removal on request is a manual task.
GRANT SELECT, INSERT ON commerce_storefront_interest TO zayvi_app;

COMMIT;
