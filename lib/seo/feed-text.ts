import { formatDescription } from "../storefront-description";

/** Plain feed description: highlights then specifications, as sentences, capped at 5000 characters. */
export function formatDescriptionForFeed(raw: string, fallback: string): string {
  const d = formatDescription(raw);
  const parts: string[] = [];
  if (d.intro) parts.push(d.intro);
  parts.push(...d.points.map((point) => point.replace(/[.;]*$/, "") + "."));
  if (d.specs.length) parts.push(d.specs.map((spec) => `${spec.label}: ${spec.value}`).join("; ") + ".");
  if (d.box) parts.push(`In the box: ${d.box}.`);
  const text = (parts.join(" ") || d.raw || fallback).replace(/\s+/g, " ").trim();
  return (text || fallback).slice(0, 5000);
}
