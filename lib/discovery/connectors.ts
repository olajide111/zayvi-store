/**
 * Discovery ingestion ports and two fixture-friendly example connectors.
 *
 * A connector turns one raw payload into SourceRecords (provenance) and
 * CandidateObservations (one per product row). Connectors are pure: the same
 * payload always gives the same records, keys and observations. Anything that
 * talks to a real supplier or marketplace must implement RawSourcePort in a
 * separate, owner-approved integration; nothing here makes network calls.
 */

import {
  isDiscoveryMarket,
  marketCurrency,
  SUPPLIER_STOCK_STATUSES,
  type CandidateObservation,
  type DiscoveryMarket,
  type RawMetricValue,
  type SourceKind,
  type SourceRecord,
  type SupplierStockStatus,
} from "./types";
import { canonicalJson, parseIsoTimestamp, stableHash } from "./util";

export type RawSourcePayload = {
  format: "json" | "csv";
  body: string;
  /** URL, file name or batch reference. */
  sourceRef: string;
  /** When the payload was retrieved, ISO 8601. Supplied by the port, never read from the clock here. */
  retrievedAt: string;
};

/** Port for fetching a raw payload. Real implementations live outside this library. */
export interface RawSourcePort {
  read(): Promise<RawSourcePayload>;
}

export type ImportRejection = { index: number; reference: string | null; errors: string[] };

export type ImportResult = {
  records: SourceRecord[];
  observations: CandidateObservation[];
  rejected: ImportRejection[];
};

export interface DiscoveryConnector {
  readonly sourceName: string;
  readonly sourceKind: SourceKind;
  /** What the licence or terms allow. Shown to reviewers with every record. */
  readonly licenceNote: string;
  parse(payload: RawSourcePayload): ImportResult;
}

/** A port that returns a fixed payload, for tests and repeatable re-imports. */
export function fixtureSourcePort(payload: RawSourcePayload): RawSourcePort {
  return { read: async () => payload };
}

export async function runImport(connector: DiscoveryConnector, port: RawSourcePort): Promise<ImportResult> {
  return connector.parse(await port.read());
}

/* ------------------------------------------------------------------ */
/* Parsing helpers                                                     */
/* ------------------------------------------------------------------ */

/** Minimal RFC 4180 CSV parser (quoted cells, escaped quotes, CRLF). */
export function parseCsvRows(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (quoted) {
      if (char === '"' && next === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (!rows.length) return [];
  const header = rows[0].map((name) => name.trim());
  return rows.slice(1).map((values) => {
    const record: Record<string, string> = {};
    header.forEach((name, column) => {
      record[name] = (values[column] ?? "").trim();
    });
    return record;
  });
}

function text(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const result = String(value).trim();
  return result ? result : undefined;
}

/** Reads a number. Empty means missing (null); anything else non-numeric is an error. */
function optionalNumber(name: string, value: unknown, errors: string[], options: { integer?: boolean; min?: number } = {}): number | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null;
  const parsed = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed)) {
    errors.push(`${name} must be a number.`);
    return null;
  }
  if (options.integer && !Number.isInteger(parsed)) errors.push(`${name} must be a whole number.`);
  if (options.min !== undefined && parsed < options.min) errors.push(`${name} must be at least ${options.min}.`);
  return parsed;
}

function toRawMetrics(row: Record<string, unknown>): Record<string, RawMetricValue> {
  const metrics: Record<string, RawMetricValue> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) continue;
    metrics[key] =
      value === null || typeof value === "number" || typeof value === "boolean" ? value : String(value);
  }
  return metrics;
}

function readRows(payload: RawSourcePayload, itemsKey: string): { envelope: Record<string, unknown>; rows: Record<string, unknown>[] } {
  if (payload.format === "csv") return { envelope: {}, rows: parseCsvRows(payload.body) };
  const parsed: unknown = JSON.parse(payload.body);
  if (Array.isArray(parsed)) return { envelope: {}, rows: parsed as Record<string, unknown>[] };
  if (parsed && typeof parsed === "object") {
    const envelope = parsed as Record<string, unknown>;
    const items = envelope[itemsKey];
    if (!Array.isArray(items)) throw new Error(`JSON payload must contain an "${itemsKey}" array.`);
    return { envelope, rows: items as Record<string, unknown>[] };
  }
  throw new Error("Payload must be a JSON object or array.");
}

function makeRecord(
  connector: { sourceName: string; sourceKind: SourceKind; licenceNote: string },
  payload: RawSourcePayload,
  row: Record<string, unknown>,
  observedAt: string | undefined,
): SourceRecord {
  const rawMetrics = toRawMetrics(row);
  return {
    recordKey: "src_" + stableHash([connector.sourceName, payload.sourceRef, payload.retrievedAt, canonicalJson(rawMetrics)].join("|")),
    sourceName: connector.sourceName,
    sourceKind: connector.sourceKind,
    sourceRef: payload.sourceRef,
    retrievedAt: payload.retrievedAt,
    ...(observedAt ? { observedAt } : {}),
    licenceNote: connector.licenceNote,
    rawMetrics,
  };
}

function finish(records: SourceRecord[], observations: CandidateObservation[], rejected: ImportRejection[]): ImportResult {
  // Identical rows in one payload collapse to one record and one observation.
  const seenRecords = new Set<string>();
  const seenObservations = new Set<string>();
  return {
    records: records.filter((record) => (seenRecords.has(record.recordKey) ? false : (seenRecords.add(record.recordKey), true))),
    observations: observations.filter((item) =>
      seenObservations.has(item.observationId) ? false : (seenObservations.add(item.observationId), true),
    ),
    rejected,
  };
}

/* ------------------------------------------------------------------ */
/* Connector 1: generic supplier feed (CSV or JSON)                    */
/* ------------------------------------------------------------------ */

export type SupplierFeedConnectorConfig = {
  sourceName: string;
  licenceNote: string;
  supplierId: string;
  supplierName: string;
  market: DiscoveryMarket;
};

/**
 * Reads the supplier product-feed shape documented in
 * docs/integrations/supplier-feed-api.md (externalProductId, supplierSku,
 * name, category, currency, unitCost, minimumOrderQuantity, leadTimeDays,
 * stockStatus, externalStockQuantity), plus two optional discovery fields:
 * gtin and brand. JSON may be the feed request body ({ items: [...] }) or a
 * bare array; CSV uses the same field names as its header row.
 * Currency must match the supplier market (GB -> GBP, NG -> NGN).
 */
export function createSupplierFeedConnector(config: SupplierFeedConnectorConfig): DiscoveryConnector {
  if (!isDiscoveryMarket(config.market)) throw new Error("Supplier market must be GB or NG.");
  const connector = {
    sourceName: config.sourceName,
    sourceKind: "supplier_feed" as const,
    licenceNote: config.licenceNote,
  };
  return {
    ...connector,
    parse(payload) {
      parseIsoTimestamp("retrievedAt", payload.retrievedAt);
      const { envelope, rows } = readRows(payload, "items");
      const observedAt = text(envelope.observedAt);
      if (observedAt) parseIsoTimestamp("observedAt", observedAt);
      const expectedCurrency = marketCurrency(config.market);
      const records: SourceRecord[] = [];
      const observations: CandidateObservation[] = [];
      const rejected: ImportRejection[] = [];

      rows.forEach((row, index) => {
        const errors: string[] = [];
        const externalProductId = text(row.externalProductId);
        const name = text(row.name);
        const currency = text(row.currency)?.toUpperCase();
        const stockStatus = (text(row.stockStatus) ?? "unknown") as SupplierStockStatus;
        if (!externalProductId) errors.push("externalProductId is required.");
        if (!name) errors.push("name is required.");
        if (currency !== expectedCurrency) {
          errors.push(`currency must be ${expectedCurrency} for a ${config.market} supplier.`);
        }
        if (!SUPPLIER_STOCK_STATUSES.includes(stockStatus)) errors.push("stockStatus is not a supported value.");
        const unitCost = optionalNumber("unitCost", row.unitCost, errors, { min: 0 });
        const moq = optionalNumber("minimumOrderQuantity", row.minimumOrderQuantity, errors, { integer: true, min: 1 });
        const leadTimeDays = optionalNumber("leadTimeDays", row.leadTimeDays, errors, { integer: true, min: 0 });
        const quantity = optionalNumber("externalStockQuantity", row.externalStockQuantity, errors, { integer: true, min: 0 });
        if (errors.length || !externalProductId || !name) {
          rejected.push({ index, reference: externalProductId ?? null, errors });
          return;
        }
        const record = makeRecord(connector, payload, row, observedAt);
        records.push(record);
        observations.push({
          observationId: "obs_" + stableHash(record.recordKey),
          sourceRecordKey: record.recordKey,
          market: config.market,
          title: name,
          ...(text(row.brand) ? { brand: text(row.brand) } : {}),
          ...(text(row.category) ? { category: text(row.category) } : {}),
          identifiers: {
            supplierId: config.supplierId,
            supplierRef: externalProductId,
            ...(text(row.supplierSku) ? { supplierSku: text(row.supplierSku) } : {}),
            ...(text(row.gtin) ? { gtin: text(row.gtin) } : {}),
          },
          offer: {
            supplierId: config.supplierId,
            supplierName: config.supplierName,
            currency: expectedCurrency,
            unitCost,
            minimumOrderQuantity: moq,
            leadTimeDays,
            stockStatus,
            externalStockQuantity: quantity,
          },
        });
      });
      return finish(records, observations, rejected);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Connector 2: generic marketplace sales ranking (JSON)               */
/* ------------------------------------------------------------------ */

export type MarketplaceRankingConnectorConfig = {
  sourceName: string;
  licenceNote: string;
};

/**
 * Reads a generic "best sellers" ranking snapshot:
 *
 * {
 *   "market": "GB", "capturedAt": "2026-11-30T06:00:00Z", "listSize": 500,
 *   "category": "Kitchen",
 *   "entries": [{ "rank": 1, "title": "...", "brand": "...", "gtin": "...",
 *                 "listingRef": "...", "price": 12.99, "currency": "GBP",
 *                 "sellerCount": 4, "weeklyUnits": 120 }]
 * }
 *
 * weeklyUnits is used only when the source states it; it is never estimated
 * from rank. Prices in another currency are rejected (an explicit FX record
 * is required, per docs/global-commerce-data-model.md).
 */
export function createMarketplaceRankingConnector(config: MarketplaceRankingConnectorConfig): DiscoveryConnector {
  const connector = {
    sourceName: config.sourceName,
    sourceKind: "marketplace_ranking" as const,
    licenceNote: config.licenceNote,
  };
  return {
    ...connector,
    parse(payload) {
      parseIsoTimestamp("retrievedAt", payload.retrievedAt);
      if (payload.format !== "json") throw new Error("Marketplace ranking payloads must be JSON.");
      const { envelope, rows } = readRows(payload, "entries");
      const market = envelope.market;
      if (!isDiscoveryMarket(market)) throw new Error("Ranking snapshot market must be GB or NG.");
      const capturedAt = text(envelope.capturedAt);
      if (capturedAt) parseIsoTimestamp("capturedAt", capturedAt);
      const listErrors: string[] = [];
      const listSize = optionalNumber("listSize", envelope.listSize, listErrors, { integer: true, min: 1 });
      if (listErrors.length) throw new Error(listErrors.join(" "));
      const category = text(envelope.category);
      const expectedCurrency = marketCurrency(market);
      const records: SourceRecord[] = [];
      const observations: CandidateObservation[] = [];
      const rejected: ImportRejection[] = [];

      rows.forEach((row, index) => {
        const errors: string[] = [];
        const title = text(row.title);
        const listingRef = text(row.listingRef);
        if (!title) errors.push("title is required.");
        if (!listingRef) errors.push("listingRef is required.");
        const rank = optionalNumber("rank", row.rank, errors, { integer: true, min: 1 });
        const price = optionalNumber("price", row.price, errors, { min: 0 });
        const sellerCount = optionalNumber("sellerCount", row.sellerCount, errors, { integer: true, min: 0 });
        const weeklyUnits = optionalNumber("weeklyUnits", row.weeklyUnits, errors, { min: 0 });
        const currency = text(row.currency)?.toUpperCase() ?? null;
        if (price !== null && currency !== expectedCurrency) {
          errors.push(`price currency must be ${expectedCurrency} for the ${market} market.`);
        }
        if (errors.length || !title || !listingRef) {
          rejected.push({ index, reference: listingRef ?? null, errors });
          return;
        }
        const record = makeRecord(connector, payload, { ...row, market, listSize, category }, capturedAt);
        records.push(record);
        observations.push({
          observationId: "obs_" + stableHash(record.recordKey),
          sourceRecordKey: record.recordKey,
          market,
          title,
          ...(text(row.brand) ? { brand: text(row.brand) } : {}),
          ...(category ? { category } : {}),
          identifiers: { listingRef, ...(text(row.gtin) ? { gtin: text(row.gtin) } : {}) },
          demand: {
            salesRank: rank,
            rankListSize: listSize,
            weeklyUnits,
            listedPrice: price,
            currency: price === null ? null : expectedCurrency,
            sellerCount,
          },
        });
      });
      return finish(records, observations, rejected);
    },
  };
}
