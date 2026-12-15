import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";
import SupplierBuyingQueue from "../../platform/app/workspace/orders/SupplierBuyingQueue";
import workspace from "../../platform/app/workspace/workspace.module.css";

export const metadata: Metadata = { title: "Supplier export QA", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const orders: ComponentProps<typeof SupplierBuyingQueue>["orders"] = [1, 2].map(number => ({
  reference: `QA-ORDER-${number}`,
  currency: "GBP",
  delivery: {
    recipient: `Example Recipient ${number}`,
    line1: `${number} Example Road`,
    line2: "",
    city: "London",
    region: "",
    postcode: "SW1A 1AA",
    countryCode: "GB",
  },
  items: [{
    id: `qa-line-${number}`,
    name: `Example product ${number}`,
    quantity: number,
    source: {
      company: "Example Supplier",
      platform: "direct",
      url: `https://example.com/products/${number}`,
      variant: `QA-SKU-${number}`,
      itemCost: "10.00",
      shipping: "2.00",
    },
  }],
}));

export default function SupplierExportQaPage() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "codex/supplier-export-preview-qa") {
    notFound();
  }

  return (
    <main className={workspace.overview}>
      <h1>Supplier export QA</h1>
      <p>These two sample orders use fictional names and addresses.</p>
      <SupplierBuyingQueue orders={orders} />
    </main>
  );
}
