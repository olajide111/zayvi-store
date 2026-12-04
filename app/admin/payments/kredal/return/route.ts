import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, hasAdminSession } from "@/lib/admin-auth";
import {
  providerConnectionMetadata, readKredalConnectionContext, requireKredalConnectTestMode, startKredalApproval, writeKredalConnection,
} from "@/lib/admin-kredal-connection";
import { kredalConnectReturnUrl, kredalConnectStateHash, matchesKredalConnectState } from "@/lib/kredal-connect-state";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { checkoutUrlIsValid } from "@/lib/merchant-test-checkout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  let payments: URL;
  try {
    payments = new URL("/admin/payments", kredalConnectReturnUrl());
  } catch {
    return new NextResponse("Kredal return is unavailable.", { status: 503 });
  }
  function finish(result: string) {
    payments.searchParams.set("kredalConnect", result);
    const response = NextResponse.redirect(payments, 303);
    response.headers.set("cache-control", "private, no-store");
    response.headers.set("referrer-policy", "no-referrer");
    return response;
  }

  const session = request.cookies.get(ADMIN_COOKIE)?.value;
  if (!session || !hasAdminSession(request)) return finish("unconfirmed");
  const query = request.nextUrl.searchParams;
  const states = query.getAll("state");
  const ids = query.getAll("connection_id");
  const statuses = query.getAll("status");
  if (states.length !== 1 || ids.length > 1 || statuses.length !== 1 ||
    !["approved", "declined", "cancelled", "expired"].includes(statuses[0])) return finish("unconfirmed");

  try {
    requireKredalConnectTestMode();
    const data = await readKredalConnectionContext();
    const { storeId, connection } = data;
    if (!connection || (ids.length === 1 && ids[0] !== connection.externalConnectionId)) return finish("unconfirmed");
    const metadata = connection.metadata ?? {};
    const hash = kredalConnectStateHash(states[0], session, storeId, connection.externalConnectionId);
    if (typeof metadata.connectStateExpiresAt !== "number" || metadata.connectStateExpiresAt <= Date.now() ||
      !matchesKredalConnectState(metadata.connectStateHash, hash)) return finish("unconfirmed");

    const provider = await getKredalStoreConnection(connection.externalConnectionId);
    if (provider.id !== connection.externalConnectionId || provider.state !== states[0] ||
      provider.return_url !== kredalConnectReturnUrl()) return finish("unconfirmed");

    const next = providerConnectionMetadata(provider, metadata);
    delete next.connectStateHash;
    delete next.connectStateExpiresAt;
    if (provider.status === "pending" && checkoutUrlIsValid(provider.approve_url)) next.approveUrl = provider.approve_url;
    const saved = await writeKredalConnection(provider, next, connection);
    if (provider.status === "active") return finish("approved");
    if (provider.status === "declined") return finish("declined");
    if (provider.status === "expired") {
      try {
        const fresh = await startKredalApproval({ ...data, connection: saved.connection }, session, kredalConnectReturnUrl());
        return finish(fresh.approveUrl ? "renewed" : "approved");
      } catch {
        return finish("expired");
      }
    }
    if (provider.status === "pending" && statuses[0] === "cancelled") return finish("cancelled");
    return finish("unconfirmed");
  } catch {
    return finish("unconfirmed");
  }
}
