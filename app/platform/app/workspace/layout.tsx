import Link from "next/link";
import styles from "./workspace.module.css";

const workspace = "/platform/app/workspace";
const sections = [
  ["", "Overview"],
  ["/catalogue", "Catalogue"],
  ["/content", "Storefront"],
  ["/orders", "Orders"],
  ["/delivery", "Delivery"],
  ["/payments", "Payments"],
] as const;

export default function MerchantWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell} data-merchant-workspace>
      <header className={styles.chrome}>
        <Link className={styles.wordmark} href={workspace} aria-label="Zayvi merchant overview">zayvi<span>.</span></Link>
        <nav className={styles.navigation} aria-label="Merchant workspace">
          {sections.map(([path, label]) => <Link key={path} href={workspace + path}>{label}</Link>)}
        </nav>
      </header>
      {children}
    </div>
  );
}
