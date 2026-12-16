"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseMerchantPreviewCopy, type MerchantPreviewContent } from "@/lib/merchant-preview-content";
import { flexibleStorefrontTheme } from "@/lib/merchant-storefront-design";
import { parseStorefrontDesignOptions } from "@/lib/storefront-composition";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import { getMerchantPreviewSession } from "../../merchant-session";

export type ContentEditorState = {
  content: MerchantPreviewContent;
  error?: string;
  notice?: string;
};

export async function savePreviewContent(state: ContentEditorState, data: FormData): Promise<ContentEditorState> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const themeId = data.get("themeId");
  const options = parseStorefrontDesignOptions(data.get("designOptions"));
  if (themeId === flexibleStorefrontTheme.id) {
    const store = await session.runtime.readStore(session.token).catch(() => null);
    if (!store || !isOlaCollectionStore(store)) return { ...state, error: "The flexible storefront is available to Ola in Preview." };
    if (!options.composition) return { ...state, error: "Check your homepage layout before saving." };
  }
  const ids = data.getAll("tabId");
  const titles = data.getAll("tabTitle");
  const bodies = data.getAll("tabBody");
  const tabs = ids.length === titles.length && ids.length === bodies.length
    ? ids.map((id, index) => ({ id, title: titles[index], body: bodies[index] }))
    : null;
  const copy = parseMerchantPreviewCopy({
    headline: data.get("headline"),
    intro: data.get("intro"),
    about: data.get("about") ?? undefined,
    contactEmail: data.get("contactEmail") ?? undefined,
    deliveryAndReturns: data.get("deliveryAndReturns") ?? undefined,
    menu: data.get("customMenu") === "on" ? data.getAll("menu").filter(value => value !== "") : undefined,
    tabs,
    design: data.has("themeId") ? {
      themeId, palette: data.get("palette"), font: data.get("font"), ...options,
    } : undefined,
  });
  const revision = data.get("revision");
  const intent = data.get("intent");
  if (!copy || typeof revision !== "string" || (intent !== "save" && intent !== "publish")) {
    return { ...state, error: "Check all required fields. Use a unique title for each tab and shorten your text if the content is too long.", notice: undefined };
  }
  const publish = intent === "publish";

  try {
    const result = await session.runtime.content.save(session.token, { copy, revision: revision || null, publish });
    if ("conflict" in result) return { ...state, error: "Content changed in another tab. Reload before saving again.", notice: undefined };
    const publishedCopy = !copy.design && result.published?.design ? { ...copy, design: result.published.design } : copy;
    if (result.draft?.headline !== copy.headline || result.draft?.intro !== copy.intro ||
        result.draft?.about !== copy.about || result.draft?.contactEmail !== copy.contactEmail ||
        result.draft?.deliveryAndReturns !== copy.deliveryAndReturns ||
        JSON.stringify(result.draft?.menu) !== JSON.stringify(copy.menu) ||
        JSON.stringify(result.draft?.tabs) !== JSON.stringify(copy.tabs) ||
        (copy.design && JSON.stringify(result.draft?.design) !== JSON.stringify(copy.design)) ||
        (publish && JSON.stringify(result.published) !== JSON.stringify(publishedCopy))) {
      return { content: result, error: "This deployment did not save all storefront settings. Your edits are still in the form." };
    }
    revalidatePath("/platform/app/workspace/content");
    revalidatePath("/platform/app/workspace/preview");
    revalidatePath("/platform/app/workspace/preview/collections/[slug]", "page");
    return { content: result, notice: publish ? "Published to your private Preview." : "Content draft saved." };
  } catch {
    return { ...state, error: "Could not save the content. Try again.", notice: undefined };
  }
}
