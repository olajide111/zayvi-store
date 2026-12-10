/** Turns a supplier's run-on description into highlights, specifications and box contents. Never invents text. */
export type FormattedDescription = {
  intro: string;
  points: string[];
  specs: Array<{ label: string; value: string }>;
  box: string;
  raw: string;
};

/** Only these well-known labels start a new specification, so words inside a value are never split off. */
const SPEC_LABELS = [
  "Product Category", "Product Name", "Category", "Style", "Function", "Structure", "Shape", "Cup accessories",
  "Accessories", "Colou?r", "Capacity", "Material", "Size", "Weight", "Dimensions?", "Packing", "Type", "Brand",
  "Pattern", "Feature", "Features", "Applicable \\w+", "Origin", "Item", "Model", "Voltage", "Power", "Quantity",
].join("|");

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

function between(text: string, start: RegExp, end: RegExp | null): { found: string; rest: string } {
  const match = start.exec(text);
  if (!match) return { found: "", rest: text };
  const from = match.index + match[0].length;
  const tail = text.slice(from);
  const stop = end ? end.exec(tail) : null;
  const found = stop ? tail.slice(0, stop.index) : tail;
  const rest = text.slice(0, match.index) + (stop ? " " + tail.slice(stop.index) : "");
  return { found: clean(found), rest: clean(rest) };
}

export function formatDescription(input: string | null | undefined): FormattedDescription {
  const raw = clean(input || "");
  let text = raw;

  const sizeInfo = between(text, /Size information\s*:/i, null);
  text = sizeInfo.rest;
  const box = between(text, /Package (?:Content|Contents|Includes?)\s*:/i, /Size information\s*:/i);
  text = box.rest;
  const spec = between(text, /Specifications?\s*:/i, null);
  text = spec.rest;

  const overview = text.replace(/^Overview\s*:\s*/i, "");
  const parts = overview.split(/(?:^|\s)\d{1,2}\.\s+(?=\S)/).map(clean).filter(Boolean);
  const hasList = /(?:^|\s)1\.\s+\S/.test(overview) && parts.length >= 2;
  const intro = hasList ? (/^\d/.test(overview) ? "" : parts[0]) : overview;
  const points = hasList ? (/^\d/.test(overview) ? parts : parts.slice(1)) : [];

  const specs: Array<{ label: string; value: string }> = [];
  if (spec.found) {
    const labelRe = new RegExp(`(?:^|\\s)(${SPEC_LABELS})\\s*:\\s*`, "gi");
    const marks: Array<{ label: string; start: number; end: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = labelRe.exec(spec.found))) marks.push({ label: m[1], start: m.index, end: m.index + m[0].length });
    marks.forEach((mark, i) => {
      const value = clean(spec.found.slice(mark.end, i + 1 < marks.length ? marks[i + 1].start : undefined));
      if (value) specs.push({ label: mark.label, value });
    });
  }

  const boxText = box.found.replace(/\s*(?:Product picture|picture)\s*:?\s*$/i, "").trim();
  return { intro, points, specs: specs.length >= 2 ? specs : [], box: boxText, raw };
}
