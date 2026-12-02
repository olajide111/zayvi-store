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
      <h1>Theme demos<span>.</span></h1>
      <p className={styles.lead}>Try layouts with sample products before choosing a design.</p>
      <MerchantThemeGallery />
    </main>
  );
}
