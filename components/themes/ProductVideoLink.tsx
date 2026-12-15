import { Play } from "lucide-react";
import { parseProductVideoLink } from "@/lib/product-video";

export default function ProductVideoLink({ href }: { href?: string }) {
  const link = parseProductVideoLink(href);
  if (!link) return null;
  return (
    <a className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4"
      href={link} target="_blank" rel="noopener noreferrer">
      <Play size={16} aria-hidden="true" /> Watch product video
    </a>
  );
}
