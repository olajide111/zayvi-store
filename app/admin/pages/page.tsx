"use client";

import { useEffect, useState } from "react";

type Page = {
  id: string;
  title: string;
  slug: string;
  body: string;
  status: "draft" | "published";
  updatedAt: string;
};

const STORAGE_KEY = "zayvi-custom-pages-v1";

const seed: Page[] = [
  {
    id: "about",
    title: "About",
    slug: "about",
    body: "Tell customers who you are and why they should trust your store.",
    status: "draft",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "contact",
    title: "Contact",
    slug: "contact",
    body: "How customers can reach you.",
    status: "draft",
    updatedAt: new Date().toISOString(),
  },
];

export default function CustomPagesPage() {
  const [pages, setPages] = useState<Page[]>([]);
  const [editing, setEditing] = useState<Page | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setPages(JSON.parse(raw));
        return;
      }
    } catch {}
    setPages(seed);
  }, []);

  useEffect(() => {
    if (pages.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pages));
    }
  }, [pages]);

  async function save(updated: Page) {
    const next = pages.map((p) =>
      p.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : p
    );
    setPages(next);
    setEditing(null);

    // Best-effort sync to temporary API (for storefront demo)
    if (updated.status === "published") {
      try {
        await fetch("/api/storefront/pages", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(updated),
        });
      } catch {
        // ignore — localStorage is the source of truth for now
      }
    }
  }

  function addPage() {
    const id = crypto.randomUUID();
    const newPage: Page = {
      id,
      title: "New page",
      slug: "new-page",
      body: "",
      status: "draft",
      updatedAt: new Date().toISOString(),
    };
    setPages((current) => [...current, newPage]);
    setEditing(newPage);
  }

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-5 py-5 md:px-9">
          <div>
            <div className="text-xs text-gray-400">Workspace / Storefront</div>
            <h1 className="mt-1 text-xl font-semibold text-[#17251e]">Custom Pages</h1>
          </div>
          <div className="flex gap-2">
            <button
              onClick={addPage}
              className="rounded-lg bg-[#17251e] px-4 py-2 text-xs font-semibold text-white"
            >
              New page
            </button>
            <a
              href="/admin/dashboard"
              className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600"
            >
              Back
            </a>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1200px] px-5 py-8 md:px-9">
        <div className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
          <div className="text-sm font-semibold text-blue-800">Pages editor</div>
          <p className="mt-1 text-xs leading-5 text-blue-700">
            Create About, Contact, policies or any page. Published pages are available at /{"{slug}"} on the storefront.
            Persistence is local + temporary API — database table is the next step for other teams.
          </p>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            {pages.map((page) => (
              <div key={page.id} className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold">{page.title}</div>
                    <div className="mt-1 text-xs text-gray-400">/{page.slug}</div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      page.status === "published"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {page.status}
                  </span>
                </div>
                <p className="mt-3 line-clamp-2 text-xs text-gray-500">{page.body}</p>
                <button
                  onClick={() => setEditing(page)}
                  className="mt-4 text-xs font-semibold text-[#31543b] hover:underline"
                >
                  Edit
                </button>
              </div>
            ))}
          </div>

          {editing && (
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <h2 className="text-sm font-semibold">Edit {editing.title}</h2>
              <label className="mt-4 block text-xs font-medium text-gray-500">Title</label>
              <input
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
              />
              <label className="mt-4 block text-xs font-medium text-gray-500">Slug</label>
              <input
                value={editing.slug}
                onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
              />
              <label className="mt-4 block text-xs font-medium text-gray-500">Content</label>
              <textarea
                value={editing.body}
                onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                rows={10}
                className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
              />
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => save({ ...editing, status: "published" })}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
                >
                  Publish
                </button>
                <button
                  onClick={() => save({ ...editing, status: "draft" })}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold"
                >
                  Save draft
                </button>
                <button onClick={() => setEditing(null)} className="text-xs text-gray-500">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
