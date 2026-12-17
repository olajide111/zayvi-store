"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { hammyPricePence, parseHammyListingEdit } from "@/lib/hammy-merchant-listing-edit";
import { getMerchantPreviewSession } from "../../merchant-session";

const cataloguePath = "/platform/app/workspace/catalogue";

export async function saveHammyListing(form: FormData) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store || !isHammyMerchantStore(store)) redirect(cataloguePath);

  const edit = parseHammyListingEdit({
    id: form.get("listingId"),
    revision: form.get("revision") || null,
    description: form.get("description"),
    pricePence: hammyPricePence(form.get("price")),
    disabledSkus: form.getAll("disabledSku"),
  });
  if (!edit) redirect(`${cataloguePath}?hammyEdit=invalid#hammy-listings`);

  const status = await session.runtime.firstProduct.saveHammy(session.token, edit).catch(() => "unavailable");
  if (status === "saved") {
    revalidatePath(cataloguePath);
    revalidatePath("/platform/app/workspace/preview");
    revalidatePath("/platform/app/workspace/preview/collections/[slug]", "page");
  }
  redirect(`${cataloguePath}?hammyEdit=${status}#hammy-${edit.id}`);
}
