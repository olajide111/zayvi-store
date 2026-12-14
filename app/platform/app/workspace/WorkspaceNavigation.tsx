"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./workspace.module.css";

const workspace = "/platform/app/workspace";
const overview = ["", "Overview"] as const;
const groups = [
  {
    title: "Products",
    pages: [["/catalogue", "Catalogue"], ["/sourcing", "Sourcing"]],
  },
  {
    title: "Store design",
    pages: [["/content", "Storefront"], ["/themes", "Themes"]],
  },
  {
    title: "Selling",
    pages: [["/delivery", "Delivery"], ["/payments", "Payments"], ["/orders", "Orders"]],
  },
] as const;

const guidance: Record<string, { detail: string; href: string; label: string }> = {
  catalogue: { detail: "When your product drafts are ready, arrange how buyers will browse them.", href: "/content#storefront-design", label: "Design your storefront" },
  sourcing: { detail: "Review supplier offers here. Check accepted items in your product drafts.", href: "/catalogue", label: "Open catalogue" },
  content: { detail: "Save or publish your changes here, then check the storefront as a buyer.", href: "/preview", label: "Open buyer preview" },
  themes: { detail: "Compare themes, then set the design, homepage and collections for your store.", href: "/content#storefront-design", label: "Edit storefront" },
  delivery: { detail: "After saving delivery for a market, check its payment setup.", href: "/payments", label: "Open payments" },
  payments: { detail: "After setting up test payments, try a checkout in your market.", href: "#checkout-tests", label: "Open checkout tests" },
  orders: { detail: "Review incoming orders, dispatch and returns from this page.", href: "/payments", label: "Review payments" },
  checkout: { detail: "Check whether the payment appears in your test order history.", href: "/orders?view=test", label: "View test orders" },
  "setup-guide": { detail: "Use the overview to see which setup steps apply to your store.", href: "", label: "Back to overview" },
};

export default function WorkspaceNavigation() {
  const pathname = usePathname();
  const section = pathname.slice(workspace.length).split("/")[1];
  const next = guidance[section];
  const pageLink = ([path, label]: readonly [string, string]) => (
    <Link key={path} href={workspace + path} aria-current={path === (section ? `/${section}` : "") ? "page" : undefined}>
      {label}
    </Link>
  );

  return (
    <>
      <nav className={styles.navigation} aria-label="Merchant workspace">
        {pageLink(overview)}
        {groups.map(({ title, pages }) => (
          <div key={title} className={styles.navigationGroup}>
            <span className={styles.navigationLabel}>{title}</span>
            <div className={styles.navigationLinks}>{pages.map(pageLink)}</div>
          </div>
        ))}
      </nav>
      {next && (
        <div className={styles.journey}>
          <p>{next.detail}</p>
          <Link href={workspace + next.href}>{next.label} <span aria-hidden="true">→</span></Link>
        </div>
      )}
    </>
  );
}
