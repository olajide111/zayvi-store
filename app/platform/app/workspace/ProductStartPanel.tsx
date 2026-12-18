import { Boxes, Search, Shirt } from "lucide-react";
import Link from "next/link";
import type { ContentMarket } from "@/lib/storefront-content";
import workspace from "./workspace.module.css";

export default function ProductStartPanel({ market, catalogueHref }: { market: ContentMarket; catalogueHref: string }) {
  const sourcingHref = `/platform/app/workspace/sourcing?market=${market}`;
  const options = [
    {
      title: "Add your own stock", detail: "List something you make or already have in stock.",
      action: "Start a product draft", href: `${catalogueHref}&source=own#first-product`, icon: Boxes,
    },
    {
      title: "Find a supplier", detail: "Request an offer and review costs and delivery before adding the product.",
      action: "Open product sourcing", href: sourcingHref, icon: Search,
      alternate: { action: "Use a supplier link", href: `${catalogueHref}&source=link#source-by-link` },
    },
    {
      title: "Create a print-on-demand product", detail: "Request a product for your artwork through Printful, such as a tee or cap.",
      action: "Request a print product", href: `${sourcingHref}&method=print#request-product`, icon: Shirt,
    },
  ];

  return (
    <section className={workspace.productStart} id="add-a-product" aria-labelledby="add-a-product-heading">
      <div className={workspace.productStartHeader}>
        <div>
          <h2 id="add-a-product-heading">Add a product</h2>
          <p>Choose how to get a product into your catalogue.</p>
        </div>
        <Link className={workspace.secondaryButton} href={catalogueHref}>View catalogue</Link>
      </div>
      <ul className={workspace.productStartGrid}>
        {options.map(({ title, detail, action, href, icon: Icon, alternate }) => (
          <li className={workspace.productStartCard} key={title}>
            <span className={workspace.productStartIcon}><Icon size={20} strokeWidth={1.8} aria-hidden /></span>
            <h3>{title}</h3>
            <p>{detail}</p>
            <div className={workspace.productStartActions}>
              <Link className={workspace.secondaryButton} href={href}>{action}</Link>
              {alternate && <Link className={workspace.quietAction} href={alternate.href}>{alternate.action}</Link>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
