import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMerchantMigrations, merchantFiles } from "../infra/db-bootstrap/merchant-migrations";
import { createMerchantSessionTokenStore } from "../lib/merchant-session-token-store";
import { createMerchantPrivateService } from "../lib/merchant-private-service";
import { createRemoteMerchantSessionLifecycle } from "../lib/merchant-session-lifecycle-rpc";
import { createRemoteMerchantStoreSummary, OwnerOperationUnavailable } from "../lib/owner-store-summary-rpc";
import { createRemoteMerchantLoginCompletion, type MerchantLoginRequest } from "../lib/merchant-registration-rpc";
import type { StoreDatabaseClient } from "../lib/store-database";

test("merchant bootstrap applies one atomic, repeatable batch with a restricted database administrator", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE zayvi_bootstrap_test LOGIN CREATEROLE NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE rds_iam NOLOGIN;
      GRANT rds_iam TO zayvi_bootstrap_test WITH ADMIN OPTION;
      GRANT CREATE ON DATABASE postgres TO zayvi_bootstrap_test;
      GRANT CREATE ON SCHEMA public TO zayvi_bootstrap_test;
      SET ROLE zayvi_bootstrap_test;
      CREATE ROLE zayvi_app LOGIN NOSUPERUSER NOBYPASSRLS;
      CREATE TABLE public.zayvi_schema_migrations (
        migration_name text PRIMARY KEY,
        checksum_sha256 text NOT NULL
      );
    `);
    await db.exec(readFileSync("database/migrations/0001_multi_tenant_foundation.sql", "utf8")
      .replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", ""));
    const client = {
      async query(sql: string, values?: unknown[]) {
        if (values) return db.query(sql, values);
        return { rows: (await db.exec(sql)).at(-1)?.rows ?? [] };
      },
    };
    await db.exec("CREATE SCHEMA zayvi_registration");
    await assert.rejects(applyMerchantMigrations(client, "database/proposals"), /already exists/);
    assert.equal((await db.query("SELECT * FROM public.zayvi_schema_migrations")).rows.length, 0);
    assert.deepEqual((await db.query("SELECT to_regnamespace('zayvi_owner_auth') AS schema")).rows, [{ schema: null }]);
    await db.exec("DROP SCHEMA zayvi_registration");

    const expected = merchantFiles.map(file => "merchant-registration/" + file);
    assert.deepEqual(await applyMerchantMigrations(client, "database/proposals"), expected);
    assert.deepEqual(await applyMerchantMigrations(client, "database/proposals"), []);
    const tokenMigration = expected.at(-1);
    await db.exec(`
      DROP FUNCTION zayvi_registration.save_session_ciphertext(text,text,text);
      DROP FUNCTION zayvi_registration.read_session_ciphertext(text,text);
      ALTER TABLE zayvi_owner_auth.owner_sessions DROP COLUMN merchant_access_ciphertext;
    `);
    await db.query("DELETE FROM public.zayvi_schema_migrations WHERE migration_name=$1", [tokenMigration]);
    assert.deepEqual(await applyMerchantMigrations(client, "database/proposals"), [tokenMigration]);
    assert.deepEqual(await applyMerchantMigrations(client, "database/proposals"), []);
    await db.exec("SET ROLE zayvi_merchant_registrar");
    await assert.rejects(db.query("SELECT * FROM zayvi_registration.find_store($1,$2)", ["https://identity.example.test", "merchant"]), /permission denied/);
    await db.exec("RESET ROLE");
    await db.exec("RESET ROLE; SET ROLE zayvi_merchant_registrar");
    const created = await db.query(
      "SELECT * FROM zayvi_registration.create_draft_store($1,$2,$3,$4)",
      ["https://identity.example.test", "merchant", "merchant@example.test", "Batch Shop"],
    );
    assert.equal(created.rows.length, 1);
    await assert.rejects(db.query("SELECT * FROM zayvi_registration.registrations"), /permission denied/);

    const providerIssuer = "https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_Merchants";
    const identifiers = ["11000000-0000-4000-8000-000000000001", "11000000-0000-4000-8000-000000000002"];
    const stores: Array<{ tenantId: string; storeId: string; subject: string }> = [];
    for (const [index, subject] of identifiers.entries()) {
      const result = await db.query<{ tenant_id: string; store_id: string }>(
        "SELECT * FROM zayvi_registration.create_draft_store($1,$2,$3,$4)",
        [providerIssuer, subject, `merchant${index}@example.test`, `Shop ${index + 1}`],
      );
      stores.push({ tenantId: result.rows[0].tenant_id, storeId: result.rows[0].store_id, subject });
    }

    await db.exec(`
      RESET ROLE;
      SET ROLE zayvi_bootstrap_test;
      GRANT SELECT (id, tenant_id, name, slug, status), UPDATE (id) ON public.stores TO zayvi_app;
      RESET ROLE;
      SET ROLE zayvi_app;
    `);
    const restrictedClient: StoreDatabaseClient = {
      async query(sql, values) { return { rows: (await db.query<Record<string, unknown>>(sql, values)).rows }; },
      release() {},
    };
    const applicationPool = { async connect() { return restrictedClient; } };
    const config = { deployment: "preview", providerIssuer };
    const proofKey = randomBytes(32);
    const invoke = createMerchantPrivateService(config, proofKey, {
      applicationPool, lookup: restrictedClient,
      registrationPool: { async connect() { throw new Error("Sign-in and store reads must not provision stores"); } },
    });

    const key = randomBytes(32);
    let encrypted: string | undefined;
    const credentials = createMerchantSessionTokenStore(config, key, async request => {
      if (request.operation === "merchant.token.save") {
        encrypted = request.ciphertext;
        assert(!JSON.stringify(request).includes("provider-bearer"));
        assert.match(request.sessionHash, /^[0-9a-f]{64}$/);
      }
      return invoke(request);
    });
    const now = Math.floor(Date.now() / 1000);
    let lastLogin: MerchantLoginRequest | undefined;
    const finishLogin = createRemoteMerchantLoginCompletion(config, proofKey, {
      async verify({ accessToken }, nonce) {
        assert.equal(nonce, "verified-nonce");
        const identity = { issuer: providerIssuer, subject: accessToken, authenticationTime: now - 10, mfaVerified: true as const };
        return { identity, providerSession: { ...identity, sessionId: accessToken, tokenId: accessToken },
          expiresAt: now + 600, email: "verified@example.test" };
      },
      async invoke(request) { lastLogin = request; return invoke(request); },
      async retainAccessToken(handle, accessToken) {
        if (accessToken === stores[1].subject) await credentials.save(handle, accessToken);
      },
    });
    const login = (subject: string) => finishLogin({ accessToken: subject, idToken: "verified-id-token", expiresIn: 600 }, "verified-nonce");
    const tokens: string[] = [];
    for (const store of stores) tokens.push((await login(store.subject)).sessionToken);
    assert.equal(await credentials.read(tokens[0]), null);
    await credentials.save(tokens[0], "provider-bearer");
    assert(encrypted);
    assert.equal(await credentials.read(tokens[0]), "provider-bearer");
    assert.equal(await credentials.read(tokens[1]), stores[1].subject);
    await assert.rejects(credentials.save(tokens[0], "replacement"));
    const swapped = createMerchantSessionTokenStore(config, key, async () => ({ ciphertext: encrypted }));
    await assert.rejects(swapped.read(tokens[1]));
    await assert.rejects(db.query("SELECT merchant_access_ciphertext FROM zayvi_owner_auth.owner_sessions"), /permission denied/);
    assert(lastLogin);
    await assert.rejects(invoke(lastLogin), /Sign-in could not complete/);
    await assert.rejects(invoke({ ...lastLogin, operation: "merchant.registration.complete" }), /Sign-in could not complete/);
    await assert.rejects(login("11000000-0000-4000-8000-000000000003"), /Sign-in could not complete/);
    await assert.rejects(db.query("SELECT * FROM zayvi_registration.registrations"), /permission denied/);
    const lifecycle = createRemoteMerchantSessionLifecycle(config, invoke);
    let active = true;
    const verifyCurrentAssurance = async () => ({ active, mfaVerified: true });
    const readStore = createRemoteMerchantStoreSummary(config, proofKey, {
      loadSession: lifecycle.load, verifyCurrentAssurance, invoke,
    });

    for (const [index, store] of stores.entries()) {
      const summary = await readStore(tokens[index]);
      assert.deepEqual(summary, { id: store.storeId, name: `Shop ${index + 1}`, slug: `store-${store.storeId}`, status: "draft" });
    }

    const crossStoreRead = createRemoteMerchantStoreSummary(config, proofKey, {
      async loadSession(token) {
        const session = await lifecycle.load(token);
        assert(session);
        return { ...session, tenantId: stores[1].tenantId, storeId: stores[1].storeId };
      },
      verifyCurrentAssurance, invoke,
    });
    await assert.rejects(crossStoreRead(tokens[0]), OwnerOperationUnavailable);
    active = false;
    await assert.rejects(readStore(tokens[1]), OwnerOperationUnavailable);
    active = true;
    await lifecycle.revoke(tokens[0]);
    assert.equal(await credentials.read(tokens[0]), null);
    await assert.rejects(credentials.save(tokens[0], "provider-bearer"));
    await assert.rejects(readStore(tokens[0]), OwnerOperationUnavailable);
    assert.equal((await readStore(tokens[1])).id, stores[1].storeId);
    const reopened = await login(stores[0].subject);
    assert.equal((await readStore(reopened.sessionToken)).id, stores[0].storeId);

    await db.exec("RESET ROLE");
    await db.query("UPDATE public.tenant_memberships SET status='removed' WHERE tenant_id=$1", [stores[0].tenantId]);
    await db.exec("SET ROLE zayvi_app");
    await assert.rejects(login(stores[0].subject), /Sign-in could not complete/);
    assert.equal((await readStore(tokens[1])).id, stores[1].storeId);


    await db.exec("RESET ROLE; SET ROLE zayvi_bootstrap_test");
    await db.query("DELETE FROM public.zayvi_schema_migrations WHERE migration_name=$1", [expected[0]]);
    await assert.rejects(applyMerchantMigrations(client, "database/proposals"), /incomplete/);
    await db.query("INSERT INTO public.zayvi_schema_migrations VALUES ($1,'unexpected')", [expected[0]]);
    await assert.rejects(applyMerchantMigrations(client, "database/proposals"), /unexpected checksums/);
  } finally {
    await db.close();
  }
});
