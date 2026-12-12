-- Hammy store provisioning with the least privilege possible.
-- The application role (zayvi_app) cannot write to stores and must not be given that right. Instead it may call one
-- function that can create only the "hammy" store, GB only, in the caller's own tenant, and nothing else.
-- Catalogue rows for Hammy are written by zayvi_app itself under the grants it already has (0004).
BEGIN;

CREATE ROLE zayvi_hammy_provisioner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA zayvi_hammy_setup;
REVOKE ALL ON SCHEMA zayvi_hammy_setup FROM PUBLIC;
GRANT USAGE ON SCHEMA zayvi_hammy_setup TO zayvi_hammy_provisioner, zayvi_app;
GRANT USAGE ON SCHEMA public TO zayvi_hammy_provisioner;

-- Column-level rights: it can look up id/tenant/slug and insert only the columns the function sets.
GRANT SELECT (id, tenant_id, slug) ON public.stores TO zayvi_hammy_provisioner;
GRANT INSERT (tenant_id, name, slug, status, brand_name, default_market_code, storefront_market_codes, storefront_market_switcher)
  ON public.stores TO zayvi_hammy_provisioner;

-- Restrictive policies are ANDed with the existing tenant policy, so this role can never see or create any other store.
CREATE POLICY hammy_provisioner_read ON public.stores AS RESTRICTIVE FOR SELECT TO zayvi_hammy_provisioner
  USING (slug = 'hammy' AND tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY hammy_provisioner_insert ON public.stores AS RESTRICTIVE FOR INSERT TO zayvi_hammy_provisioner
  WITH CHECK (
    slug = 'hammy'
    AND tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    AND name = 'My Store - Hammy' AND status = 'active' AND brand_name = 'Hammy Store'
    AND default_market_code = 'GB' AND storefront_market_codes = ARRAY['GB']::text[] AND storefront_market_switcher = false
  );

CREATE FUNCTION zayvi_hammy_setup.ensure_store(p_tenant uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_tenant IS NULL OR p_tenant IS DISTINCT FROM NULLIF(current_setting('app.tenant_id', true), '')::uuid THEN
    RAISE EXCEPTION 'Hammy setup is limited to the current tenant.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.stores (tenant_id, name, slug, status, brand_name, default_market_code, storefront_market_codes, storefront_market_switcher)
  VALUES (p_tenant, 'My Store - Hammy', 'hammy', 'active', 'Hammy Store', 'GB', ARRAY['GB']::text[], false)
  ON CONFLICT (tenant_id, slug) DO NOTHING;

  SELECT s.id INTO v_id FROM public.stores s WHERE s.tenant_id = p_tenant AND s.slug = 'hammy';
  RETURN v_id;
END;
$$;

GRANT zayvi_hammy_provisioner TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA zayvi_hammy_setup TO zayvi_hammy_provisioner;
ALTER FUNCTION zayvi_hammy_setup.ensure_store(uuid) OWNER TO zayvi_hammy_provisioner;
REVOKE ALL ON FUNCTION zayvi_hammy_setup.ensure_store(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zayvi_hammy_setup.ensure_store(uuid) TO zayvi_app;
REVOKE CREATE ON SCHEMA zayvi_hammy_setup FROM zayvi_hammy_provisioner;
REVOKE zayvi_hammy_provisioner FROM CURRENT_USER;

COMMIT;
