import type { ReactNode } from "react";
import styles from "./african-shops.module.css";

export default function AdireHero({ headline, label, intro, actions, portrait, compact = false, campaign = false }: {
  headline: string;
  label?: string;
  intro?: string;
  actions?: ReactNode;
  portrait?: ReactNode;
  compact?: boolean;
  campaign?: boolean;
}) {
  return (
    <section className={`${styles.attireHero}${compact ? ` ${styles.compactAttireHero}` : ""}`} aria-label={headline}>
      <div className={styles.attireCopy}>
        {label && <span>{label}</span>}
        <h1>{headline}</h1>
        {intro && <p>{intro}</p>}
        {actions}
      </div>
      {portrait && <div className={campaign ? styles.campaignPortrait : styles.portrait}>{portrait}</div>}
    </section>
  );
}
