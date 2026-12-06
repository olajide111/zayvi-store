import { NextResponse } from "next/server";

// Temporary in-memory store. Replace with database once pages table exists.
// Other teams: see docs/architecture/product-cleaning-and-pages-architecture.md
const pages = new Map<string, { title: string; slug: string; body: string; status: string }>();

// Seed defaults
pages.set("about", {
  title: "About",
  slug: "about",
  body: "We are building a considered multi-market store experience.",
  status: "published",
});
pages.set("contact", {
  title: "Contact",
  slug: "contact",
  body: "Email hello@zayvi.store — we aim to reply within one business day.",
  status: "published",
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug");

  if (slug) {
    const page = pages.get(slug);
    if (!page || page.status !== "published") {
      return NextResponse.json({ error: "Page not found" }, { status: 404 });
    }
    return NextResponse.json(page);
  }

  return NextResponse.json({
    pages: Array.from(pages.values()).filter((p) => p.status === "published"),
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  if (!body.slug || !body.title) {
    return NextResponse.json({ error: "slug and title required" }, { status: 400 });
  }
  pages.set(body.slug, {
    title: body.title,
    slug: body.slug,
    body: body.body || "",
    status: body.status || "draft",
  });
  return NextResponse.json({ ok: true });
}
