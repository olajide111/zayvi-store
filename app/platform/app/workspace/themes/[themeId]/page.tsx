import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import LondonSignaturePreview from "@/components/storefront-directions/LondonSignaturePreview";
import ZdxStudioPreview from "@/components/storefront-directions/ZdxStudioPreview";
import ThemedShop from "@/components/themes/ThemedShop";
import { themePreviewEngine } from "@/lib/theme-preview-engine";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
import { getMerchantPreviewSession } from "../../../merchant-session";
import styles from "../../../../platform.module.css";

export default async function MerchantThemeDemo({ params }: { params: Promise<{ themeId: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const { themeId } = await params;
  const theme = ALL_STUDIO_THEMES.find(item => item.id === themeId);
  if (!theme) notFound();
  const engine = themePreviewEngine(theme, "");

  const appearance = { brand: "", palette: "", font: "", motion: "", view: "home" };

  return (
    <>
      <div className={styles.actions}>
        <Link className={styles.textLink} href="/platform/app/workspace/themes">All theme demos</Link>
        <span>Sample products · Design preview</span>
      </div>
      {engine === "signature" ? <LondonSignaturePreview theme={theme} {...appearance} colours={{}} /> :
        engine === "direction" ? <ZdxStudioPreview theme={theme} {...appearance} colours={{}} /> : <ThemedShop theme={theme} {...appearance} headline="" source="" />}
    </>
  );
}
