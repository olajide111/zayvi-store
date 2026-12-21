import { createHash } from "node:crypto";

export function merchantSquareOrderIdentity(squareOrderId: string) {
  const digest = createHash("sha256").update(squareOrderId).digest("hex");
  return { orderKey: "merchant-square:" + digest, orderNumber: "SQ-TEST-" + digest.slice(0, 32) };
}
