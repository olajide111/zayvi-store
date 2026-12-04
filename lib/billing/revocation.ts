/**
 * Downgrade / revocation policy as pure functions.
 *
 * Policy (placeholder durations, owner sign-off required):
 * 1. When a seller loses an entitlement their live store uses (downgrade from
 *    a premium plan, payment grace, or plan expiry), the live store keeps
 *    rendering its current published design for `storeGraceDays`.
 * 2. During that time, new saves/publishes that need the lost entitlement
 *    are blocked (see canSaveThemeDraft / canPublish).
 * 3. When the store grace ends, Zayvi prepares a NEW draft on a free theme,
 *    copying the seller's brand name, headline, fonts, palette, motion and
 *    colours. It is marked for seller review; it is not auto-published.
 *    While the seller reviews, a plan that is still active renders the
 *    published content with the free fallback theme.
 * 4. Nothing is deleted: existing drafts, versions, products, orders and
 *    the audit trail are kept, so upgrading again restores the premium design.
 */

import { canRender, type BillingSubject, type PublishedRelease } from "./entitlements";
import type { ThemeTierResolver } from "./theme-tiers";
import { validateThemeDraft } from "../theme-draft";

export type RevocationPlan =
  | Readonly<{ action: "none" }>
  | Readonly<{ action: "keep-live"; until: string; notice: string }>
  | Readonly<{ action: "prepare-free-draft"; fallbackThemeId: string; notice: string }>
  | Readonly<{ action: "pause-storefront"; notice: string }>;

/** Decide what should happen to a tenant's published store right now. Never returns a delete. */
export function planStoreAfterEntitlementChange(
  subject: BillingSubject,
  release: PublishedRelease,
  tiers: ThemeTierResolver,
): RevocationPlan {
  const render = canRender(subject, release, tiers);
  switch (render.mode) {
    case "published":
      return Object.freeze({ action: "none" });
    case "published-in-grace":
      return Object.freeze({
        action: "keep-live",
        until: render.until,
        notice: `Your store stays live with its current design until ${render.until}. ${render.message} New changes that need your previous plan are paused. Nothing has been deleted.`,
      });
    case "free-fallback":
      return Object.freeze({
        action: "prepare-free-draft",
        fallbackThemeId: render.fallbackThemeId,
        notice: "Your previous design is no longer included in your plan. We have prepared a draft on a free theme with your brand details for you to review and publish. Your previous design and all products are kept, and come back if you upgrade.",
      });
    case "unavailable":
      return Object.freeze({
        action: "pause-storefront",
        notice: `${render.message} Your storefront is paused. Your products, designs and orders are kept and nothing has been deleted.`,
      });
  }
}

export type StudioDraftConfig = Readonly<{
  kind: "studio-draft";
  themeId: string;
  draft: Readonly<Record<string, unknown>>;
}>;

export type FreeReplacementDraft =
  | Readonly<{
      ok: true;
      sourceThemeId: string;
      themeId: string;
      draft: Readonly<Record<string, unknown>>;
      requiresMerchantReview: true;
      keptCustomColours: boolean;
    }>
  | Readonly<{ ok: false; message: string }>;

/**
 * Build the replacement draft content (not saved, not published). The source
 * config object is never modified. Custom colours are kept when they still
 * pass the studio's contrast rules; otherwise the free theme's own palette is used.
 */
export function buildFreeReplacementDraft(
  source: StudioDraftConfig,
  fallbackThemeId: string,
  tiers: ThemeTierResolver,
): FreeReplacementDraft {
  if (tiers(fallbackThemeId) !== "standard") return Object.freeze({ ok: false, message: "The fallback theme must be a standard (free) theme." });
  if (!source || source.kind !== "studio-draft" || !source.draft || typeof source.draft !== "object") {
    return Object.freeze({ ok: false, message: "The published design could not be read." });
  }
  const copy = { ...source.draft };
  try {
    const valid = validateThemeDraft({ themeId: fallbackThemeId, draft: copy, baseVersion: 0 });
    return Object.freeze({ ok: true, sourceThemeId: source.themeId, themeId: valid.theme.id, draft: Object.freeze({ ...valid.config.draft }), requiresMerchantReview: true, keptCustomColours: copy.palette === "custom" });
  } catch {
    try {
      const valid = validateThemeDraft({ themeId: fallbackThemeId, draft: { ...copy, palette: "theme" }, baseVersion: 0 });
      return Object.freeze({ ok: true, sourceThemeId: source.themeId, themeId: valid.theme.id, draft: Object.freeze({ ...valid.config.draft }), requiresMerchantReview: true, keptCustomColours: false });
    } catch {
      return Object.freeze({ ok: false, message: "The published design could not be copied to a free theme automatically. Ask the seller to choose a free theme." });
    }
  }
}
