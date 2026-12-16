import {
  heroLayouts, heroTones, homeSections, pageWidths, photoRatios, productLayouts,
  type HomeSection, type StorefrontComposition,
} from "@/lib/storefront-composition";
import styles from "./content-editor.module.css";

const optionalSections = ["hero", "collections"] as const;

function LayoutSelect<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Record<T, string>; onChange(value: T): void;
}) {
  return <label>{label}
    <select value={value} onChange={event => onChange(event.target.value as T)}>
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{String(text)}</option>)}
    </select>
  </label>;
}

export default function StorefrontLayoutEditor({ layout, products, onChange }: {
  layout: StorefrontComposition;
  products: { id: string; name: string; market: string }[];
  onChange(layout: StorefrontComposition): void;
}) {
  function move(index: number, direction: number) {
    const sections = [...layout.sections];
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    [sections[index], sections[target]] = [sections[target], sections[index]];
    onChange({ ...layout, sections });
  }
  function toggle(section: HomeSection, visible: boolean) {
    const sections = visible ? [...layout.sections, section] : layout.sections.filter(item => item !== section);
    onChange({ ...layout, sections });
  }
  return (
    <section className={styles.section} aria-labelledby="layout-controls">
      <h3 id="layout-controls">Homepage layout</h3>
      <div className={styles.designOptions}>
        <LayoutSelect label="Welcome layout" value={layout.hero} options={heroLayouts} onChange={hero => onChange({ ...layout, hero })} />
        <LayoutSelect label="Welcome colours" value={layout.tone} options={heroTones} onChange={tone => onChange({ ...layout, tone })} />
        <LayoutSelect label="Catalogue layout" value={layout.products} options={productLayouts} onChange={products => onChange({ ...layout, products })} />
        <LayoutSelect label="Product photo shape" value={layout.photos} options={photoRatios} onChange={photos => onChange({ ...layout, photos })} />
        <LayoutSelect label="Page width" value={layout.width} options={pageWidths} onChange={width => onChange({ ...layout, width })} />
        <label>Featured product
          <select value={layout.featuredProductId ?? ""} onChange={event => onChange({ ...layout, featuredProductId: event.target.value || undefined })}>
            <option value="">First available product in this country</option>
            {products.map(item => <option key={item.id} value={item.id}>{item.name} · {item.market}</option>)}
          </select>
        </label>
      </div>
      <h3>Section order</h3>
      <div className={styles.visibilityOptions}>
        {optionalSections.map(section => <label key={section}>
          <input type="checkbox" checked={layout.sections.includes(section)} onChange={event => toggle(section, event.target.checked)} />
          Show {homeSections[section].toLowerCase()}
        </label>)}
      </div>
      <ol className={styles.sectionOrder}>
        {layout.sections.map((section, index) => <li key={section}>
          <span>{homeSections[section]}</span>
          <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${homeSections[section]} up`}>Up</button>
          <button type="button" disabled={index === layout.sections.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${homeSections[section]} down`}>Down</button>
        </li>)}
      </ol>
    </section>
  );
}
