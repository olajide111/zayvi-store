"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createKredalStoreConnection, getKredalStoreConnection } from "@/lib/kredal-pay";
import { parseMerchantKredalConnection } from "@/lib/merchant-kredal-connection";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function updateTestConnection(_state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  if (process.env.KREDAL_MODE !== "test" || !process.env.KREDAL_PLATFORM_KEY) {
    return { error: "Kredal Pay test mode is unavailable in this Preview." };
  }

  const intent = form.get("intent");
  if (intent !== "connect" && intent !== "refresh") return { error: "Choose a connection action." };
  try {
    const current = await session.runtime.kredal.read(session.token);
    if (!current.ready) return { error: "Save delivery settings for Nigeria before connecting Kredal Pay." };

    if (intent === "connect") {
      if (!current.connection) {
        const store = await session.runtime.readStore(session.token);
        const provider = await createKredalStoreConnection({
          sellerRef: store.id, sellerName: store.name, idempotencyKey: "zayvi-test-connection-" + store.id,
        });
        // New stores must complete approval before using the connection.
        const connection = parseMerchantKredalConnection({
          id: provider.id, status: "pending", approvalUrl: provider.approve_url,
        });
        if (!connection?.approvalUrl || (provider.status && provider.status !== "pending")) {
          throw new Error("Kredal did not return a pending approval.");
        }
        await session.runtime.kredal.save(session.token, connection);
      }
    } else {
      if (!current.connection) return { error: "Start a test connection before checking its status." };
      const provider = await getKredalStoreConnection(current.connection.id);
      if (provider.id !== current.connection.id) throw new Error("Kredal returned a different connection.");
      const connection = parseMerchantKredalConnection({
        id: provider.id, status: provider.status,
        approvalUrl: provider.status === "pending" ? current.connection.approvalUrl : null,
      });
      if (!connection) throw new Error("Kredal returned an invalid status.");
      if (connection.status !== current.connection.status) await session.runtime.kredal.save(session.token, connection);
    }
  } catch {
    console.warn("merchant_kredal_test_connection_unconfirmed");
    return { error: "We couldn’t confirm the Kredal Pay test connection. Try again shortly." };
  }

  revalidatePath("/platform/app/workspace/payments");
  return {};
}
