"use strict";

const issuer = "https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_74NzlOPt6";
const previewBootstrap = "arn:aws:lambda:eu-west-2:001961766018:function:zayvi-preview-db-bootstrap";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function checkHammyLinkRequest(event, context, env) {
  if (!(context?.invokedFunctionArn === previewBootstrap ||
      context?.invokedFunctionArn?.startsWith(previewBootstrap + ":")) ||
      env.AWS_REGION !== "eu-west-2" || env.APP_DB_USER !== "zayvi_app") {
    throw new Error("Hammy owner assignment is available only through the London Preview database operator.");
  }
  const { storeId, subject, email, apply } = event;
  if (Object.keys(event).length !== 5 || typeof subject !== "string" || !uuid.test(subject) ||
      ((apply || storeId !== null) && (typeof storeId !== "string" || !uuid.test(storeId))) ||
      typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) ||
      typeof apply !== "boolean" || !context.awsRequestId) {
    throw new Error("Expected a verified merchant identity and the existing Hammy store ID.");
  }
}

// This is a private database-operator action. The operator verifies the subject,
// and email in the pinned merchant pool. The login flow enforces MFA before issuing a session.
async function linkHammyOwner(client, { storeId: expectedStoreId, subject, email, apply }, auditRequestId) {
  await client.query("BEGIN");
  try {
    const tenant = await client.query("SELECT id FROM public.tenants WHERE slug = 'zayvi' AND status = 'active'");
    if (tenant.rows.length !== 1) throw new Error("The active Zayvi Preview tenant could not be verified.");
    const tenantId = tenant.rows[0].id;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const store = await client.query(`
      SELECT s.id FROM public.stores s
      JOIN public.tenants t ON t.id = s.tenant_id AND t.status = 'active'
      WHERE ($1::uuid IS NULL OR s.id = $1) AND s.tenant_id = $2 AND s.slug = 'hammy' AND s.status = 'active'
        AND s.default_market_code = 'GB' AND s.storefront_market_codes = ARRAY['GB']::text[]
      FOR UPDATE OF s
    `, [expectedStoreId, tenantId]);
    if (store.rows.length !== 1) throw new Error("The referenced store is not the active UK-only Hammy Preview store.");

    const storeId = store.rows[0].id;
    const registrations = await client.query(`
      SELECT r.issuer, r.subject, r.tenant_id, r.store_id, m.id AS membership_id,
        m.role, m.status, m.mfa_required, lower(m.email) = lower($5) AS email_matches
      FROM zayvi_registration.registrations r
      LEFT JOIN zayvi_identity.membership_directory d
        ON (d.issuer, d.subject, d.tenant_id) = (r.issuer, r.subject, r.tenant_id)
      LEFT JOIN public.tenant_memberships m
        ON (m.tenant_id, m.id, m.identity_subject) = (d.tenant_id, d.membership_id, d.subject)
      WHERE (r.issuer = $1 AND r.subject = $2) OR (r.tenant_id = $3 AND r.store_id = $4)
    `, [issuer, subject, tenantId, storeId, email]);
    if (registrations.rows.length > 0) {
      const row = registrations.rows[0];
      if (registrations.rows.length !== 1 || row.issuer !== issuer || row.subject !== subject ||
          row.store_id !== storeId || row.tenant_id !== tenantId || !row.membership_id ||
          row.role !== "owner" || row.status !== "active" || !row.mfa_required || !row.email_matches) {
        throw new Error("The Hammy store or this identity already has a different merchant binding.");
      }
      await client.query("COMMIT");
      return { status: "already_linked", storeId };
    }

    const membership = await client.query(`
      SELECT 1 FROM zayvi_identity.membership_directory WHERE issuer = $1 AND subject = $2
      UNION ALL
      SELECT 1 FROM public.tenant_memberships WHERE tenant_id = $3 AND identity_subject = $2
    `, [issuer, subject, tenantId]);
    if (membership.rows.length > 0) throw new Error("The identity already has a membership outside this Hammy owner binding.");
    if (!apply) {
      await client.query("ROLLBACK");
      return { status: "ready_to_link", storeId };
    }

    await client.query(`
      INSERT INTO zayvi_registration.registrations (issuer, subject, tenant_id, store_id) VALUES ($1, $2, $3, $4)
    `, [issuer, subject, tenantId, storeId]);
    const { rows } = await client.query(`
      INSERT INTO public.tenant_memberships (tenant_id, identity_subject, email, role, status, mfa_required)
      VALUES ($1, $2, $3, 'owner', 'active', true) RETURNING id
    `, [tenantId, subject, email]);
    const membershipId = rows[0].id;
    await client.query(`
      INSERT INTO zayvi_identity.membership_directory (issuer, subject, tenant_id, membership_id) VALUES ($1, $2, $3, $4)
    `, [issuer, subject, tenantId, membershipId]);
    await client.query(`
      INSERT INTO public.tenant_audit_events (tenant_id, action, entity_type, entity_id, reason, after_state, request_id)
      VALUES ($1, 'merchant.owner.linked', 'store', $2, 'Preview Hammy merchant adoption',
              jsonb_build_object('membershipId', $3::uuid), $4)
    `, [tenantId, storeId, membershipId, auditRequestId]);
    await client.query("COMMIT");
    return { status: "linked", storeId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

module.exports = { linkHammyOwner, checkHammyLinkRequest };
