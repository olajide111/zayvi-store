"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Boxes, ClipboardList, CreditCard, Eye, Images, LayoutDashboard, Menu, PackageSearch, PanelsTopLeft, Truck, X, type LucideIcon } from "lucide-react";
import ZayviWordmark from "@/components/ZayviWordmark";
import { usePathname } from "next/navigation";
import styles from "./workspace.module.css";

const workspace = "/platform/app/workspace";
const overview = ["", "Overview", LayoutDashboard] as const;
const groups = [
  {
    id: "products",
    title: "Products",
    pages: [["/catalogue", "Catalogue", Boxes], ["/sourcing", "Sourcing", PackageSearch]],
  },
  {
    id: "store-design",
    title: "Store design",
    pages: [["/content", "Storefront editor", PanelsTopLeft], ["/themes", "Theme gallery", Images]],
  },
  {
    id: "selling",
    title: "Selling",
    pages: [["/delivery", "Delivery", Truck], ["/payments", "Payments", CreditCard], ["/orders", "Orders", ClipboardList]],
  },
] as const;

const guidance: Record<string, { detail: string; href: string; label: string }> = {
  catalogue: { detail: "When your product drafts are ready, arrange how buyers will browse them.", href: "/content#storefront-design", label: "Design your storefront" },
  sourcing: { detail: "Review supplier offers here. Check accepted items in your product drafts.", href: "/catalogue", label: "Open catalogue" },
  content: { detail: "Save or publish your changes here, then check the storefront as a buyer.", href: "/preview", label: "Open buyer preview" },
  themes: { detail: "Try a theme with your own catalogue, then choose it in the editor.", href: "/content#storefront-design", label: "Open storefront editor" },
  delivery: { detail: "After saving delivery for a market, check its payment setup.", href: "/payments", label: "Open payments" },
  payments: { detail: "After setting up test payments, try a checkout in your market.", href: "#checkout-tests", label: "Open checkout tests" },

  checkout: { detail: "Check whether the payment appears in your test order history.", href: "/orders?view=test", label: "View test orders" },
  "setup-guide": { detail: "Use the overview to see which setup steps apply to your store.", href: "", label: "Back to overview" },
};

export default function WorkspaceNavigation() {
  const pathname = usePathname();
  const section = pathname.slice(workspace.length).split("/")[1];
  const sectionPath = section ? `/${section}` : "";
  const currentPage = [overview, ...groups.flatMap(group => [...group.pages])]
    .find(([path]) => path === sectionPath)?.[1] ?? (section === "setup-guide" ? "Setup guide" : "Workspace");
  const next = guidance[section];
  const menuToggle = useRef<HTMLButtonElement>(null);
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const closeMenu = () => setMenuPath(null);

  const pageLink = ([path, label, Icon]: readonly [string, string, LucideIcon]) => (
    <Link key={path} href={workspace + path} aria-current={path === sectionPath ? "page" : undefined} onClick={closeMenu}>
      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />{label}
    </Link>
  );

  return (
    <header className={styles.chrome}>
      <div className={styles.workspaceBar}>
        <Link href={workspace} className={styles.wordmark} aria-label="Zayvi merchant overview" onClick={closeMenu}>
          <ZayviWordmark alt="Zayvi" className={styles.workspaceLogo} />
        </Link>
        <button ref={menuToggle} type="button" className={styles.menuToggle} aria-controls="merchant-workspace-menu"
          aria-label={menuOpen ? "Close workspace menu" : `Open workspace menu, ${currentPage}`}
          aria-expanded={menuOpen} onClick={() => setMenuPath(menuOpen ? null : pathname)}>
          {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          {menuOpen ? "Close menu" : currentPage}
        </button>
      </div>
      <div id="merchant-workspace-menu" className={styles.workspaceMenu} data-open={menuOpen}
        onKeyDown={event => {
          if (event.key === "Escape" && menuOpen) {
            closeMenu();
            menuToggle.current?.focus();
          }
        }}>
        <nav className={styles.navigation} aria-label="Merchant workspace">
          {pageLink(overview)}
          {groups.map(({ id, title, pages }) => (
            <div key={id} role="group" aria-labelledby={`merchant-nav-${id}`} className={styles.navigationGroup}>
              <h2 id={`merchant-nav-${id}`} className={styles.navigationLabel}>{title}</h2>
              <div className={styles.navigationLinks}>{pages.map(pageLink)}</div>
            </div>
          ))}
        </nav>
        <Link className={styles.previewLink} href={workspace + "/preview"} onClick={closeMenu}>
          <Eye size={17} aria-hidden="true" />Buyer preview
        </Link>
        {next && (
          <div className={styles.journey}>
            <p>{next.detail}</p>
            <Link href={workspace + next.href} onClick={closeMenu}>
              {next.label} <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
