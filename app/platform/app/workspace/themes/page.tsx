import Link from "next/link";
import { redirect } from "next/navigation";
import MerchantThemeGallery from "./MerchantThemeGallery";
import { getMerchantPreviewSession } from "../../merchant-session";
import styles from "../../../platform.module.css";

export default async function MerchantThemes() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to setup</Link>
      <h1>Storefront themes<span>.</span></h1>
      <p className={styles.lead}>Compare the showcase demos, or try a theme with your own catalogue.</p>
      <MerchantThemeGallery />
    </main>
  );
}
