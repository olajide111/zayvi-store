import { HAMMY_VARIANT_MAP, mappingBySku } from "@/lib/hammy-fulfilment-map";
import type { PrintfulDraftInput, PrintfulOrderStatus, PrintfulOrderView } from "@/lib/printful/printful";

export type ReservedAllocation = {
  externalKey: string;
  printfulOrderId: number | null;
  state: string | null;
  leaseHeld: boolean;
  order: { customerName: string; customerEmail: string; deliveryAddress: { line1?: string; line2?: string; city?: string; region?: string; postcode?: string; countryCode?: string } | null };
  /** `sku` is the order line's product-level SKU (the Hammy product id) or a full variant SKU; colour and size come from the line's selected options. */
  item: { sku: string | null; quantity: number; selectedOptions?: { color?: string; size?: string } | null };
};

export class AllocationDraftError extends Error {
  constructor(message: string, readonly statusCode: number) { super(message); }
}

/** Builds the draft from the saved paid order. UK only; the SKU must be in the verified mapping. */
export function buildAllocationDraftInput(reserved: ReservedAllocation): PrintfulDraftInput {
  const { sku, selectedOptions } = reserved.item;
  const mapping = !sku ? undefined : mappingBySku(sku) ??
    HAMMY_VARIANT_MAP.find(item => item.productId === sku && item.colour === selectedOptions?.color && item.size === selectedOptions?.size);
  if (!mapping) throw new AllocationDraftError("This item is not in the Hammy Printful mapping, so no draft was created.", 422);
  if (mapping.markets.GB === "off") throw new AllocationDraftError("This variant is not enabled for the UK.", 422);
  const address = reserved.order.deliveryAddress;
  if (address?.countryCode !== "GB") throw new AllocationDraftError("Only UK delivery addresses can be sent to Printful for now.", 422);
  if (!address.line1 || !address.city || !address.postcode) throw new AllocationDraftError("The delivery address is incomplete, so no draft was created.", 422);
  return {
    externalId: reserved.externalKey,
    recipient: {
      name: reserved.order.customerName, address1: address.line1, ...(address.line2 ? { address2: address.line2 } : {}),
      city: address.city, countryCode: "GB", zip: address.postcode, email: reserved.order.customerEmail,
    },
    items: [{ variantId: mapping.printfulVariantId, quantity: reserved.item.quantity, fileUrl: mapping.artworkUrl, placement: mapping.placement }],
  };
}

export function assertPrintfulDraftReference(order: PrintfulOrderView, orderNumber: string) {
  if (order.status !== "draft" || order.externalId !== orderNumber) {
    throw new AllocationDraftError("Printful must show an unsubmitted draft with this Zayvi order reference.", 409);
  }
}

export function assertPrintfulDraftItem(order: PrintfulOrderView, allocation: ReservedAllocation) {
  const [expected] = buildAllocationDraftInput(allocation).items;
  const [item] = order.items;
  if (order.items.length !== 1 || item.variantId !== expected.variantId || item.quantity !== expected.quantity ||
      !item.files.some(file => file.type === expected.placement && file.status === "ok")) {
    throw new AllocationDraftError("The Printful draft variant, quantity or print area does not match this allocation.", 409);
  }
}

export type DraftDeps = {
  reserve(): Promise<ReservedAllocation>;
  lookup(externalKey: string): Promise<PrintfulOrderStatus | null>;
  create(input: PrintfulDraftInput): Promise<{ printfulOrderId: number; status: string }>;
  attach(printfulOrderId: number, state: string): Promise<unknown>;
  recordFailure(message: string): Promise<unknown>;
};

export type DraftOutcome = { printfulOrderId: number; state: string; how: "created" | "already-linked" | "found-existing" | "recovered-after-error" };

/**
 * Staff action on a paid order. Creates at most one Printful DRAFT per allocation:
 * reserve the key first, look the order up by that key before creating, and after any error look it up again
 * (Printful may have accepted the request even though the reply was lost) and attach what exists.
 * Never confirms or charges; confirmation is a separate staff action.
 */
export async function ensurePrintfulDraft(deps: DraftDeps): Promise<DraftOutcome> {
  const reserved = await deps.reserve();
  if (reserved.printfulOrderId !== null) return { printfulOrderId: reserved.printfulOrderId, state: reserved.state ?? "draft", how: "already-linked" };
  if (reserved.leaseHeld) throw new AllocationDraftError("Another staff action is creating this draft right now. Refresh in a moment.", 409);

  const input = buildAllocationDraftInput(reserved);
  let existing: PrintfulOrderStatus | null;
  try {
    existing = await deps.lookup(reserved.externalKey);
  } catch {
    await deps.recordFailure("Could not check Printful for an existing draft, so nothing was created. Try again.");
    throw new AllocationDraftError("Could not check Printful for an existing draft, so nothing was created. Try again.", 502);
  }
  if (existing) {
    await deps.attach(existing.id, existing.state);
    return { printfulOrderId: existing.id, state: existing.state, how: "found-existing" };
  }

  try {
    const created = await deps.create(input);
    await deps.attach(created.printfulOrderId, created.status || "draft");
    return { printfulOrderId: created.printfulOrderId, state: created.status || "draft", how: "created" };
  } catch {
    let recovered: PrintfulOrderStatus | null = null;
    try { recovered = await deps.lookup(reserved.externalKey); } catch { /* still unknown */ }
    if (recovered) {
      await deps.attach(recovered.id, recovered.state);
      return { printfulOrderId: recovered.id, state: recovered.state, how: "recovered-after-error" };
    }
    await deps.recordFailure("Printful did not confirm the draft. Nothing was charged. Press Create draft again to retry safely.");
    throw new AllocationDraftError("Printful did not confirm the draft. Nothing was charged. Press Create draft again to retry safely.", 502);
  }
}
