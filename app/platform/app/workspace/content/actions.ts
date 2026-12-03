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
  const copy = parseMerchantPreviewCopy({ headline: data.get("headline"), intro: data.get("intro") });
  const revision = data.get("revision");
  const publish = data.get("intent") === "publish";
  if (!copy || typeof revision !== "string") return { ...state, error: "Enter a headline and introduction within the field limits.", notice: undefined };

  try {
    const result = await session.runtime.content.save(session.token, { copy, revision: revision || null, publish });
    if ("conflict" in result) return { ...state, error: "Content changed in another tab. Reload before saving again.", notice: undefined };
    revalidatePath("/platform/app/workspace/content");
    revalidatePath("/platform/app/workspace/preview");
    return { content: result, notice: publish ? "Published to your private Preview." : "Content draft saved." };
  } catch {
    return { ...state, error: "Could not save the content. Try again.", notice: undefined };
  }
}
