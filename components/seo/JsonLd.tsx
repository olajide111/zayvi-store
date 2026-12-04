import { safeJsonLd } from "@/lib/seo/site";

/** Server component: renders structured data. The JSON is escaped so it cannot close the script tag. */
export default function JsonLd({ data }: { data: Record<string, unknown> | null }) {
  if (!data) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(data) }} />;
}
