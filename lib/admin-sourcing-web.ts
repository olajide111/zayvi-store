import "server-only";

import { cookies } from "next/headers";
import { callZayviAwsApi } from "./aws-api";
import { canReviewSellerSourcing, readAdminStaffSession } from "./admin-staff";
import { getMerchantPreviewRuntime } from "./merchant-preview-runtime-config";

export async function getStaffSourcing() {
  const staff = readAdminStaffSession(await cookies());
  if (!staff || !canReviewSellerSourcing(staff.role)) return null;
  const runtime = getMerchantPreviewRuntime();
  return runtime ? { staff, run: runtime.staffSourcing } : null;
}

export async function readSourcingCandidates() {
  const result = await callZayviAwsApi("/discovery-candidates?status=all");
  const data = result.data as { candidates?: Array<Record<string, unknown>> } | null;
  if (!result.ok || !Array.isArray(data?.candidates)) return null;
  return data.candidates.flatMap(candidate => {
    if (typeof candidate.id !== "string" || typeof candidate.name !== "string" ||
      typeof candidate.supplierName !== "string" || (candidate.marketCode !== "GB" && candidate.marketCode !== "NG") ||
      (candidate.status !== "approved" && candidate.status !== "pending_review") ||
      candidate.stockStatus === "out_of_stock") return [];
    return [{
      id: candidate.id, name: candidate.name, supplier: candidate.supplierName,
      category: typeof candidate.category === "string" ? candidate.category : "",
      market: candidate.marketCode, stock: String(candidate.stockStatus ?? "unknown"),
    }];
  });
}
