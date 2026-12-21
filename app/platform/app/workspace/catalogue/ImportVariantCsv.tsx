"use client";

import { useRef, useState } from "react";
import { maxVariantCsvSize, parseMerchantVariantCsv } from "@/lib/merchant-variant-import";
import type { MerchantVariant } from "@/lib/merchant-variants";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";

export default function ImportVariantCsv({ onImport }: { onImport: (variants: MerchantVariant[]) => string | undefined }) {
  const [csv, setCsv] = useState("");
  const [notice, setNotice] = useState<{ error?: string; message?: string }>({});
  const fileRequest = useRef(0);
  return (
    <details className={workspace.variantImport}>
      <summary>Import size variants</summary>
      <p>Use the columns <code>size,sku,stock</code>. Matching SKUs are updated. Sizes missing from the file stay in the draft.</p>
      <label>CSV file
        <input type="file" accept=".csv,text/csv" onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          const request = ++fileRequest.current;
          if (file.size > maxVariantCsvSize) {
            setNotice({ error: "Use a CSV file of 4 KB or less." });
            return;
          }
          try {
            const content = await file.text();
            if (fileRequest.current === request) {
              setCsv(content);
              setNotice({});
            }
          } catch {
            if (fileRequest.current === request) setNotice({ error: "Could not read the CSV file. Try pasting its contents." });
          }
        }} />
      </label>
      <label>Or paste CSV
        <textarea rows={4} maxLength={maxVariantCsvSize} value={csv}
          placeholder={"size,sku,stock\nSmall,PRODUCT-S,8"} onChange={event => {
            fileRequest.current++;
            setCsv(event.target.value);
            setNotice({});
          }} />
      </label>
      <button type="button" className={styles.secondary} disabled={!csv.trim()} onClick={() => {
        const result = parseMerchantVariantCsv(csv);
        if ("error" in result) {
          setNotice({ error: result.error });
          return;
        }
        const error = onImport(result.variants);
        setNotice(error ? { error } : { message: `${result.variants.length} CSV rows ready. Review the sizes and save product details to apply them.` });
      }}>Review imported sizes</button>
      {notice.error && <p role="alert">{notice.error}</p>}
      {notice.message && <p role="status">{notice.message}</p>}
    </details>
  );
}
