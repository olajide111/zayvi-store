import { csvCells } from "./csv-cells";
import { maxMerchantVariants, parseMerchantVariants, type MerchantVariant } from "./merchant-variants";

export const maxVariantCsvSize = 4096;

export function parseMerchantVariantCsv(input: string): { variants: MerchantVariant[] } | { error: string } {
  if (input.length > maxVariantCsvSize) return { error: "Use a CSV file of 4 KB or less." };
  const rows = csvCells(input.replace(/^\uFEFF/, ""), true);
  if (!rows || rows.some(row => row.length !== 3)) return { error: "Each row must have three CSV columns. Check commas and quotes." };

  const [header, ...entries] = rows;
  const columns = header?.map(value => value.trim().toLowerCase()) ?? [];
  if (!["size", "sku", "stock"].every(column => columns.includes(column))) {
    return { error: "Start with the column headings size, sku and stock." };
  }
  if (entries.length < 1 || entries.length > maxMerchantVariants) {
    return { error: `Include between 1 and ${maxMerchantVariants} size rows.` };
  }
  const [sizeColumn, skuColumn, stockColumn] = ["size", "sku", "stock"].map(column => columns.indexOf(column));
  const variants = parseMerchantVariants(entries.map(row => {
    const stock = row[stockColumn].trim();
    return {
      size: row[sizeColumn].trim(), sku: row[skuColumn].trim(),
      stock: /^\d{1,6}$/.test(stock) ? Number(stock) : null,
    };
  }));
  return variants ? { variants } : {
    error: "Use a unique size and SKU on each row and enter stock from 0 to 999,999 as a whole number.",
  };
}

export function mergeMerchantVariantCsv(current: MerchantVariant[], imported: MerchantVariant[]) {
  const variants = new Map(current.map(row => [row.sku.toLowerCase(), row]));
  for (const row of imported) {
    const key = row.sku.toLowerCase();
    const existing = variants.get(key);
    variants.set(key, existing ? { ...existing, ...row, sku: existing.sku } : row);
  }
  return parseMerchantVariants([...variants.values()]);
}
