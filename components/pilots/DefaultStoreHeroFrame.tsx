import type { ReactNode } from "react";
import styles from "./default-store-shop.module.css";

export default function DefaultStoreHeroFrame({ headingId, intro, actions, collection }: {
  headingId: string;
  intro: string;
  actions: ReactNode;
  collection: ReactNode;
}) {
  return (
    <section className={`${styles.hero} ${styles.homeHero}`} aria-labelledby={headingId}>
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>The Zayvi Edit</p>
        <h1 id={headingId}>Every kind<br />of <em>you.</em></h1>
        <p>{intro}</p>
        <div>{actions}</div>
      </div>
      <div className={styles.heroCollage}>{collection}</div>
    </section>
  );
}
