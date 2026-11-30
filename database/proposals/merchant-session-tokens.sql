BEGIN;

ALTER TABLE zayvi_owner_auth.owner_sessions
  ADD COLUMN merchant_access_ciphertext text
  CHECK (
    octet_length(merchant_access_ciphertext) <= 22000
    AND merchant_access_ciphertext ~ '^1[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]+$'
  );

GRANT UPDATE (merchant_access_ciphertext) ON zayvi_owner_auth.owner_sessions TO zayvi_owner_session_executor;

CREATE FUNCTION zayvi_registration.save_session_ciphertext(p_hash text, p_issuer text, p_ciphertext text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF p_ciphertext IS NULL THEN RETURN false; END IF;
  UPDATE zayvi_owner_auth.owner_sessions s
  SET merchant_access_ciphertext=p_ciphertext
  WHERE s.session_hash=p_hash AND s.issuer=p_issuer
    AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    AND s.merchant_access_ciphertext IS NULL
    AND EXISTS (SELECT 1 FROM zayvi_registration.resolve_session(p_hash,p_issuer));
  RETURN FOUND;
END $$;

CREATE FUNCTION zayvi_registration.read_session_ciphertext(p_hash text, p_issuer text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.merchant_access_ciphertext
  FROM zayvi_owner_auth.owner_sessions s
  WHERE s.session_hash=p_hash AND s.issuer=p_issuer
    AND EXISTS (SELECT 1 FROM zayvi_registration.resolve_session(p_hash,p_issuer))
$$;

GRANT zayvi_owner_session_executor TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA zayvi_registration TO zayvi_owner_session_executor;
ALTER FUNCTION zayvi_registration.save_session_ciphertext(text,text,text) OWNER TO zayvi_owner_session_executor;
ALTER FUNCTION zayvi_registration.read_session_ciphertext(text,text) OWNER TO zayvi_owner_session_executor;
CREATE OR REPLACE FUNCTION zayvi_registration.revoke_session(p_hash text, p_issuer text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  UPDATE zayvi_owner_auth.owner_sessions s SET revoked_at=clock_timestamp(), merchant_access_ciphertext=NULL
  FROM zayvi_registration.registrations r
  JOIN zayvi_identity.membership_directory d USING (issuer,subject,tenant_id)
  WHERE (s.issuer,s.subject,s.tenant_id,s.store_id,s.membership_id)=(r.issuer,r.subject,r.tenant_id,r.store_id,d.membership_id)
    AND s.session_hash=p_hash AND s.issuer=p_issuer AND s.role='owner' AND s.revoked_at IS NULL
$$;
REVOKE ALL ON FUNCTION zayvi_registration.save_session_ciphertext(text,text,text),zayvi_registration.read_session_ciphertext(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zayvi_registration.save_session_ciphertext(text,text,text),zayvi_registration.read_session_ciphertext(text,text) TO zayvi_app;
REVOKE CREATE ON SCHEMA zayvi_registration FROM zayvi_owner_session_executor;
REVOKE zayvi_owner_session_executor FROM CURRENT_USER;

COMMIT;
