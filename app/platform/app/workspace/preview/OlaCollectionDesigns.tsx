import { olaArtworkOverrides, olaCollectionDesigns } from "@/lib/ola-collection-designs";
import CollectionArtwork from "./CollectionArtwork";
import styles from "./ola-collection-designs.module.css";

const examples: Record<string, string> = {
  "aso-oke-1": "/ola-preview/aso-oke.webp",
  "ankara-1": "/ola-preview/ankara.webp",
  "adire-1": "/ola-preview/adire.webp",
  "mens-wear-3": "/demo-attire/agbada.svg",
  "womens-wear-2": "/demo-attire/iro-buba.svg",
  "beads-1": "/ola-preview/beads.webp",
  "palm-raffia-1": "/ola-preview/raffia.webp",
  "sewing-1": "/demo-photos/textiles-detail.webp",
};

export default function OlaCollectionDesigns({ collection, artwork }: { collection: string; artwork?: string }) {
  const range = olaCollectionDesigns.find(([, name]) => name === collection);
  if (!range) return null;
  const [key, , line, designs] = range;
  const overrides = olaArtworkOverrides(artwork);

  return (
    <section className={styles.designs} aria-labelledby="ola-designs-title">
      <div className={styles.heading}>
        <h2 id="ola-designs-title">{line}</h2>
        <p>Design concepts for this collection.</p>
      </div>
      <ul className={styles.grid}>
        {designs.map(([name, description], index) => {
          const id = `${key}-${index + 1}`;
          const src = overrides && (!overrides.ids || overrides.ids.has(id)) ? `${overrides.base}${id}.webp` : undefined;
          return (
            <li className={styles.card} key={id}>
              <CollectionArtwork key={src} src={src} example={examples[id]} title={name} />
              <h3>{name}</h3>
              <p>{description}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
