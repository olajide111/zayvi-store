-- Resolve a verified Preview checkout reference without giving the app cross-tenant store access.
BEGIN;

CREATE ROLE zayvi_test_checkout_resolver NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA zayvi_test_checkout;
REVOKE ALL ON SCHEMA zayvi_test_checkout FROM PUBLIC;
GRANT USAGE ON SCHEMA zayvi_test_checkout TO zayvi_test_checkout_resolver, zayvi_app;
GRANT USAGE ON SCHEMA public TO zayvi_test_checkout_resolver;
GRANT SELECT (id, tenant_id, setup_profile) ON public.stores TO zayvi_test_checkout_resolver;

CREATE UNIQUE INDEX stores_merchant_test_checkout_reference
  ON public.stores ((setup_profile->'merchantTestCheckout'->>'reference'))
  WHERE setup_profile->'merchantTestCheckout'->>'reference' IS NOT NULL;

CREATE POLICY merchant_test_checkout_resolver_read ON public.stores
  FOR SELECT TO zayvi_test_checkout_resolver
  USING (
    setup_profile->'merchantTestCheckout'->>'reference' =
      NULLIF(current_setting('app.merchant_test_checkout_reference', true), '')
  );

CREATE FUNCTION zayvi_test_checkout.resolve_store(p_reference text)
RETURNS TABLE (tenant_id uuid, store_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  previous_reference text := current_setting('app.merchant_test_checkout_reference', true);
BEGIN
  IF p_reference IS NULL OR p_reference !~ '^zayvi-test-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    RETURN;
  END IF;

  PERFORM set_config('app.merchant_test_checkout_reference', p_reference, true);
  RETURN QUERY
    SELECT s.tenant_id, s.id
    FROM public.stores s
    WHERE s.setup_profile->'merchantTestCheckout'->>'reference' = p_reference;
  PERFORM set_config('app.merchant_test_checkout_reference', COALESCE(previous_reference, ''), true);
END;
$$;

GRANT zayvi_test_checkout_resolver TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA zayvi_test_checkout TO zayvi_test_checkout_resolver;
ALTER FUNCTION zayvi_test_checkout.resolve_store(text) OWNER TO zayvi_test_checkout_resolver;
REVOKE ALL ON FUNCTION zayvi_test_checkout.resolve_store(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zayvi_test_checkout.resolve_store(text) TO zayvi_app;
REVOKE CREATE ON SCHEMA zayvi_test_checkout FROM zayvi_test_checkout_resolver;
REVOKE zayvi_test_checkout_resolver FROM CURRENT_USER;
COMMIT;
