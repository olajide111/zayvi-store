import { createHash } from "node:crypto";

/** Fixed namespace so every environment derives the same Hammy product UUIDs. Not a secret. */
const HAMMY_NAMESPACE = "6f1b7a52-3c1e-4d57-9b0e-2a8c5d1f4e90";

/** UUID v5 (name-based, SHA-1) of a Hammy product id. Lets the storefront and the backend agree without a lookup. */
export function hammyCatalogueUuid(productId: string): string {
  const ns = Buffer.from(HAMMY_NAMESPACE.replaceAll("-", ""), "hex");
  const hash = createHash("sha1").update(ns).update(productId, "utf8").digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
