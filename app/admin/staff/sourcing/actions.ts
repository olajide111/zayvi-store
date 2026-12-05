"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStaffSourcing, readSourcingCandidates } from "@/lib/admin-sourcing-web";
import { parseStaffSourceCommand, sourceMoney, type SourceRequest } from "@/lib/merchant-sourcing";

const path = "/admin/staff/sourcing";

export async function reviewSourcingRequest(form: FormData) {
  const access = await getStaffSourcing();
  if (!access) redirect("/admin");
  const action = form.get("intent");
  const id = form.get("request");
  let saved = false;
  try {
    const command = action === "offer" ? await makeOffer(access, id, form)
      : parseStaffSourceCommand({ action, id, note: form.get("note") });
    if (command && (command.action === "offer" || command.action === "decline")) saved = (await access.run(access.staff, command)) === true;
  } catch {
    saved = false;
  }
  revalidatePath(path);
  revalidatePath("/platform/app/workspace/sourcing");
  redirect(path + "?result=" + (saved ? "saved" : "unavailable"));
}

async function makeOffer(access: NonNullable<Awaited<ReturnType<typeof getStaffSourcing>>>, id: FormDataEntryValue | null, form: FormData) {
  const candidateId = form.get("candidate");
  if (typeof id !== "string") return null;
  const [raw, candidates] = await Promise.all([access.run(access.staff, { action: "read", id }), readSourcingCandidates()]);
  const request = raw as SourceRequest | null;
  const candidate = candidates?.find(item => item.id === candidateId && item.market === request?.market);
  if (request?.status !== "requested" || !candidate || form.get("checked") !== "yes") return null;
  const minimum = form.get("minimum");
  const lead = form.get("lead");
  if (typeof minimum !== "string" || !/^\d+$/.test(minimum) || typeof lead !== "string" || !/^\d+$/.test(lead)) return null;
  return parseStaffSourceCommand({ action: "offer", id, offer: {
    candidateId, name: candidate.name.slice(0, 120), category: candidate.category.slice(0, 64), supplier: candidate.supplier.slice(0, 160),
    landedMinor: sourceMoney(form.get("landed")), minimumUnits: Number(minimum), leadDays: Number(lead), terms: form.get("terms"),
  } });
}
