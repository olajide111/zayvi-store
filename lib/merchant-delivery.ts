import { INITIAL_MARKETS } from "./commerce-intelligence";

export type DeliverySettings = {
  area: string;
  fee: string;
  minimumDays: number;
  maximumDays: number;
};

export type DeliveryRevision = DeliverySettings & { revision: string };
export type DeliveryUpdate = DeliverySettings & { revision: string | null };
export type MerchantDelivery = {
  market: keyof typeof INITIAL_MARKETS;
  settings: DeliveryRevision | null;
};

const revisionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function parseDeliveryUpdate(value: unknown): DeliveryUpdate | null {
  if (!record(value)) return null;
  const { area, fee, minimumDays, maximumDays, revision } = value;
  const cleanArea = typeof area === "string" ? area.trim() : "";
  if (!cleanArea || cleanArea.length > 120 || /\p{Cc}/u.test(cleanArea) ||
      typeof fee !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/u.test(fee) ||
      typeof minimumDays !== "number" || !Number.isInteger(minimumDays) || minimumDays < 0 ||
      typeof maximumDays !== "number" || !Number.isInteger(maximumDays) || maximumDays < minimumDays || maximumDays > 90 ||
      (revision !== null && (typeof revision !== "string" || !revisionPattern.test(revision)))) return null;

  return { area: cleanArea, fee: Number(fee).toFixed(2), minimumDays, maximumDays, revision };
}

export function parseMerchantDelivery(value: unknown): MerchantDelivery | null {
  if (!record(value) || typeof value.market !== "string" || !Object.hasOwn(INITIAL_MARKETS, value.market)) return null;
  const market = value.market as MerchantDelivery["market"];
  if (value.settings === null) return { market, settings: null };
  const settings = parseDeliveryUpdate(value.settings);
  if (!settings?.revision) return null;
  return { market, settings: { ...settings, revision: settings.revision } };
}

export function parseDeliveryMarket(value: unknown): MerchantDelivery["market"] | null {
  return typeof value === "string" && Object.hasOwn(INITIAL_MARKETS, value)
    ? value as MerchantDelivery["market"] : null;
}
