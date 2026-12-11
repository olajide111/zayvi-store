"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LockKeyhole, ArrowUpRight, Laptop, Smartphone, Tablet } from "lucide-react";
import { groupedThemes } from "@/components/themes/theme-gallery-groups";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
import { themeFitsIndustry } from "@/lib/theme-studio";
import styles from "./theme-gallery.module.css";

const industries = [...new Set(ALL_STUDIO_THEMES.flatMap(theme => theme.industries))].sort();

export default function MerchantThemeGallery() {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [access, setAccess] = useState("");
  const themes = ALL_STUDIO_THEMES.filter(theme =>
    theme.name.toLowerCase().includes(name.trim().toLowerCase()) &&
    (!industry || themeFitsIndustry(theme, industry)) &&
    (!access || (access === "premium" ? theme.premium : !theme.premium && !theme.reviewOnly))
  );
  const groups = groupedThemes(themes);

  return (
    <>
      <div className={styles.devices}>
        <span><Smartphone size={16} aria-hidden /> Phone</span>
        <span><Tablet size={16} aria-hidden /> Tablet</span>
        <span><Laptop size={16} aria-hidden /> Laptop</span>
      </div>
      <div className={styles.filters}>
        <label>Theme name<input type="search" value={name} onChange={event => setName(event.target.value)} placeholder="Search by name" /></label>
        <label>Industry<select value={industry} onChange={event => setIndustry(event.target.value)}>
          <option value="">All industries</option>
          {industries.map(label => <option key={label}>{label}</option>)}
        </select></label>
        <label>Access<select value={access} onChange={event => setAccess(event.target.value)}>
          <option value="">All themes</option><option value="free">Free</option><option value="premium">Premium</option>
        </select></label>
      </div>
      <p role="status" className={styles.result}>{themes.length} {themes.length === 1 ? "theme" : "themes"}</p>
      {groups.map(group => (
        <section key={group.id} className={styles.group} aria-labelledby={`group-${group.id}`}>
          <h2 id={`group-${group.id}`}>{group.title}</h2>
          <p>{group.note}</p>
          <div className={styles.grid}>
            {group.themes.map(theme => {
              const url = `/platform/app/workspace/themes/${theme.id}`;
              return (
                <article key={theme.id} className={styles.card}>
                  <Link href={url} aria-label={`Preview ${theme.name}`} className={styles.cover}
                    style={{ background: theme.canvas, color: theme.ink }}>
                    <ThemeCover name={theme.name} src={`${url}/canvas`} />
                  </Link>
                  <div className={styles.cardBody}>
                    <div className={styles.title}><h3>{theme.name}</h3><span>
                      {theme.premium ? <><LockKeyhole size={13} aria-hidden /> Premium</> : theme.reviewOnly ? "Design preview" : "Free"}
                    </span></div>
                    <p>{theme.description}</p>
                    {theme.premium && <p>Preview available. Paid unlock coming later.</p>}
                    <p className={styles.industries}>{theme.industries.join(" · ")}</p>
                    <Link href={url} className={styles.demoLink}>Open demo <ArrowUpRight size={15} aria-hidden /></Link>
                    <Link href={`${url}/catalogue`} className={styles.demoLink}>Try with my catalogue <ArrowUpRight size={15} aria-hidden /></Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {!themes.length && <p>No themes match. Try another name or filter.</p>}
    </>
  );
}

function ThemeCover({ name, src }: { name: string; src: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const viewportWidth = 1440;

  useEffect(() => {
    const cover = ref.current;
    if (!cover) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(cover);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={styles.coverFrame}>
      {width > 0 && (
        <iframe src={src} title={`${name} storefront sample`} loading="lazy" aria-hidden="true"
          tabIndex={-1} width={viewportWidth} height={960}
          style={{ transform: `scale(${width / viewportWidth})` }} />
      )}
    </div>
  );
}
