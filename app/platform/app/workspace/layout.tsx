import WorkspaceNavigation from "./WorkspaceNavigation";
import styles from "./workspace.module.css";

export default function MerchantWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell} data-merchant-workspace>
      <WorkspaceNavigation />
      <div className={styles.workspaceContent}>{children}</div>
    </div>
  );
}
