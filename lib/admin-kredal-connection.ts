import "server-only";

import { callZayviAwsApi } from "@/lib/aws-api";
import { isKredalConnectionStatus, kredalConnectStateHash, newKredalConnectState, type KredalConnectionStatus } from "@/lib/kredal-connect-state";
import { createKredalStoreConnection, getKredalStoreConnection, type KredalConnection } from "@/lib/kredal-pay";

import { checkoutUrlIsValid } from "@/lib/merchant-test-checkout";

const path = "/payment-connections/kredal";

export type StoredKredalConnection = {
  externalConnectionId: string;
  status: KredalConnectionStatus;
  metadata?: Record<string, unknown>;
};

type ConnectionContext = {
  storeId: string;
  storeName: string;
  connection?: StoredKredalConnection | null;
};

export function requireKredalConnectTestMode() {
  if (process.env.VERCEL_ENV === "production" || process.env.KREDAL_MODE !== "test") {
    throw new Error("Kredal test actions are disabled in this environment.");
  }
}

export async function readKredalConnectionContext() {
  const result = await callZayviAwsApi(path);
  const data = result.data as ConnectionContext | null;
  if (!result.ok || !data?.storeId || !data.storeName) {
    throw new Error("Unable to load the Zayvi store connection.");
  }
  return data;
}

export function providerConnectionMetadata(provider: KredalConnection, previous?: Record<string, unknown>): Record<string, unknown> {
  const { approveUrl: _approve, expiresAt: _expiry, ...metadata } = previous ?? {};
  return {
    ...metadata,
    mode: "test",
    ...(typeof provider.business_name === "string" && provider.business_name
      ? { businessName: provider.business_name } : {}),
    ...(provider.expires_at ? { expiresAt: provider.expires_at } : {}),
  };
}

export async function writeKredalConnection(
  provider: KredalConnection,
  metadata: Record<string, unknown>,
  expected?: StoredKredalConnection,
) {
  if (!/^kc_[A-Za-z0-9._:-]{1,180}$/.test(provider.id) || !isKredalConnectionStatus(provider.status)) {
    throw new Error("Kredal did not confirm a recognised connection.");
  }
  const result = await callZayviAwsApi(path, {
    method: "PUT",
    body: {
      externalConnectionId: provider.id, status: provider.status, metadata,
      ...(expected ? { expected: {
        id: expected.externalConnectionId,
        status: expected.status,
        connectStateHash: expected.metadata?.connectStateHash ?? null,
        lastKredalSequence: expected.metadata?.lastKredalSequence ?? null,
      } } : {}),
    },
  });
  if (!result.ok) throw new Error("Unable to persist the Kredal connection.");
  return result.data as { connection: StoredKredalConnection };
}

export function publicKredalConnection(connection: StoredKredalConnection | null | undefined) {
  if (!connection) return connection;
  const { connectStateHash: _hash, connectStateExpiresAt: _expiry, ...metadata } = connection.metadata ?? {};
  return { ...connection, metadata };
}

export async function startKredalApproval(data: ConnectionContext, session: string, returnUrl: string) {
  const current = data.connection;
  const previous = current ? await getKredalStoreConnection(current.externalConnectionId) : undefined;
  if (previous && previous.id !== current?.externalConnectionId) throw new Error("Unexpected Kredal connection.");
  if (previous?.status === "active") {
    const metadata = providerConnectionMetadata(previous, current?.metadata);
    delete metadata.connectStateHash;
    delete metadata.connectStateExpiresAt;
    const saved = await writeKredalConnection(previous, metadata, current ?? undefined);
    return { connection: saved.connection };
  }
  const resumable = previous?.status === "pending" && previous.return_url === returnUrl &&
    checkoutUrlIsValid(previous.approve_url) && !!previous.state &&
    (!previous.expires_at || Date.parse(previous.expires_at) > Date.now());
  const state = resumable ? previous.state : newKredalConnectState();
  const provider = resumable ? previous : await createKredalStoreConnection({
    sellerRef: data.storeId, sellerName: data.storeName, returnUrl, state: state ?? undefined,
  });
  const stateHash = kredalConnectStateHash(state, session, data.storeId, provider.id);
  if (provider.status !== "pending" || !checkoutUrlIsValid(provider.approve_url) ||
    provider.return_url !== returnUrl || provider.state !== state || !stateHash) {
    throw new Error("Kredal did not return a verified approval link.");
  }
  const saved = await writeKredalConnection(provider, {
    ...providerConnectionMetadata(provider, current?.metadata),
    approveUrl: provider.approve_url,
    connectStateHash: stateHash,
    connectStateExpiresAt: Date.now() + 12 * 60 * 60 * 1000,
  }, current ?? undefined);
  return { connection: saved.connection, approveUrl: provider.approve_url };
}
