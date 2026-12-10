import type { FeedItem } from "./cj";

/** Checks what the admin typed for a CJ search or import. Pure, so it can be tested without a server. */

export type ReviewedCjItem = Pick<FeedItem, "externalProductId" | "originalUnitCost">;

export type CjRequest = {
  mode: "preview" | "import";
  keyword: string;
  page: number;
  size: number;
  market: "GB" | "NG";
  usdRate: number;
  supplierId: string | null;
  reviewedItems: ReviewedCjItem[];
  trendingOnly: boolean;
  mostListedFirst: boolean;
  stockedInMarket: boolean;
};

export type CjRequestResult = { ok: true; value: CjRequest } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function whole(value: unknown, fallback: number, min: number, max: number): number | null {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

export function parseCjRequest(body: unknown): CjRequestResult {
  if (!body || typeof body !== "object") return { ok: false, error: "Send the search details as JSON." };
  const input = body as Record<string, unknown>;

  const mode = input.mode === "import" ? "import" : input.mode === "preview" ? "preview" : null;
  if (!mode) return { ok: false, error: "Choose preview or import." };

  const market = input.market === "GB" || input.market === "NG" ? input.market : null;
  if (!market) return { ok: false, error: "Choose the UK or Nigeria market." };

  const usdRate = Number(input.usdRate);
  if (!Number.isFinite(usdRate) || usdRate <= 0 || usdRate > 100000) {
    return { ok: false, error: "Type today's exchange rate for one US dollar. It must be more than 0." };
  }

  const keyword = typeof input.keyword === "string" ? input.keyword.trim() : "";
  if (keyword.length > 200) return { ok: false, error: "The search words are too long (200 characters at most)." };

  const page = whole(input.page, 1, 1, 1000);
  const size = whole(input.size, 20, 1, 100);
  if (page === null) return { ok: false, error: "Page must be a whole number from 1 to 1000." };
  if (size === null) return { ok: false, error: "Results per page must be a whole number from 1 to 100." };

  let supplierId: string | null = null;
  const reviewedItems: ReviewedCjItem[] = [];
  if (mode === "import") {
    if (typeof input.supplierId !== "string" || !UUID.test(input.supplierId)) {
      return { ok: false, error: "Choose the verified supplier these products belong to." };
    }
    supplierId = input.supplierId;
    if (!Array.isArray(input.reviewedItems) || input.reviewedItems.length < 1 || input.reviewedItems.length > size) {
      return { ok: false, error: "Preview CJ products and select which ones to send for review." };
    }
    const seen = new Set<string>();
    for (const item of input.reviewedItems) {
      const id = typeof item?.externalProductId === "string" ? item.externalProductId.trim() : "";
      const cost = item?.originalUnitCost;
      if (!id || id.length > 200 || seen.has(id) || typeof cost !== "number" || !Number.isFinite(cost) || cost < 0) {
        return { ok: false, error: "The selected CJ products are invalid. Run a fresh preview." };
      }
      seen.add(id);
      reviewedItems.push({ externalProductId: id, originalUnitCost: cost });
    }
  }

  return {
    ok: true,
    value: {
      mode,
      keyword,
      page,
      size,
      market,
      usdRate,
      supplierId,
      reviewedItems,
      trendingOnly: input.trendingOnly === true,
      mostListedFirst: input.mostListedFirst === true,
      stockedInMarket: input.stockedInMarket === true,
    },
  };
}

export function matchReviewedCjItems<T extends ReviewedCjItem>(reviewed: ReviewedCjItem[], current: T[]): T[] | null {
  const byId = new Map(current.map(item => [item.externalProductId, item]));
  const matched: T[] = [];
  for (const selection of reviewed) {
    const item = byId.get(selection.externalProductId);
    if (!item || item.originalUnitCost !== selection.originalUnitCost) return null;
    matched.push(item);
  }
  return matched;
}
