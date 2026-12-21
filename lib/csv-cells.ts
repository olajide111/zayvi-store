/** Parse quoted commas, escaped quotes and either common line ending. */
export function csvCells(text: string, strict?: false): string[][];
export function csvCells(text: string, strict: true): string[][] | null;
export function csvCells(text: string, strict = false): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (quoted) {
      if (char === '"' && next === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        cell += char;
      }
      continue;
    }
    if (strict && closed && char !== "," && char !== "\n" && char !== "\r") return null;
    if (char === '"') {
      if (strict && cell.length) return null;
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
      closed = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
      closed = false;
    } else cell += char;
  }
  if (strict && quoted) return null;
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}
