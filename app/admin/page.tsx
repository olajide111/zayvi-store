import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminSignIn from "@/components/admin/AdminSignIn";
import { adminSignInDestination } from "@/lib/admin-sign-in";
import { canUseCommerceAdmin, legacyAdminSignInEnabled } from "@/lib/admin-auth";
import { readAdminStaffConfig, readAdminStaffSession } from "@/lib/admin-staff";

export const metadata: Metadata = { title: "Platform Admin sign-in | Zayvi" };

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ next?: string | string[]; order_id?: string | string[]; staff?: string | string[] }>;
}) {
  const { next, order_id, staff } = await searchParams;
  // `next` is an allow-listed keyword only, never a URL (no open redirect).
  const destination = adminSignInDestination(next, order_id);
  const jar = await cookies();
  if (canUseCommerceAdmin(jar)) redirect(destination);
  if (readAdminStaffSession(jar)) redirect("/admin/staff");

  return <AdminSignIn destination={destination} staffEnabled={Boolean(readAdminStaffConfig())}
    legacyEnabled={legacyAdminSignInEnabled()} staffFailed={staff === "failed"} />;
}
