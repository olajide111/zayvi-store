BEGIN;

CREATE TABLE public.marketplace_listing_reviews (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  draft_id uuid NOT NULL,
  market text NOT NULL CHECK (market IN ('GB', 'NG')),
  state text NOT NULL CHECK (state IN ('submitted', 'approved', 'rejected', 'published', 'withdrawn')),
  revision uuid NOT NULL,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  note text CHECK (char_length(note) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, draft_id),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id),
  FOREIGN KEY (tenant_id, draft_id) REFERENCES public.tenant_catalogue_products(tenant_id, id)
);

CREATE TABLE public.marketplace_listing_review_events (
  tenant_id uuid NOT NULL,
  draft_id uuid NOT NULL,
  revision uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('submitted', 'approved', 'rejected', 'published', 'withdrawn')),
  actor text NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, draft_id, revision),
  FOREIGN KEY (tenant_id, draft_id) REFERENCES public.marketplace_listing_reviews(tenant_id, draft_id)
);

CREATE INDEX marketplace_listing_reviews_state_market_idx
  ON public.marketplace_listing_reviews (state, market, updated_at DESC);

ALTER TABLE public.marketplace_listing_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_listing_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_listing_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_listing_review_events FORCE ROW LEVEL SECURITY;

CREATE POLICY marketplace_seller_reviews ON public.marketplace_listing_reviews TO zayvi_app
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY marketplace_seller_events ON public.marketplace_listing_review_events TO zayvi_app
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY marketplace_staff_reviews ON public.marketplace_listing_reviews TO zayvi_sourcing_staff
  USING (true) WITH CHECK (true);
CREATE POLICY marketplace_staff_events ON public.marketplace_listing_review_events TO zayvi_sourcing_staff
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON public.marketplace_listing_reviews TO zayvi_app;
GRANT SELECT, UPDATE ON public.marketplace_listing_reviews TO zayvi_sourcing_staff;
GRANT INSERT ON public.marketplace_listing_review_events TO zayvi_app, zayvi_sourcing_staff;

COMMIT;
