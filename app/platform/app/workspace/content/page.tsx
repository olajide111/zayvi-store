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
    <div className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>Storefront content<span>.</span></h1>
      <p className={styles.lead}>Edit the homepage, About Us and Contact Us, or add your own tabs. Save a draft to keep editing. Publish to update the private buyer preview for both countries.</p>
      {content ? <ContentEditor content={content} /> : <p role="status">The content editor is unavailable in this deployment.</p>}
      <Link className={styles.textLink} href="/platform/app/workspace/preview">Open private storefront Preview</Link>
    </div>
  );
}
