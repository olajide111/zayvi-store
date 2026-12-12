import { normalizeSupplierFeedRows } from "./supplier-feed-csv";

export function parseSupplierXml(text: string) {
  if (/<!DOCTYPE/i.test(text)) throw new Error("XML document types are unsupported.");

  const document = new DOMParser().parseFromString(text, "application/xml");
  const root = document.documentElement;
  if (document.querySelector("parsererror") || root.tagName !== "products" || root.namespaceURI) {
    throw new Error("Use a valid XML document with a products root.");
  }

  const products = Array.from(root.children);
  if (products.length === 0 || products.some(product => product.tagName !== "product" || product.namespaceURI)) {
    throw new Error("XML must contain at least one product inside products.");
  }

  const fields = new Set<string>();
  const items = products.map(product => {
    const values = new Map<string, string>();
    for (const field of Array.from(product.children)) {
      const name = field.tagName.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!name || field.namespaceURI || field.children.length || values.has(name)) {
        throw new Error("Use one plain XML element per product field.");
      }
      fields.add(name);
      values.set(name, field.textContent ?? "");
    }
    return values;
  });

  const columns = Array.from(fields);
  return normalizeSupplierFeedRows(columns, items.map(item => columns.map(column => item.get(column) ?? "")), "XML");
}
