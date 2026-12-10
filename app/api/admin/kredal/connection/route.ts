import { NextRequest, NextResponse } from "next/server";

import { ADMIN_COOKIE, hasAdminSession } from "@/lib/admin-auth";
import {
  providerConnectionMetadata, publicKredalConnection, readKredalConnectionContext,
  requireKredalConnectTestMode, startKredalApproval, writeKredalConnection,
} from "@/lib/admin-kredal-connection";
import { kredalConnectReturnUrl } from "@/lib/kredal-connect-state";
import {
  disconnectKredalStore, getKredalStoreConnection, KredalApiError,
} from "@/lib/kredal-pay";
import { checkoutUrlIsValid } from "@/lib/merchant-test-checkout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return json({ error: "Unauthorised" }, 401);

  try {
    const data = await readKredalConnectionContext();
    let connection = data.connection;
    if (connection && process.env.VERCEL_ENV !== "production" &&
      process.env.KREDAL_MODE === "test" && process.env.KREDAL_PLATFORM_KEY) {
      try {
        const provider = await getKredalStoreConnection(connection.externalConnectionId);
        const metadata = providerConnectionMetadata(provider, connection.metadata);
        if (provider.status === "pending" && checkoutUrlIsValid(provider.approve_url)) metadata.approveUrl = provider.approve_url;
        if (provider.id === connection.externalConnectionId &&
          (provider.status !== connection.status || metadata.businessName !== connection.metadata?.businessName)) {
          connection = (await writeKredalConnection(provider, metadata, connection)).connection;
        }
      } catch {
        console.warn("Kredal connection refresh unavailable");
      }
    }
    return json({ ...data, connection: publicKredalConnection(connection) });
  } catch {
    return json({ error: "Unable to load Kredal connection." }, 503);
  }
}

export async function POST(request: NextRequest) {
  const session = request.cookies.get(ADMIN_COOKIE)?.value;
  if (!session || !hasAdminSession(request)) return json({ error: "Unauthorised" }, 401);

  try {
    requireKredalConnectTestMode();
    const returnUrl = kredalConnectReturnUrl();
    if (request.headers.get("origin") !== new URL(returnUrl).origin) {
      return json({ error: "Start the Kredal connection from the configured Zayvi Preview site." }, 403);
    }

    const data = await readKredalConnectionContext();
    const result = await startKredalApproval(data, session, returnUrl);
    return json({ storeId: data.storeId, storeName: data.storeName,
      connection: publicKredalConnection(result.connection), approveUrl: result.approveUrl });
  } catch (error) {
    if (error instanceof KredalApiError && error.code === "return_url_not_registered") {
      return json({ error: "Register the configured Zayvi Preview origin with Kredal before connecting." }, 422);
    }
    console.error("Kredal test connection failed", error instanceof Error ? error.name : "Unknown error");
    return json({ error: "Unable to start Kredal approval. Check the connection and try again." }, 503);
  }
}

export async function DELETE(request: NextRequest) {
  if (!hasAdminSession(request)) return json({ error: "Unauthorised" }, 401);

  try {
    requireKredalConnectTestMode();
    if (request.headers.get("origin") !== new URL(kredalConnectReturnUrl()).origin) {
      return json({ error: "Disconnect Kredal from the configured Zayvi Preview site." }, 403);
    }

    const { connection } = await readKredalConnectionContext();
    if (!connection) return json({ disconnected: true, existed: false });
    await disconnectKredalStore(connection.externalConnectionId);
    await writeKredalConnection({ id: connection.externalConnectionId, status: "revoked" },
      { mode: "test", disconnectedBy: "zayvi-admin" });
    return json({ disconnected: true, existed: true });
  } catch (error) {
    console.error("Kredal test disconnect failed", error instanceof Error ? error.name : "Unknown error");
    return json({ error: "Unable to disconnect Kredal." }, 503);
  }
}
