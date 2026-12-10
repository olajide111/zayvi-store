import PrintfulPanel from "@/components/admin/PrintfulPanel";

/** Print-on-demand drafts. Nothing here confirms, pays or ships an order. */
export default function PrintfulPage() {
  return (
    <main className="mx-auto max-w-2xl p-4 sm:p-6">
      <h1 className="text-xl font-semibold">Printful print-on-demand</h1>
      <p className="mt-1 text-sm text-[#52635b]">
        Check the Printful connection and create a draft order. A draft is not confirmed, not paid and not made until
        you confirm it in Printful yourself.
      </p>
      <PrintfulPanel />
    </main>
  );
}
