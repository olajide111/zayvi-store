"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseMerchantPreviewCopy, type MerchantPreviewContent } from "@/lib/merchant-preview-content";
import { getMerchantPreviewSession } from "../../merchant-session";

export type ContentEditorState = {
  content: MerchantPreviewContent;
  error?: string;
  notice?: string;
};

export async function savePreviewContent(state: ContentEditorState, data: FormData): Promise<ContentEditorState> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const copy = parseMerchantPreviewCopy({ headline: data.get("headline"), intro: data.get("intro"), about: data.get("about") ?? undefined, contactEmail: data.get("contactEmail") ?? undefined, deliveryAndReturns: data.get("deliveryAndReturns") ?? undefined,
    menu: data.get("customMenu") === "on" ? data.getAll("menu").filter(value => value !== "") : undefined });
  const revision = data.get("revision");
  const publish = data.get("intent") === "publish";
  if (!copy || typeof revision !== "string") return { ...state, error: "Check the headline, introduction, support email, section lengths and menu links. Each link can appear once.", notice: undefined };

  try {
    const result = await session.runtime.content.save(session.token, { copy, revision: revision || null, publish });
    if ("conflict" in result) return { ...state, error: "Content changed in another tab. Reload before saving again.", notice: undefined };
    if (result.draft?.about !== copy.about || result.draft?.contactEmail !== copy.contactEmail ||
        result.draft?.deliveryAndReturns !== copy.deliveryAndReturns ||
        JSON.stringify(result.draft?.menu) !== JSON.stringify(copy.menu)) {
      return { content: result, error: "This deployment did not save all storefront settings. Your edits are still in the form." };
    }
    revalidatePath("/platform/app/workspace/content");
    revalidatePath("/platform/app/workspace/preview");
    return { content: result, notice: publish ? "Published to your private Preview." : "Content draft saved." };
  } catch {
    return { ...state, error: "Could not save the content. Try again.", notice: undefined };
  }
}
