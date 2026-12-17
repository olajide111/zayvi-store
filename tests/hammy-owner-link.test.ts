import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { checkHammyLinkRequest, linkHammyOwner } from "../infra/db-bootstrap/hammy-owner-link";

const tenantId = "20000000-0000-4000-8000-000000000001";
const storeId = "20000000-0000-4000-8000-000000000002";
const otherStoreId = "20000000-0000-4000-8000-000000000003";
const subject = "20000000-0000-4000-8000-000000000004";
const olaSubject = "20000000-0000-4000-8000-000000000005";
const issuer = "https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_74NzlOPt6";
const request = { action: "hammy-owner-link", storeId, subject, email: "hammy@example.test", apply: false };
const context = {
  invokedFunctionArn: "arn:aws:lambda:eu-west-2:001961766018:function:zayvi-preview-db-bootstrap",
  awsRequestId: "operator-request",
};
const env = { AWS_REGION: "eu-west-2", APP_DB_USER: "zayvi_app" };

test("only the intended Preview bootstrap can accept an explicit Hammy link request", () => {
  checkHammyLinkRequest(request, context, env);
  checkHammyLinkRequest({ ...request, storeId: null }, context, env);
  assert.throws(() => checkHammyLinkRequest({ ...request, storeId: null, apply: true }, context, env), /verified merchant identity/);
  assert.throws(() => checkHammyLinkRequest(request, { ...context, invokedFunctionArn: context.invokedFunctionArn.replace("preview", "production") }, env), /London Preview/);
  assert.throws(() => checkHammyLinkRequest({ ...request, apply: undefined }, context, env), /verified merchant identity/);
  assert.throws(() => checkHammyLinkRequest({ ...request, subject: "hammy@example.test" }, context, env), /verified merchant identity/);
});

test("a verified Hammy identity attaches to the existing store with MFA and leaves Ola bound to its own store", async () => {
  const db = new PGlite();
  const applySQL = (file: string) => db.exec(readFileSync(file, "utf8").replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", ""));
  const link = (changes = {}) => linkHammyOwner(db, { ...request, ...changes }, context.awsRequestId);
  try {
    await applySQL("database/migrations/0001_multi_tenant_foundation.sql");
    await db.exec("CREATE ROLE zayvi_app NOLOGIN NOBYPASSRLS");
    await db.exec("ALTER TABLE public.stores ADD COLUMN storefront_market_codes text[]");
    for (const file of ["identity-membership-directory.sql", "merchant-registration.sql", "owner-login-attempts.sql", "owner-sessions.sql", "merchant-sessions.sql", "merchant-returning-login.sql"]) {
      await applySQL("database/proposals/" + file);
    }
    await db.query("INSERT INTO public.tenants (id,name,slug,status) VALUES ($1,'Zayvi','zayvi','active')", [tenantId]);
    await db.query(`INSERT INTO public.stores (id,tenant_id,name,slug,status,default_market_code,storefront_market_codes)
      VALUES ($1,$2,'Hammy','hammy','active','GB',ARRAY['GB']),($3,$2,'Zayvi','main','active','GB',ARRAY['GB'])`, [storeId, tenantId, otherStoreId]);
    const ola = (await db.query("SELECT * FROM zayvi_registration.create_draft_store($1,$2,'ola@example.test','Ola')", [issuer, olaSubject])).rows[0];

    await assert.rejects(link({ storeId: otherStoreId, apply: true }), /active UK-only Hammy/);
    await assert.rejects(link({ subject: olaSubject, email: "ola@example.test", apply: true }), /different merchant binding/);
    assert.deepEqual(await link({ storeId: null }), { status: "ready_to_link", storeId });
    assert.deepEqual((await db.query("SELECT * FROM zayvi_registration.find_store($1,$2)", [issuer, subject])).rows, []);
    assert.deepEqual(await link({ apply: true }), { status: "linked", storeId });
    assert.deepEqual(await link({ apply: true }), { status: "already_linked", storeId });
    assert.deepEqual((await db.query("SELECT * FROM zayvi_registration.find_store($1,$2)", [issuer, subject])).rows,
      [{ tenant_id: tenantId, store_id: storeId }]);
    assert.deepEqual((await db.query("SELECT * FROM zayvi_registration.find_store($1,$2)", [issuer, olaSubject])).rows, [ola]);
    assert.deepEqual((await db.query("SELECT role,status,mfa_required FROM public.tenant_memberships WHERE identity_subject = $1", [subject])).rows,
      [{ role: "owner", status: "active", mfa_required: true }]);
    assert.deepEqual((await db.query("SELECT action,entity_id,request_id FROM public.tenant_audit_events")).rows,
      [{ action: "merchant.owner.linked", entity_id: storeId, request_id: context.awsRequestId }]);
    assert.equal((await db.query<{ count: number }>("SELECT count(*)::int AS count FROM public.stores")).rows[0].count, 3);
  } finally {
    await db.close();
  }
});
