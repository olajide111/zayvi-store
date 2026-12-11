import PrintfulMappingTable from "@/components/admin/PrintfulMappingTable";

/** Hammy SKU to Printful variant, approved artwork and placement. Read-only checks; nothing is ordered. */
export default function PrintfulMappingsPage() {
  return (
    <main className="mx-auto max-w-[1500px] p-4 sm:p-6">
      <h1 className="text-xl font-semibold">Printful variant mapping for Hammy</h1>
      <p className="mt-1 max-w-3xl text-sm text-[#52635b]">
        Every sellable colour and size, with its Hammy SKU, Printful variant, approved artwork and print placement. Use the checks to confirm availability,
        production cost, shipping and delivery time. The UK is the first market; nothing here creates, confirms or pays an order.
      </p>
      <PrintfulMappingTable />
    </main>
  );
}
