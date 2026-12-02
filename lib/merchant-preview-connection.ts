import { isIP } from "node:net";

export const merchantPreviewOrigin = "https://preview.zayvi.store";

export function isMerchantPreviewRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.VERCEL === "1" && env.VERCEL_ENV === "preview" &&
    new URL(request.url).origin === merchantPreviewOrigin;
}

/** Use the Vercel ingress value only on the canonical merchant Preview host. */
export async function identifyMerchantPreviewConnection(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  if (!isMerchantPreviewRequest(request, env)) return null;

  const address = request.headers.get("x-vercel-forwarded-for");
  if (!address || address.includes("%")) return null;

  const family = isIP(address);
  if (family === 4) return address;
  if (family === 6) return new URL(`http://[${address}]`).hostname.slice(1, -1);
  return null;
}

export function squareSandboxConfigured(env: Record<string, string | undefined> = process.env) {
  return env.VERCEL_ENV === "preview" && env.SQUARE_MODE === "sandbox" &&
    Boolean(env.SQUARE_SANDBOX_ACCESS_TOKEN && env.SQUARE_SANDBOX_LOCATION_ID);
}
