import Link from "next/link";
import ZayviWordmark from "@/components/ZayviWordmark";
import WorkspaceNavigation from "./WorkspaceNavigation";
import styles from "./workspace.module.css";

const workspace = "/platform/app/workspace";
export default function MerchantWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell} data-merchant-workspace>
      <header className={styles.chrome}>
        <Link className={styles.wordmark} href={workspace} aria-label="Zayvi merchant overview">
          <ZayviWordmark alt="Zayvi" className={styles.workspaceLogo} />
        </Link>
        <WorkspaceNavigation />
      </header>
      {children}
    </div>
  );
}
