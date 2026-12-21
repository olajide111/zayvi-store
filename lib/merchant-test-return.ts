export const testReturnSteps = ["dispatch", "deliver", "request", "approve", "receive", "refund"] as const;
export type TestReturnStep = typeof testReturnSteps[number];
export type TestReturnProgress = { step: TestReturnStep; updatedAt: string; refundId?: string; restockedAt?: string; events?: Partial<Record<TestReturnStep, string>> };

export const testReturnLabels: Record<TestReturnStep, string> = {
  dispatch: "Dispatch simulated",
  deliver: "Delivery simulated",
  request: "Test return requested",
  approve: "Test return approved",
  receive: "Test return received",
  refund: "Test refund reconciled",
};

export function testOrderReference(value: unknown): value is string {
  return typeof value === "string" &&
    /^(?:SQ-TEST-[a-f0-9]{32}|zayvi-test-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(value);
}

export function testReturnStep(value: unknown): value is TestReturnStep {
  return testReturnSteps.some(step => step === value);
}

export function parseTestReturnProgress(value: unknown): TestReturnProgress | null {
  if (!value || typeof value !== "object") return null;
  const { step, updatedAt, refundId, restockedAt, events } = value as Record<string, unknown>;
  if (!testReturnStep(step) || typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt)) ||
      (refundId !== undefined && (step !== "refund" || !testProviderReference(refundId))) ||
      (restockedAt !== undefined && (step !== "refund" || typeof restockedAt !== "string" || !Number.isFinite(Date.parse(restockedAt))))) return null;
  const timestamps: Partial<Record<TestReturnStep, string>> = {};
  if (events && typeof events === "object") {
    for (const name of testReturnSteps.slice(0, testReturnSteps.indexOf(step) + 1)) {
      const at = (events as Record<string, unknown>)[name];
      if (typeof at === "string" && Number.isFinite(Date.parse(at))) timestamps[name] = at;
    }
  }
  return { step, updatedAt, ...(Object.keys(timestamps).length ? { events: timestamps } : {}),
    ...(typeof refundId === "string" ? { refundId } : {}), ...(typeof restockedAt === "string" ? { restockedAt } : {}) };
}

export function testProviderReference(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_.:-]{1,192}$/.test(value);
}

export type TestRefundTarget = {
  reference: string;
  paymentId: string;
  amountMinor: number;
} & ({ provider: "square"; squareOrderId: string } | { provider: "kredal"; connectionId: string });

export type TestReturnCommand =
  | { reference: string; action: Exclude<TestReturnStep, "refund"> | "read-refund" | "restock" }
  | { reference: string; action: "record-refund"; amountMinor: number; refundId?: string };

export function parseTestReturnCommand(value: unknown): TestReturnCommand | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { reference, action, amountMinor, refundId } = value as Record<string, unknown>;
  if (!testOrderReference(reference)) return null;
  if (action === "record-refund") {
    if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 ||
        (refundId !== undefined && !testProviderReference(refundId))) return null;
    return { reference, action, amountMinor, ...(typeof refundId === "string" ? { refundId } : {}) };
  }
  if (action === "read-refund" || action === "restock" || (testReturnStep(action) && action !== "refund")) return { reference, action };
  return null;
}

export function parseTestRefundTarget(value: unknown): TestRefundTarget | null {
  if (!value || typeof value !== "object") return null;
  const { reference, paymentId, amountMinor, provider, squareOrderId, connectionId } = value as Record<string, unknown>;
  if (!testOrderReference(reference) || !testProviderReference(paymentId) || typeof amountMinor !== "number" ||
      !Number.isSafeInteger(amountMinor) || amountMinor <= 0) return null;
  if (provider === "square" && reference.startsWith("SQ-TEST-") && testProviderReference(squareOrderId)) {
    return { reference, paymentId, amountMinor, provider, squareOrderId };
  }
  if (provider === "kredal" && reference.startsWith("zayvi-test-") &&
      typeof connectionId === "string" && /^kc_[A-Za-z0-9_.:-]{1,180}$/.test(connectionId)) {
    return { reference, paymentId, amountMinor, provider, connectionId };
  }
  return null;
}
