/**
 * What a Printful order state means for Zayvi staff, and when to look again.
 * Pure: no network, no storage. Polling reads only; it never confirms or charges.
 */
export type StatusCategory = "waiting" | "in_progress" | "done" | "needs_staff";

export type StatusGuidance = {
  category: StatusCategory;
  /** Plain-English line shown to staff. */
  message: string;
  /** True while the order can still change, so it is worth checking again. */
  keepChecking: boolean;
};

const guidance: Record<string, StatusGuidance> = {
  draft: { category: "waiting", keepChecking: true, message: "Draft at Printful. It is not confirmed and nothing has been charged. Staff must approve confirming it separately." },
  pending: { category: "in_progress", keepChecking: true, message: "Confirmed at Printful and waiting to start production." },
  inprocess: { category: "in_progress", keepChecking: true, message: "In production at Printful." },
  partial: { category: "in_progress", keepChecking: true, message: "Part of the order has shipped. The rest is still being made or sent." },
  fulfilled: { category: "done", keepChecking: false, message: "Shipped. Tracking is shown below." },
  failed: { category: "needs_staff", keepChecking: false, message: "Printful rejected this order. Check the address and that each variant is still available, then tell the customer and decide whether to retry." },
  canceled: { category: "needs_staff", keepChecking: false, message: "Cancelled at Printful. Tell the customer and decide whether to refund or create a new order." },
  onhold: { category: "needs_staff", keepChecking: true, message: "On hold at Printful. Usually a payment, address or artwork problem. Open the order at Printful to see why." },
};

export function guidanceForState(state: string | null): StatusGuidance {
  if (!state) return { category: "waiting", keepChecking: false, message: "No Printful order yet." };
  return guidance[state] ?? { category: "needs_staff", keepChecking: true, message: `Printful reported an unrecognised state "${state.slice(0, 30)}". Check the order at Printful.` };
}

const MINUTE = 60_000;
/** Exponential back-off: 15 min, 30, 1 h, 2 h, 4 h, then every 6 h. */
export function checkDelayMs(consecutiveUnchangedChecks: number): number {
  const steps = [15, 30, 60, 120, 240, 360];
  const n = Number.isFinite(consecutiveUnchangedChecks) ? Math.max(0, Math.floor(consecutiveUnchangedChecks)) : 0;
  return steps[Math.min(n, steps.length - 1)] * MINUTE;
}

/** Whether a scheduled run should look at this order now. */
export function isDueForCheck(input: { state: string | null; checkedAt: string | null; unchangedChecks: number; now: Date }): boolean {
  if (!guidanceForState(input.state).keepChecking) return false;
  if (!input.checkedAt) return true;
  const last = Date.parse(input.checkedAt);
  if (!Number.isFinite(last)) return true;
  return input.now.getTime() - last >= checkDelayMs(input.unchangedChecks);
}
