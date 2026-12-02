import "server-only";

import { createHash } from "node:crypto";
import { merchantPreviewOrigin } from "./merchant-preview-connection";
import type { getMerchantPreviewSession } from "@/app/platform/app/merchant-session";

export function squareSandboxConfigured() {
  return process.env.VERCEL_ENV === "preview" &&
    process.env.SQUARE_MODE === "sandbox" &&
    Boolean(process.env.SQUARE_SANDBOX_ACCESS_TOKEN && process.env.SQUARE_SANDBOX_LOCATION_ID);
}

export async function readSquareQuote(session: NonNullable<Awaited<ReturnType<typeof getMerchantPreviewSession>>>, token: string) {
  const [product, delivery, store] = await Promise.all([
    session.runtime.firstProduct.read(token), session.runtime.delivery.read(token), session.runtime.readStore(token),
  ]);
  if (product?.market !== "GB" || delivery?.market !== "GB" || !delivery.settings || !store) return null;
  const price = Math.round(Number(product.price) * 100);
  const shipping = Math.round(Number(delivery.settings.fee) * 100);
  const total = price + shipping;
  if (!Number.isSafeInteger(total) || price <= 0 || shipping < 0) return null;
  return { storeId: store.id, product: product.name, area: delivery.settings.area, price, shipping, total,
    revision: delivery.settings.revision };
}

export async function createSquareSandboxLink(quote: NonNullable<Awaited<ReturnType<typeof readSquareQuote>>>) {
  if (!squareSandboxConfigured()) throw new Error("Square sandbox unavailable.");
  const key = createHash("sha256").update(JSON.stringify(quote)).digest("hex").slice(0, 40);
  const response = await fetch("https://connect.squareupsandbox.com/v2/online-checkout/payment-links", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.SQUARE_SANDBOX_ACCESS_TOKEN}`,
      "Square-Version": "2026-09-16",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      idempotency_key: key,
      quick_pay: {
        name: "Zayvi test order · " + quote.product,
        price_money: { amount: quote.total, currency: "GBP" },
        location_id: process.env.SQUARE_SANDBOX_LOCATION_ID,
      },
      checkout_options: { redirect_url: new URL("/platform/app/workspace/checkout?squareReturned=1", merchantPreviewOrigin).href },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Square did not create the checkout.");
  const data = await response.json();
  const url = new URL(data.payment_link?.url);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      url.hostname !== "sandbox.square.link") {
    throw new Error("Square returned an unexpected checkout URL.");
  }
  return url.href;
}
