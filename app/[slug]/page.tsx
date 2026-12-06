"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

export default function CustomPage() {
  const params = useParams();
  const slug = String(params.slug || "");
  const [page, setPage] = useState<{ title: string; body: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    async function load() {
      try {
        const res = await fetch(`/api/storefront/pages?slug=${encodeURIComponent(slug)}`);
        if (!res.ok) throw new Error("Not found");
        const data = await res.json();
        setPage(data);
      } catch {
        setError("Page not found or not published.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8f8f6]">
        <div className="text-sm text-gray-500">Loading…</div>
      </div>
    );
  }

  if (error || !page) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8f8f6] p-6">
        <h1 className="text-xl font-semibold">Page not available</h1>
        <p className="mt-2 text-sm text-gray-500">{error || "This page has not been published yet."}</p>
        <Link href="/" className="mt-4 text-sm font-semibold text-[#31543b] hover:underline">
          Back to store
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f8f6]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-sm font-semibold text-[#17251e]">
            ← Store
          </Link>
          <div className="text-xs text-gray-400">/{slug}</div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight text-[#17251e]">{page.title}</h1>
        <div className="mt-6 whitespace-pre-line text-sm leading-7 text-gray-700">{page.body}</div>
      </main>
    </div>
  );
}
