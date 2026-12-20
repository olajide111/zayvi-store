import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import styles from "./ola-preview-campaign.module.css";

const featured = [
  { name: "Aso-Òkè", image: "aso-oke", alt: "Rust and indigo woven Aso-Òkè cloth and a structured head tie" },
  { name: "Ankara", image: "ankara", alt: "A patterned Ankara wrap skirt in ochre and indigo" },
  { name: "Jewellery & Beads", image: "beads", alt: "Amber and blue glass-bead jewellery on natural linen" },
  { name: "Palm & Raffia", image: "raffia", alt: "A handwoven straw bag with rounded handles" },
] as const;

export function OlaCampaignHero() {
  return (
    <figure className={styles.hero}>
      <Image src="/ola-preview/adire.webp" alt="Indigo Adire wrap and headwrap worn by a model"
        fill sizes="(max-width: 650px) 90vw, (max-width: 1500px) 45vw, 620px" preload />
      <figcaption>Adire · Illustrative image</figcaption>
    </figure>
  );
}

export function OlaCampaignCollections({ collections }: { collections: readonly { name: string; category: string; href: string }[] }) {
  const tiles = collections.flatMap(collection => {
    const artwork = featured.find(item => item.name === collection.category);
    return artwork ? [{ ...collection, image: artwork.image, alt: artwork.alt }] : [];
  });
  if (!tiles.length) return null;
  return (
    <section className={styles.collections} id="ola-preview-featured" aria-labelledby="ola-preview-featured-title">
      <div className={styles.heading}>
        <h2 id="ola-preview-featured-title">Explore the collections</h2>
        <p>Illustrative images while we source the collection.</p>
      </div>
      <ul className={styles.grid}>
        {tiles.map(({ name, image, alt, href }) => (
          <li key={href}><Link className={styles.tile} href={href}>
            <div className={styles.photo}>
              <Image src={`/ola-preview/${image}.webp`} alt={alt} fill
                sizes="(max-width: 760px) 44vw, (max-width: 1500px) 22vw, 325px" />
            </div>
            <span className={styles.title}>{name}<ArrowUpRight size={18} aria-hidden="true" /></span>
          </Link></li>
        ))}
      </ul>
    </section>
  );
}
