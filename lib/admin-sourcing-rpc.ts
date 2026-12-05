import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { parseMerchantCheckoutProduct } from "./merchant-first-product";
import { parseStaffSourceCommand, type StaffSourceCommand } from "./merchant-sourcing";
import { runStaffSourcing } from "./merchant-sourcing-db";
import { canReviewSellerSourcing, canReviewStaffTask, staffRoles, type AdminStaff } from "./admin-staff";
import type { StoreDatabasePool } from "./store-database";

const operation = "staff.sourcing" as const;
const issuer = "urn:zayvi:preview:staff-web";
const audience = "urn:zayvi:preview:staff-sourcing-db";
const typ = "zayvi-staff-sourcing+jwt";
type StaffCommand = StaffSourceCommand | { action: "task.list" } | { action: "task.review"; taskKey: string; note: string };
export type StaffSourcingRequest = { version: 1; operation: typeof operation; proof: string };

function staffCommand(role: unknown, value: unknown): StaffCommand | null {
  if (typeof role !== "string" || !Object.hasOwn(staffRoles, role) || !value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.action === "task.list" && role !== "viewer") return { action: "task.list" };
  if (input.action === "task.review" && typeof input.taskKey === "string" && canReviewStaffTask(role, input.taskKey) &&
      typeof input.note === "string" && input.note.trim() && input.note.length <= 500 && !input.note.includes("\0")) {
    return { action: "task.review", taskKey: input.taskKey, note: input.note.trim() };
  }
  return canReviewSellerSourcing(role) ? parseStaffSourceCommand(value) : null;
}

function key(secret: Uint8Array) {
  if (secret.byteLength !== 32) throw new Error("A staff sourcing proof key is required.");
  return createHmac("sha256", secret).update(audience).digest();
}

export function createRemoteStaffSourcing(secret: Uint8Array, invoke: (request: StaffSourcingRequest) => Promise<unknown>) {
  const signingKey = key(secret);
  return async (staff: AdminStaff, input: StaffCommand) => {
    const command = staffCommand(staff.role, input);
    if (!command || !parseMerchantCheckoutProduct(staff.subject)) throw new Error("Sourcing access denied.");
    const proof = await new SignJWT({ role: staff.role, command }).setProtectedHeader({ alg: "HS256", typ })
      .setIssuer(issuer).setAudience(audience).setSubject(staff.subject).setIssuedAt().setExpirationTime("15s").sign(signingKey);
    const reply = await invoke({ version: 1, operation, proof });
    if (!reply || typeof reply !== "object" || !("result" in reply)) throw new Error("Sourcing is unavailable.");
    return reply.result;
  };
}

export function createPrivateStaffSourcing(secret: Uint8Array, pool: StoreDatabasePool) {
  const signingKey = key(secret);
  return async (event: StaffSourcingRequest) => {
    if (event.version !== 1 || event.operation !== operation || typeof event.proof !== "string" || event.proof.length > 12_000) {
      throw new Error("Invalid staff sourcing operation.");
    }
    const { payload } = await jwtVerify(event.proof, signingKey, {
      issuer, audience, typ, algorithms: ["HS256"], maxTokenAge: 15, requiredClaims: ["iat", "exp", "sub"],
    });
    const actor = parseMerchantCheckoutProduct(payload.sub);
    const command = staffCommand(payload.role, payload.command);
    if (!actor || !command) throw new Error("Sourcing access denied.");

    const client = await pool.connect();
    try {
      if (command.action === "task.list") {
        const { rows } = await client.query(`
          SELECT task_key AS "taskKey", actor, note, reviewed_at AS "reviewedAt" FROM public.zayvi_staff_task_reviews
          WHERE actor=$1 OR $2::boolean ORDER BY reviewed_at DESC LIMIT 25
        `, [actor, payload.role === "owner"]);
        return { result: rows };
      }
      if (command.action === "task.review") {
        await client.query(`
          INSERT INTO public.zayvi_staff_task_reviews (actor, task_key, note) VALUES ($1,$2,$3)
          ON CONFLICT (actor, task_key) DO NOTHING
        `, [actor, command.taskKey, command.note]);
        return { result: true };
      }
      return { result: await runStaffSourcing(client, actor, command) };
    } finally {
      client.release();
    }
  };
}
