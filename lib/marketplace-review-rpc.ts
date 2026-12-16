import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { AdminStaff } from "./admin-staff";
import type { createStoreDatabaseAdapters, StoreDatabasePool } from "./store-database";
import {
  marketplaceId, staffMarketplaceCommand, type Marketplace, type MarketplaceReview,
  type PublishedOlaListing, type StaffMarketplaceCommand,
} from "./marketplace-review";
import { decideMarketplaceReview, listPublishedOlaListings, listStaffMarketplaceReviews, readMarketplaceSource } from "./marketplace-review-db";

const operation = "marketplace.review" as const;
const issuer = "urn:zayvi:preview:marketplace-web";
const audience = "urn:zayvi:preview:marketplace-db";
const typ = "zayvi-marketplace-preview+jwt";
export type MarketplaceReviewRequest = { version: 1; operation: typeof operation; proof: string };

function key(secret: Uint8Array) {
  if (secret.byteLength !== 32) throw new Error("Marketplace proof key unavailable.");
  return createHmac("sha256", secret).update(audience).digest();
}

export function createRemoteMarketplaceReview(secret: Uint8Array, invoke: (request: MarketplaceReviewRequest) => Promise<unknown>) {
  const signingKey = key(secret);
  async function send(subject: string, claims: Record<string, unknown>) {
    const proof = await new SignJWT(claims).setProtectedHeader({ alg: "HS256", typ }).setIssuer(issuer)
      .setAudience(audience).setSubject(subject).setIssuedAt().setExpirationTime("15s").sign(signingKey);
    const response = await invoke({ version: 1, operation, proof });
    if (!response || typeof response !== "object" || !("result" in response)) throw new Error("Marketplace is unavailable.");
    return response.result;
  }
  return {
    async reviews(staff: AdminStaff) {
      if (staff.role !== "owner" || !marketplaceId(staff.subject)) throw new Error("Marketplace review access denied.");
      const result = await send(staff.subject, { role: staff.role, command: { action: "list" } });
      if (!Array.isArray(result)) throw new Error("Marketplace reviews unavailable.");
      return result as MarketplaceReview[];
    },
    async decide(staff: AdminStaff, input: Exclude<StaffMarketplaceCommand, { action: "list" }>) {
      const command = staffMarketplaceCommand(input);
      if (staff.role !== "owner" || !marketplaceId(staff.subject) || !command || command.action === "list") {
        throw new Error("Marketplace review access denied.");
      }
      return await send(staff.subject, { role: staff.role, command }) === true;
    },
    async listings(market: Marketplace) {
      const result = await send("preview-listings", { market });
      if (!Array.isArray(result)) throw new Error("Marketplace listings unavailable.");
      return result as PublishedOlaListing[];
    },
  };
}

export function createPrivateMarketplaceReview(secret: Uint8Array, pool: StoreDatabasePool, database: ReturnType<typeof createStoreDatabaseAdapters>) {
  const signingKey = key(secret);
  const read = (scope: { tenantId: string; storeId: string }, id: string) =>
    database.transactions.withTenantTransaction(scope.tenantId, () =>
      database.withTenantClient(scope.tenantId, client => readMarketplaceSource(client, scope, id)));

  return async (event: MarketplaceReviewRequest) => {
    if (event.version !== 1 || event.operation !== operation || typeof event.proof !== "string" || event.proof.length > 8192) {
      throw new Error("Invalid marketplace request.");
    }
    const { payload } = await jwtVerify(event.proof, signingKey, {
      issuer, audience, typ, algorithms: ["HS256"], maxTokenAge: 15, requiredClaims: ["iat", "exp", "sub"],
    });
    const market = payload.sub === "preview-listings" && (payload.market === "GB" || payload.market === "NG") ? payload.market : null;
    const command = payload.role === "owner" && marketplaceId(payload.sub) ? staffMarketplaceCommand(payload.command) : null;
    if (!market && !command) throw new Error("Marketplace access denied.");

    const client = await pool.connect();
    let discard: Error | undefined;
    try {
      if (market) return { result: await listPublishedOlaListings(client, read, market) };
      if (!command || typeof payload.sub !== "string") throw new Error("Marketplace access denied.");
      if (command.action === "list") return { result: await listStaffMarketplaceReviews(client, read) };
      await client.query("BEGIN");
      try {
        const result = await decideMarketplaceReview(client, read, payload.sub, command);
        await client.query("COMMIT");
        return { result };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { discard = new Error("Marketplace transaction cleanup failed."); }
        throw error;
      }
    } finally {
      client.release(discard);
    }
  };
}
