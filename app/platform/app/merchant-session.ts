import { cookies, headers } from "next/headers";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import { MERCHANT_SESSION_COOKIE } from "@/lib/owner-auth-http";

export async function getMerchantPreviewSession() {
  const runtime = getMerchantPreviewRuntime();
  if (!runtime || (await headers()).get("host") !== new URL(merchantPreviewOrigin).host) return null;
  const sessions = (await cookies()).getAll(MERCHANT_SESSION_COOKIE);
  return { runtime, token: sessions.length === 1 ? sessions[0].value : undefined };
}
