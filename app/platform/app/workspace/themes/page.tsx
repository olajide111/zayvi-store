import Link from "next/link";
import { redirect } from "next/navigation";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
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
      <div className={styles.workspaceSteps}>
        {ALL_STUDIO_THEMES.map(theme => (
          <article className={styles.workspaceStep} key={theme.id}>
            <h2>{theme.name}</h2>
            <p>{theme.description}</p>
            <Link className={styles.textLink} href={`/platform/app/workspace/themes/${theme.id}`}>Preview {theme.name}</Link>
          </article>
        ))}
      </div>
    </main>
  );
}
