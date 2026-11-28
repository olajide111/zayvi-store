-- Returning sign-in can resolve an existing registration without provisioning a store.
BEGIN;

CREATE FUNCTION zayvi_registration.find_store(p_issuer text, p_subject text)
RETURNS TABLE (tenant_id uuid, store_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT tenant_id, store_id
  FROM zayvi_registration.registrations
  WHERE issuer = p_issuer AND subject = p_subject
$$;

GRANT zayvi_owner_session_executor TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA zayvi_registration TO zayvi_owner_session_executor;
ALTER FUNCTION zayvi_registration.find_store(text,text) OWNER TO zayvi_owner_session_executor;
REVOKE ALL ON FUNCTION zayvi_registration.find_store(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zayvi_registration.find_store(text,text) TO zayvi_app;
REVOKE CREATE ON SCHEMA zayvi_registration FROM zayvi_owner_session_executor;
REVOKE zayvi_owner_session_executor FROM CURRENT_USER;
COMMIT;
