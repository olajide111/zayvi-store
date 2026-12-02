"use client";

import Link from "next/link";
import FooterSocialLinks from "../FooterSocialLinks";
import type { SocialLinks } from "@/lib/social-links";
import styles from "./default-store-shop.module.css";

type FooterLink = { label: string; href: string } | { label: string; action: () => void };

export default function DefaultStoreFooter({ brand, home, shop, help, socialLinks, note }: {
  brand: string;
  home: string;
  shop: FooterLink[];
  help: FooterLink[];
  socialLinks?: SocialLinks;
  note?: string;
}) {
  return (
    <footer className={styles.footer} role="contentinfo">
      <div className={styles.footerTop}>
        <div className={styles.footerIdentity}>
          <Link className={styles.footerBrand} href={home}>{brand}</Link>
          {socialLinks && <FooterSocialLinks links={socialLinks} dark />}
        </div>
        {[{ title: "Shop", items: shop }, { title: "Help", items: help }].filter(group => group.items.length).map(group => (
          <nav key={group.title} aria-label={group.title}>
            <h2>{group.title}</h2>
            {group.items.map(item => "href" in item
              ? <Link key={item.label} href={item.href}>{item.label}</Link>
              : <button key={item.label} type="button" onClick={item.action}>{item.label}</button>)}
          </nav>
        ))}
      </div>
      <div className={styles.footerBottom}>
        <span>© {new Date().getFullYear()} {brand}</span>
        {note && <span>{note}</span>}
      </div>
    </footer>
  );
}
