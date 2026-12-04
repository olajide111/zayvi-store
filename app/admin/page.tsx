import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminSignIn from "@/components/admin/AdminSignIn";
import { adminSignInDestination } from "@/lib/admin-sign-in";
import { ADMIN_COOKIE, isAdminSessionCookieValid } from "@/lib/admin-auth";

export const metadata: Metadata = { title: "Admin sign in | Zayvi Store" };

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ next?: string | string[]; order_id?: string | string[] }>;
}) {
  const { next, order_id } = await searchParams;
  // `next` is an allow-listed keyword only, never a URL (no open redirect).
  const destination = adminSignInDestination(next, order_id);
  const sessions = (await cookies()).getAll(ADMIN_COOKIE);

  if (sessions.length === 1 && isAdminSessionCookieValid(sessions[0].value)) redirect(destination);

  return <AdminSignIn destination={destination} />;
}
