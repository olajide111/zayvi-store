/**
 * Adapter: existing Admin > Product Discovery candidates -> discovery engine input.
 *
 * The admin page (app/admin/discovery/page.tsx) lists supplier-feed candidates
 * loaded from the AWS API. This module turns those records, unchanged, into
 * SourceRecords (with provenance) and CandidateObservations so the engine can
 * deduplicate, score and rank them for human review.
 *
 * Rules:
 * - Missing values stay missing (null). Nothing is estimated or defaulted, so
 *   the engine lists the gap and lowers confidence.
 * - Provenance: the source is the supplier-feed batch that delivered the item
 *   (when it can be matched), retrieved-at is that batch's createdAt, or the
 *   candidate's updatedAt when no batch matches. Licence note is fixed:
 *   "supplier feed, internal use".
 * - Read-only. This module never approves, rejects, prices or publishes.
 */

import {
  isDiscoveryMarket,
  marketCurrency,
  SUPPLIER_STOCK_STATUSES,
  type CandidateObservation,
  type DiscoveryMarket,
  type RawMetricValue,
  type SourceRecord,
  type SupplierReliabilityEvidence,
  type SupplierStockStatus,
} from "./types";
import { canonicalJson, compareStrings, stableHash } from "./util";

/** The candidate record shape used by the existing admin discovery page. */
export type AdminDiscoveryCandidate = {
  id: string;
  externalProductId: string;
  supplierId: string;
  supplierName: string;
  supplierSku?: string | null;
  marketCode: string;
  name: string;
  category?: string | null;
  currency?: string | null;
  unitCost?: number | null;
  minimumOrderQuantity?: number | null;
  leadTimeDays?: number | null;
  stockStatus?: string | null;
  externalStockQuantity?: number | null;
  status: string;
  updatedAt?: string | null;
  qualityFlags?: string[] | null;
  approvedProductId?: string | null;
};

/** The supplier-feed batch shape returned by /api/admin/discovery/batches. */
export type AdminFeedBatch = {
  id: string;
  supplierId: string;
  supplierName?: string;
  marketCode?: string;
  sourceType?: string;
  sourceReference?: string | null;
  acceptedDetails?: Array<{ id?: string; externalProductId?: string | null; status?: string }> | null;
  createdAt: string;
};

/** The supplier shape returned by /api/admin/suppliers (only the fields used here). */
export type AdminSupplier = {
  id: string;
  name?: string;
  verificationStatus?: string | null;
};

export const ADMIN_CANDIDATE_LICENCE_NOTE = "supplier feed, internal use";
export const PENDING_ADMIN_STATUS = "pending_review";

export type AdminCandidateLink = {
  adminCandidateId: string;
  status: string;
  supplierName: string;
  supplierSku: string | null;
  externalProductId: string;
  market: DiscoveryMarket;
  batchId: string | null;
};

export type AdminCandidateRejection = { adminCandidateId: string; name: string; reasons: string[] };

export type AdminCandidateImport = {
  records: SourceRecord[];
  observations: CandidateObservation[];
  /** Observation id -> the admin candidate it came from. */
  links: Record<string, AdminCandidateLink>;
  /** Candidates the engine cannot use, with the reason. They are still reviewable on the existing page. */
  notImported: AdminCandidateRejection[];
};

function present(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Finds the most recent feed batch that accepted this candidate. Never guesses across suppliers. */
export function findSourceBatch(candidate: AdminDiscoveryCandidate, batches: AdminFeedBatch[]): AdminFeedBatch | null {
  const matches = batches.filter((batch) => {
    const details = Array.isArray(batch.acceptedDetails) ? batch.acceptedDetails : [];
    return details.some(
      (detail) =>
        (present(detail.id) && detail.id === candidate.id) ||
        (batch.supplierId === candidate.supplierId &&
          present(detail.externalProductId) &&
          detail.externalProductId === candidate.externalProductId),
    );
  });
  if (!matches.length) return null;
  return [...matches].sort((a, b) => compareStrings(b.createdAt, a.createdAt) || compareStrings(a.id, b.id))[0];
}

/** Maps admin candidates to engine records and observations. Pure: same input, same output. */
export function adminCandidatesToImport(
  candidates: AdminDiscoveryCandidate[],
  options: { batches?: AdminFeedBatch[] } = {},
): AdminCandidateImport {
  const batches = options.batches ?? [];
  const records: SourceRecord[] = [];
  const observations: CandidateObservation[] = [];
  const links: Record<string, AdminCandidateLink> = {};
  const notImported: AdminCandidateRejection[] = [];

  for (const candidate of [...candidates].sort((a, b) => compareStrings(String(a.id), String(b.id)))) {
    const reasons: string[] = [];
    if (!present(candidate.id)) reasons.push("Candidate has no id.");
    if (!present(candidate.name)) reasons.push("Candidate has no product name.");
    if (!present(candidate.externalProductId)) reasons.push("Candidate has no supplier product reference.");
    if (!present(candidate.supplierId)) reasons.push("Candidate has no supplier.");
    const market = candidate.marketCode;
    if (!isDiscoveryMarket(market)) reasons.push(`Market "${String(market)}" is not GB or NG.`);
    const currency = present(candidate.currency) ? candidate.currency.trim().toUpperCase() : null;
    if (isDiscoveryMarket(market) && currency !== null && currency !== marketCurrency(market)) {
      reasons.push(`Currency ${currency} does not match the ${market} market (${marketCurrency(market)}); no conversion is assumed.`);
    }
    if (reasons.length || !isDiscoveryMarket(market)) {
      notImported.push({ adminCandidateId: String(candidate.id ?? ""), name: String(candidate.name ?? ""), reasons });
      continue;
    }

    const batch = findSourceBatch(candidate, batches);
    const updatedAt = present(candidate.updatedAt) ? candidate.updatedAt : null;
    // Prefer the batch time: a later review action can change updatedAt without new supplier data.
    const retrievedAt = batch?.createdAt ?? updatedAt ?? "";
    const sourceRef = batch
      ? `supplier-feed-batch:${batch.id}` + (present(batch.sourceReference) ? ` (${batch.sourceReference})` : "")
      : `discovery-candidate:${candidate.id} (feed batch not found)`;
    const knownStock = SUPPLIER_STOCK_STATUSES.includes(candidate.stockStatus as SupplierStockStatus);
    const stockStatus: SupplierStockStatus = knownStock ? (candidate.stockStatus as SupplierStockStatus) : "unknown";

    // Raw values exactly as the admin API returned them; absent fields are left out, nulls kept.
    const raw: Record<string, unknown> = {
      adminCandidateId: candidate.id,
      externalProductId: candidate.externalProductId,
      supplierId: candidate.supplierId,
      supplierName: candidate.supplierName,
      supplierSku: candidate.supplierSku,
      marketCode: market,
      name: candidate.name,
      category: candidate.category,
      currency: candidate.currency,
      unitCost: candidate.unitCost,
      minimumOrderQuantity: candidate.minimumOrderQuantity,
      leadTimeDays: candidate.leadTimeDays,
      stockStatus: candidate.stockStatus,
      externalStockQuantity: candidate.externalStockQuantity,
      candidateStatus: candidate.status,
      updatedAt: candidate.updatedAt,
      qualityFlags: Array.isArray(candidate.qualityFlags) ? candidate.qualityFlags.join(",") : undefined,
      feedBatchId: batch?.id,
      feedBatchCreatedAt: batch?.createdAt,
    };
    const rawMetrics: Record<string, RawMetricValue> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (value === undefined) continue;
      rawMetrics[key] = value === null || typeof value === "number" || typeof value === "boolean" ? value : String(value);
    }

    const sourceName = `Supplier feed: ${present(candidate.supplierName) ? candidate.supplierName : candidate.supplierId}`;
    const record: SourceRecord = {
      recordKey: "src_" + stableHash(["admin-candidate", candidate.id, sourceRef, retrievedAt, canonicalJson(rawMetrics)].join("|")),
      sourceName,
      sourceKind: "supplier_feed",
      sourceRef,
      retrievedAt,
      licenceNote: ADMIN_CANDIDATE_LICENCE_NOTE,
      rawMetrics,
    };
    const observationId = "obs_" + stableHash(record.recordKey);
    records.push(record);
    observations.push({
      observationId,
      sourceRecordKey: record.recordKey,
      market,
      title: candidate.name.trim(),
      ...(present(candidate.category) ? { category: candidate.category.trim() } : {}),
      identifiers: {
        supplierId: candidate.supplierId,
        supplierRef: candidate.externalProductId,
        ...(present(candidate.supplierSku) ? { supplierSku: candidate.supplierSku } : {}),
      },
      offer: {
        supplierId: candidate.supplierId,
        supplierName: present(candidate.supplierName) ? candidate.supplierName : candidate.supplierId,
        currency: marketCurrency(market),
        unitCost: finiteOrNull(candidate.unitCost),
        minimumOrderQuantity: finiteOrNull(candidate.minimumOrderQuantity),
        leadTimeDays: finiteOrNull(candidate.leadTimeDays),
        stockStatus,
        externalStockQuantity: finiteOrNull(candidate.externalStockQuantity),
      },
    });
    links[observationId] = {
      adminCandidateId: candidate.id,
      status: String(candidate.status ?? ""),
      supplierName: present(candidate.supplierName) ? candidate.supplierName : candidate.supplierId,
      supplierSku: present(candidate.supplierSku) ? candidate.supplierSku : null,
      externalProductId: candidate.externalProductId,
      market,
      batchId: batch?.id ?? null,
    };
  }
  return { records, observations, links, notImported };
}

/**
 * Supplier verification evidence from the existing supplier list. Only the
 * three statuses the engine understands are used; anything else is left out,
 * so the engine reports verification as missing rather than guessing.
 */
export function adminSuppliersToEvidence(suppliers: AdminSupplier[]): SupplierReliabilityEvidence[] {
  return suppliers
    .filter((supplier) => present(supplier.id))
    .flatMap((supplier) => {
      const status = supplier.verificationStatus;
      return status === "verified" || status === "pending" || status === "unverified"
        ? [{ supplierId: supplier.id, verificationStatus: status }]
        : [];
    });
}
