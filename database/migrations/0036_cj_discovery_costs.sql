BEGIN;

ALTER TABLE commerce_product_discovery_candidates
  ADD COLUMN cj_original_usd_unit_cost numeric CHECK (cj_original_usd_unit_cost >= 0),
  ADD COLUMN cj_import_usd_rate numeric CHECK (cj_import_usd_rate > 0),
  ADD COLUMN cj_latest_usd_unit_cost numeric CHECK (cj_latest_usd_unit_cost >= 0),
  ADD COLUMN cj_last_cost_refreshed_at timestamptz;

COMMIT;
