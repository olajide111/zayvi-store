import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import ContentEditor from "./ContentEditor";
import styles from "../../../platform.module.css";

export default async function Page() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const content = await session.runtime.content.read(session.token).catch(() => null);
  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>Storefront content<span>.</span></h1>
      <p className={styles.lead}>Edit the homepage, About, Contact and Delivery and returns for both countries. Publish when you are ready to show the changes in your private storefront Preview.</p>
      {content ? <ContentEditor content={content} /> : <p role="status">The content editor is unavailable in this deployment.</p>}
      <Link className={styles.textLink} href="/platform/app/workspace/preview">Open private storefront Preview</Link>
    </main>
  );
}
