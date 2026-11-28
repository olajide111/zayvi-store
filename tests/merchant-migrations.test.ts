import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMerchantMigrations, merchantFiles } from "../infra/db-bootstrap/merchant-migrations";
import { createMerchantPrivateService } from "../lib/merchant-private-service";
import { createRemoteMerchantSessionLifecycle } from "../lib/merchant-session-lifecycle-rpc";
import { createRemoteMerchantStoreSummary, OwnerOperationUnavailable } from "../lib/owner-store-summary-rpc";
import { createVerifiedOwnerSessionWriter } from "../lib/owner-login-completion";
import { createPostgresOwnerSessions } from "../lib/owner-sessions";
import { createStoreDatabaseAdapters, type StoreDatabaseClient } from "../lib/store-database";
import { createTenantMembershipDirectory } from "../lib/tenant-membership-directory";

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
    const adapters = createStoreDatabaseAdapters(applicationPool);
    const membershipDirectory = createTenantMembershipDirectory({ discovery: restrictedClient, ...adapters });
    const sessions = createPostgresOwnerSessions({ lookup: restrictedClient, ...adapters });
    const tokens: string[] = [];
    const now = Math.floor(Date.now() / 1000);
    for (const store of stores) {
      const token = randomBytes(32).toString("base64url");
      const identity = { issuer: providerIssuer, subject: store.subject, authenticationTime: now - 10, mfaVerified: true as const };
      const providerSession = { ...identity, sessionId: store.subject, tokenId: store.subject };
      await createVerifiedOwnerSessionWriter(store, { ...adapters, membershipDirectory, writeSession: sessions.writeSession })(
        { identity, providerSession, expiresAt: now + 600 },
        { sessionHash: createHash("sha256").update(token).digest("hex"),
          providerSessionId: providerSession.sessionId, providerTokenId: providerSession.tokenId, expiresAt: now + 600 },
      );
      tokens.push(token);
    }

    const config = { deployment: "preview", providerIssuer };
    const proofKey = randomBytes(32);
    const invoke = createMerchantPrivateService(config, proofKey, {
      applicationPool, lookup: restrictedClient,
      registrationPool: { async connect() { throw new Error("Reads must not provision stores"); } },
    });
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
    await assert.rejects(readStore(tokens[0]), OwnerOperationUnavailable);
    assert.equal((await readStore(tokens[1])).id, stores[1].storeId);

    await db.exec("RESET ROLE; SET ROLE zayvi_bootstrap_test");
    await db.query("UPDATE public.zayvi_schema_migrations SET checksum_sha256='unexpected' WHERE migration_name=$1", [expected[0]]);
    await assert.rejects(applyMerchantMigrations(client, "database/proposals"), /unexpected checksums/);
  } finally {
    await db.close();
  }
});
