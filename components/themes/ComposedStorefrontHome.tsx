import type { ReactNode } from "react";
import type { HomeSection, StorefrontComposition } from "@/lib/storefront-composition";
import s from "./storefront-composition.module.css";

export default function ComposedStorefrontHome({ composition, headline, intro, image, browse, collections, products, information }: {
  composition: StorefrontComposition;
  headline: string;
  intro?: string;
  image?: ReactNode;
  browse: ReactNode;
  collections?: ReactNode;
  products: ReactNode;
  information?: ReactNode;
}) {
  const sections: Record<HomeSection, ReactNode> = {
    hero: (
      <section className={s.hero} data-home-section="hero" data-hero={composition.hero} data-tone={composition.tone}
        data-image={composition.hero !== "text" && image ? "yes" : "no"}>
        <div className={s.heroCopy}>
          <h1>{headline}</h1>
          {intro && <p>{intro}</p>}
          {browse}
        </div>
        {composition.hero !== "text" && image && <div className={s.heroImage}>{image}</div>}
      </section>
    ),
    collections: collections && <section className={s.section} data-home-section="collections">
      <h2>Shop by collection</h2>
      {collections}
    </section>,
    products: <section className={s.section} data-home-section="products">
      {composition.sections.includes("hero") ? <h2>Products</h2> : <h1>{headline}</h1>}
      {products}
      {browse}
    </section>,
    information: information && <div data-home-section="information">{information}</div>,
  };
  return (
    <div className={s.home} data-composed-home data-width={composition.width}>
      {composition.sections.map(section => sections[section] && <div key={section}>{sections[section]}</div>)}
    </div>
  );
}
