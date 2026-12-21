import type { MerchantVariant } from "@/lib/merchant-variants";

export default function MerchantSizePicker({ variants, sku, onSelect, formatPrice }: {
  variants: MerchantVariant[];
  sku: string;
  onSelect: (sku: string) => void;
  formatPrice?: (price: string) => string;
}) {
  const selected = variants.find(variant => variant.sku === sku);
  return (
    <>
    <label>
      Size
      <select value={sku} onChange={event => onSelect(event.target.value)} required>
        <option value="" disabled>Choose a size</option>
        {variants.map(variant => (
          <option key={variant.sku} value={variant.sku} disabled={variant.stock === 0}>
            {variant.size}{variant.stock === 0 ? " (sold out)" : variant.price && formatPrice ? ` · ${formatPrice(variant.price)}` : ""}
          </option>
        ))}
      </select>
    </label>
    {selected?.sizeNote && <p>{selected.sizeNote}</p>}
    </>
  );
}
