import Link from "next/link";
import type { PreviewMerchantVariant } from "@/lib/merchant-variants";

export default function MerchantSizePicker({ variants, sku, onSelect, formatPrice }: {
  variants: PreviewMerchantVariant[];
  sku: string;
  onSelect: (sku: string) => void;
  formatPrice?: (price: string) => string;
}) {
  const selected = variants.find(variant => variant.sku === sku);
  const held = variants.flatMap(({ sku, size, stockCheckHref }) => stockCheckHref ? [{ sku, size, href: stockCheckHref }] : []);
  return (
    <>
    <label>
      Size
      <select value={sku} onChange={event => onSelect(event.target.value)} required>
        <option value="" disabled>Choose a size</option>
        {variants.map(variant => (
          <option key={variant.sku} value={variant.sku} disabled={variant.stock === 0}>
            {variant.size}{variant.stockCheckHref ? " (temporarily held)" : variant.stock === 0 ? " (sold out)" : variant.price && formatPrice ? ` · ${formatPrice(variant.price)}` : ""}
          </option>
        ))}
      </select>
    </label>
    {held.length > 0 && <ul aria-label="Sizes held in test checkout">
      {held.map(({ sku, size, href }) => <li key={sku}>
        <Link href={href} prefetch={false}>Check availability for {size}</Link>
      </li>)}
    </ul>}
    {selected?.sizeNote && <p>{selected.sizeNote}</p>}
    </>
  );
}
