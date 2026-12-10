"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export default function KredalConnectReturn() {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function confirm() {
      let result = "unconfirmed";
      try {
        const query = new URLSearchParams(window.location.search);
        const verification = await fetch("/api/admin/kredal/connection/return", {
          method: "POST",
          body: query,
          credentials: "same-origin",
          cache: "no-store",
          referrerPolicy: "no-referrer",
        });
        const outcome = (await verification.json()).result;
        if (["approved", "declined", "cancelled", "expired", "renewed"].includes(outcome)) result = outcome;
      } catch {
        // The Payments page can still refresh from Kredal.
      }
      window.location.replace("/admin/payments?kredalConnect=" + result);
    }
    void confirm();
  }, []);

  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="text-2xl font-semibold">Checking Kredal approval</h1>
      <p role="status" className="mt-2 text-sm">We’re confirming your connection with Kredal.</p>
      <Link className="mt-5 inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-semibold" href="/admin/payments">
        Go to Payments
      </Link>
    </main>
  );
}
