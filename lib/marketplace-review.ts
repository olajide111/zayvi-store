export const marketplaceReviewStates = {
  submitted: "Awaiting review",
  approved: "Approved",
  rejected: "Changes requested",
  published: "Published in Preview",
  withdrawn: "Withdrawn",
} as const;

export type ReviewState = keyof typeof marketplaceReviewStates;
export type Marketplace = "GB" | "NG";
export type ListingSnapshot = {
  name: string;
  description: string;
  category: string;
  price: string;
  market: Marketplace;
  channel: "marketplace" | "both";
};
export type MarketplaceReview = {
  draftId: string;
  revision: string;
  state: ReviewState;
  note: string | null;
  snapshot: ListingSnapshot;
  current: boolean;
};
export type PublishedOlaListing = Omit<ListingSnapshot, "channel"> & { id: string };

export function marketplaceId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
}

export function isOlaMarketplaceStore(name: unknown) {
  return typeof name === "string" && name.trim().toLowerCase() === "ola";
}

export function marketplacePrice(price: string, market: Marketplace) {
  return new Intl.NumberFormat(market === "GB" ? "en-GB" : "en-NG", {
    style: "currency", currency: market === "GB" ? "GBP" : "NGN",
  }).format(Number(price));
}

export type SellerMarketplaceCommand = { action: "submit" | "withdraw"; id: string; revision: string | null };
export function sellerMarketplaceCommand(value: unknown): SellerMarketplaceCommand | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if ((input.action !== "submit" && input.action !== "withdraw") || !marketplaceId(input.id) ||
      !(input.revision === null || marketplaceId(input.revision)) || (input.action === "withdraw" && !input.revision)) return null;
  return { action: input.action, id: input.id, revision: input.revision };
}

export type StaffMarketplaceCommand = { action: "list" } |
  { action: "approve" | "reject" | "publish" | "withdraw"; id: string; revision: string; note: string };
export function staffMarketplaceCommand(value: unknown): StaffMarketplaceCommand | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.action === "list") return { action: "list" };
  if ((input.action !== "approve" && input.action !== "reject" && input.action !== "publish" && input.action !== "withdraw") ||
      !marketplaceId(input.id) || !marketplaceId(input.revision) || typeof input.note !== "string" ||
      input.note.length > 500 || input.note.includes("\0") || (input.action === "reject" && !input.note.trim())) return null;
  return { action: input.action, id: input.id, revision: input.revision, note: input.note.trim() };
}
