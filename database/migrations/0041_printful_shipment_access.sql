BEGIN;

ALTER TABLE public.commerce_printful_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_printful_shipments FORCE ROW LEVEL SECURITY;

CREATE POLICY printful_shipments_tenant_isolation
  ON public.commerce_printful_shipments TO zayvi_app
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE ON public.commerce_printful_shipments TO zayvi_app;

COMMIT;
