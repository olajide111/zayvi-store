"use client";

import { useState } from "react";
import styles from "./ola-collection-designs.module.css";

export default function CollectionArtwork({ src, example, title }: { src?: string; example?: string; title: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const selected = [src, example].find(url => url && !failed.includes(url));

  return (
    <div className={styles.artwork}>
      {selected && <img src={selected} alt={`Illustration for ${title}`} loading="lazy" decoding="async"
        referrerPolicy="no-referrer" onError={() => setFailed(current => [...current, selected])} />}
    </div>
  );
}
