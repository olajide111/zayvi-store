/**
 * Shared product import utilities.
 * Used by admin Discovery and available for the merchant bulk-upload flow.
 * Parses CSV into a review-queue shape. Excel can be converted to CSV first.
 */

export type ImportedProduct = {
  externalProductId: string;
  supplierSku?: string;
  name: string;
  category: string;
  description?: string;
  imageUrl?: string;
  currency?: string;
  unitCost?: number;
  minimumOrderQuantity: number;
  leadTimeDays?: number;
  stockStatus: string;
  externalStockQuantity?: number;
};

export function parseProductCsv(text: string): ImportedProduct[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      quoted = !quoted;
      continue;
    }

    if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += char;
  }

  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);

  if (rows.length < 2) {
    throw new Error("CSV must include a header row and at least one product row.");
  }

  const normalizeHeader = (value: string) =>
    value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

  const headers = rows[0].map(normalizeHeader);

  const aliases: Record<string, string[]> = {
    externalProductId: ["externalproductid", "externalid", "productid", "id"],
    supplierSku: ["suppliersku", "sku"],
    name: ["name", "productname", "title"],
    category: ["category", "productcategory", "type"],
    description: ["description", "desc"],
    imageUrl: ["imageurl", "image", "imageuri"],
    currency: ["currency", "currencycode"],
    unitCost: ["unitcost", "cost", "suppliercost", "price"],
    minimumOrderQuantity: ["minimumorderquantity", "moq"],
    leadTimeDays: ["leadtimedays", "leadtime"],
    stockStatus: ["stockstatus", "availability", "status"],
    externalStockQuantity: [
      "externalstockquantity",
      "stockquantity",
      "quantity",
      "qty",
    ],
  };

  const indexFor = (key: string) =>
    headers.findIndex((header) => aliases[key]?.includes(header));

  const required = ["name", "category"];
  for (const key of required) {
    if (indexFor(key) < 0) {
      throw new Error(
        `CSV is missing required column: ${key}. Required columns are name and category.`
      );
    }
  }

  const get = (values: string[], key: string) => {
    const position = indexFor(key);
    return position < 0 ? "" : (values[position] || "").trim();
  };

  return rows.slice(1).map((values, index) => ({
    externalProductId: get(values, "externalProductId") || `IMP-${Date.now()}-${index}`,
    supplierSku: get(values, "supplierSku") || undefined,
    name: get(values, "name"),
    category: get(values, "category"),
    description: get(values, "description") || undefined,
    imageUrl: get(values, "imageUrl") || undefined,
    currency: get(values, "currency") || undefined,
    unitCost: get(values, "unitCost") === "" ? undefined : Number(get(values, "unitCost")),
    minimumOrderQuantity:
      get(values, "minimumOrderQuantity") === ""
        ? 1
        : Number(get(values, "minimumOrderQuantity")),
    leadTimeDays:
      get(values, "leadTimeDays") === ""
        ? undefined
        : Number(get(values, "leadTimeDays")),
    stockStatus: get(values, "stockStatus") || "unknown",
    externalStockQuantity:
      get(values, "externalStockQuantity") === ""
        ? undefined
        : Number(get(values, "externalStockQuantity")),
  }));
}
