import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { findPrintfulSupplier, hammyPrintfulOfferBodies } from "@/lib/hammy-test-checkout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
type Supplier = { id: string; supplierCode?: string | null; name?: string | null; website?: string | null; marketCode?: string | null; status?: string | null; verificationStatus?: string | null };

async function printful() {
  const list = await callZayviAwsApi("/suppliers");
  if (!list.ok) return { error: "Could not read suppliers.", status: list.status || 502 } as const;
  const suppliers = ((list.data as { suppliers?: Supplier[] } | null)?.suppliers ?? []);
  const supplier = findPrintfulSupplier(suppliers);
  return supplier ? { supplier } as const : { error: "Printful is not on the Suppliers page yet.", status: 404 } as const;
}

/** Readiness for the allocation planner: is Printful verified for the UK, and does each Hammy product have an offer? Read-only. */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const found = await printful();
  if ("error" in found) return noStore({ error: found.error }, found.status);
  const offers = await callZayviAwsApi("/supplier-offers?supplierId=" + encodeURIComponent(found.supplier.id));
  if (!offers.ok) return noStore({ error: "Could not read Hammy’s Printful offers." }, offers.status || 502);
  const have = new Set(((offers.data as { offers?: { productId?: string; status?: string }[] } | null)?.offers ?? []).filter((o) => o.status === "active").map((o) => o.productId));
  const wanted = hammyPrintfulOfferBodies(found.supplier.id);
  return noStore({
    supplier: { id: found.supplier.id, name: found.supplier.name, marketCode: found.supplier.marketCode, status: found.supplier.status, verificationStatus: found.supplier.verificationStatus },
    ready: found.supplier.verificationStatus === "verified" && found.supplier.marketCode === "GB" && wanted.every((w) => have.has(w.productId)),
    products: wanted.map((w) => ({ productId: w.supplierSku, hasOffer: have.has(w.productId), unitCost: w.unitCost })),
  });
}

/** Staff action: record one Printful offer for each Hammy product (UK, GBP). It does not verify the supplier and orders nothing. */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  if (process.env.VERCEL_ENV === "production") return noStore({ error: "Not available in production." }, 503);
  const found = await printful();
  if ("error" in found) return noStore({ error: found.error }, found.status);
  if (found.supplier.marketCode !== "GB") return noStore({ error: "The Printful supplier record is not a UK supplier." }, 409);
  const saved: string[] = [];
  for (const body of hammyPrintfulOfferBodies(found.supplier.id)) {
    const result = await callZayviAwsApi("/supplier-offers", { method: "POST", body });
    if (!result.ok) return noStore({ error: "Could not save every Printful offer.", saved }, result.status || 502);
    saved.push(body.supplierSku);
  }
  return noStore({ saved });
}
