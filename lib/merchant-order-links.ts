import { testOrderReference } from "./merchant-test-return";

export const merchantOrdersPath = "/platform/app/workspace/orders";
export const testOrderTrackingPath = "/platform/app/track-test-order";

export function merchantOrderReference(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(value);
}

export function merchantOrderHref(reference: string) {
  return merchantOrdersPath + "/" + encodeURIComponent(reference);
}

export function testOrderTrackingHref(reference: string) {
  return testOrderReference(reference) ? testOrderTrackingPath + "/" + reference : undefined;
}
