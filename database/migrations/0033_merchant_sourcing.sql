BEGIN;

CREATE ROLE zayvi_sourcing_staff NOLOGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zayvi_merchant_registrar') THEN
    GRANT zayvi_sourcing_staff TO zayvi_merchant_registrar;
  END IF;
END
$$;

CREATE TABLE public.merchant_sourcing_requests (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  store_name text NOT NULL,
  requested_by uuid NOT NULL,
  product text NOT NULL CHECK (char_length(product) BETWEEN 1 AND 120),
  details text NOT NULL CHECK (char_length(details) <= 1000),
  market text NOT NULL CHECK (market IN ('GB', 'NG')),
  budget_minor bigint NOT NULL CHECK (budget_minor BETWEEN 1 AND 9999999999),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'offered', 'declined', 'accepted', 'closed')),
  offer jsonb CHECK (jsonb_typeof(offer) = 'object'),
  review_note text CHECK (char_length(review_note) <= 1000),
  reviewed_by uuid,
  reviewed_at timestamptz,
  draft_id uuid,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'accepted') = (draft_id IS NOT NULL)),
  FOREIGN KEY (tenant_id, draft_id) REFERENCES public.tenant_catalogue_products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX merchant_sourcing_requests_store_idx
  ON public.merchant_sourcing_requests (tenant_id, store_id, created_at DESC);
CREATE INDEX merchant_sourcing_requests_queue_idx
  ON public.merchant_sourcing_requests (status, created_at DESC);

ALTER TABLE public.merchant_sourcing_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_sourcing_requests FORCE ROW LEVEL SECURITY;

CREATE POLICY merchant_sourcing_seller ON public.merchant_sourcing_requests TO zayvi_app
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY merchant_sourcing_staff ON public.merchant_sourcing_requests TO zayvi_sourcing_staff
  USING (true) WITH CHECK (true);

GRANT SELECT, INSERT (id, tenant_id, store_id, store_name, requested_by, product, details, market, budget_minor),
  UPDATE (status, draft_id, resolved_by, resolved_at)
  ON public.merchant_sourcing_requests TO zayvi_app;
GRANT SELECT, UPDATE (status, offer, review_note, reviewed_by, reviewed_at)
  ON public.merchant_sourcing_requests TO zayvi_sourcing_staff;
CREATE TABLE public.zayvi_staff_task_reviews (
  actor uuid NOT NULL,
  task_key text NOT NULL CHECK (char_length(task_key) <= 55),
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor, task_key)
);
ALTER TABLE public.zayvi_staff_task_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zayvi_staff_task_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_task_review_access ON public.zayvi_staff_task_reviews TO zayvi_sourcing_staff
  USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON public.zayvi_staff_task_reviews TO zayvi_sourcing_staff;
COMMIT;
