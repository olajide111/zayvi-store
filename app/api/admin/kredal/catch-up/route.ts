import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { loadActiveKredalTestConnection } from "@/lib/kredal-test-checkout";
import {
  listKredalEvents,
  type KredalEventEnvelope,
} from "@/lib/kredal-pay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function requireTestMode() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Kredal event catch-up is disabled in production.");
  }

  if (process.env.KREDAL_MODE !== "test") {
    throw new Error("KREDAL_MODE must be set to test.");
  }
}

function isEnvelope(event: unknown): event is KredalEventEnvelope {
  if (!event || typeof event !== "object" || Array.isArray(event)) return false;

  const value = event as Record<string, unknown>;

  return (
    typeof value.id === "string" &&
    /^evt_[A-Za-z0-9._:-]{1,180}$/.test(value.id) &&
    typeof value.type === "string" &&
    typeof value.sequence === "number" &&
    Number.isSafeInteger(value.sequence) &&
    value.sequence >= 0 &&
    value.livemode === false &&
    !!value.data &&
    typeof value.data === "object" &&
    !Array.isArray(value.data)
  );
}

export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    requireTestMode();

    const connectionId = await loadActiveKredalTestConnection();
    const local = await callZayviAwsApi("/payment-events/kredal?connectionId=" + encodeURIComponent(connectionId));
    const cursor = local.data as { connectionId?: string; lastSequence?: number } | null;
    if (!local.ok || cursor?.connectionId !== connectionId ||
        typeof cursor.lastSequence !== "number" || !Number.isSafeInteger(cursor.lastSequence) || cursor.lastSequence < 0) {
      throw new Error("Unable to read this connection’s Kredal event cursor.");
    }

    let after = cursor.lastSequence;
    let lastSequence = after;

    let applied = 0;
    let duplicates = 0;
    let ignored = 0;
    let fetched = 0;
    let pages = 0;
    let hasMore = true;

    while (hasMore && pages < 10) {
      const page = await listKredalEvents(connectionId, after || undefined);
      if (!Array.isArray(page?.data) || typeof page.has_more !== "boolean") {
        throw new Error("Kredal returned an invalid event page.");
      }
      for (const event of page.data) {
        if (!isEnvelope(event)) throw new Error("Kredal returned a malformed event.");
        const eventConnection = event.type === "connection.approved" || event.type === "connection.revoked"
          ? event.data.id : event.data.connection_id;
        if (eventConnection !== connectionId) throw new Error("Kredal returned an event for a different connection.");

        fetched += 1;

        const stored = await callZayviAwsApi("/payment-events/kredal", {
          method: "POST",
          body: {
            eventId: event.id,
            eventType: event.type,
            payload: event,
          },
        });

        if (!stored.ok) {
          throw new Error(
            "A Kredal catch-up event could not be persisted or reconciled."
          );
        }

        const result = stored.data as {
          duplicate?: boolean;
          ignored?: boolean;
          applied?: boolean;
          retryable?: boolean;
        };

        if (result.retryable) throw new Error("A Kredal event is waiting for its local payment attempt.");
        if (result.duplicate) duplicates += 1;
        else if (result.ignored) ignored += 1;
        else if (result.applied) applied += 1;

        lastSequence = Math.max(lastSequence, event.sequence);
      }

      pages += 1;
      hasMore = page.has_more;
      if (hasMore) {
        const next = Number(page.next_after);
        if (!Number.isSafeInteger(next) || next <= after) {
          throw new Error("Kredal’s next event cursor did not advance.");
        }
        after = next;
      }
    }

    return NextResponse.json({
      caughtUp: true,
      fetched,
      applied,
      duplicates,
      ignored,
      lastSequence,
      pages,
      hasMore,
      testMode: true,
    });
  } catch (error) {
    console.error("Kredal catch-up failed", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to catch up Kredal events.",
      },
      { status: 503 }
    );
  }
}
