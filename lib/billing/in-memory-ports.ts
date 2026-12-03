/**
 * IN-MEMORY PORTS FOR TESTS ONLY.
 *
 * These keep data in process memory, lose it on restart and are not shared
 * between server instances. Never wire them into a route handler or Lambda.
 * Production needs database-backed adapters (see docs/team-two/billing.md).
 */

import type { BillingEventLedger, BillingSignatureVerifier, LedgerEntry, SubscriptionRepository } from "./webhooks";
import type { Subscription } from "./subscription";

export class InMemoryBillingEventLedger implements BillingEventLedger {
  private readonly entries = new Map<string, LedgerEntry>();

  async find(provider: string, eventId: string): Promise<LedgerEntry | null> {
    return this.entries.get(`${provider}\u0000${eventId}`) ?? null;
  }

  async record(entry: LedgerEntry): Promise<boolean> {
    const key = `${entry.provider}\u0000${entry.eventId}`;
    if (this.entries.has(key)) return false;
    this.entries.set(key, Object.freeze({ ...entry }));
    return true;
  }

  all(): LedgerEntry[] {
    return [...this.entries.values()];
  }

  clear(): void {
    this.entries.clear();
  }
}

export class InMemorySubscriptionRepository implements SubscriptionRepository {
  private readonly byId = new Map<string, Subscription>();
  /** When set, the next save reports a version conflict (to test retries). */
  failNextSave = false;

  constructor(initial: readonly Subscription[] = []) {
    for (const subscription of initial) this.byId.set(subscription.subscriptionId, subscription);
  }

  async findByProviderRef(provider: string, ref: string): Promise<Subscription | null> {
    for (const subscription of this.byId.values()) {
      if (subscription.provider?.name === provider && subscription.provider.subscriptionRef === ref) return subscription;
    }
    return null;
  }

  async save(next: Subscription, expectedVersion: number): Promise<boolean> {
    if (this.failNextSave) {
      this.failNextSave = false;
      return false;
    }
    const current = this.byId.get(next.subscriptionId);
    if (!current || current.version !== expectedVersion || current.tenantId !== next.tenantId) return false;
    this.byId.set(next.subscriptionId, next);
    return true;
  }

  get(subscriptionId: string): Subscription | undefined {
    return this.byId.get(subscriptionId);
  }
}

/** Accepts only the exact header value given. For tests; real providers need HMAC/asymmetric verification. */
export function fixedTokenVerifier(header: string, expected: string): BillingSignatureVerifier {
  return {
    verify: ({ headers }) => typeof headers[header] === "string" && headers[header] === expected,
  };
}
