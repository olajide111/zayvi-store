"use client";

import { ChevronDown, Globe } from "lucide-react";
import Form from "next/form";
import type { ContentMarket } from "@/lib/storefront-content";
import { marketDetails } from "@/lib/storefront-market";
import styles from "./market-picker.module.css";

export default function MarketPicker({ action, market, markets, label = "Market", allowAll = false, fields = {} }: {
  action: string;
  market?: ContentMarket;
  markets: readonly ContentMarket[];
  label?: string;
  allowAll?: boolean;
  fields?: Readonly<Record<string, string>>;
}) {
  if (markets.length === 1 && !allowAll && market === markets[0]) {
    const { name, currency } = marketDetails[markets[0]];
    return (
      <div className={styles.marketPicker}>
        <span>{label}</span>
        <span className={styles.marketValue}><Globe size={16} aria-hidden />{name} <small>{currency}</small></span>
      </div>
    );
  }

  return (
    <Form action={action} scroll={false} className={styles.marketPicker}>
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <label className={styles.marketPicker}>
        <span>{label}</span>
        <span className={styles.marketControl}>
          <Globe className={styles.marketGlobe} size={16} aria-hidden />
          <select name="market" value={market ?? ""} onChange={event => event.currentTarget.form?.requestSubmit()}>
            {allowAll && <option value="">All markets</option>}
            {!allowAll && !market && <option value="" disabled>Choose a market</option>}
            {markets.map(code => {
              const { name, currency } = marketDetails[code];
              return <option key={code} value={code}>{name} · {currency}</option>;
            })}
          </select>
          <ChevronDown className={styles.marketChevron} size={16} aria-hidden />
        </span>
      </label>
      <noscript><button className={styles.apply} type="submit">Apply</button></noscript>
    </Form>
  );
}
