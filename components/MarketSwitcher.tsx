"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ContentMarket } from "@/lib/storefront-content";
import { marketDetails, marketPath, type StorefrontMarketSettings } from "@/lib/storefront-market";

export default function MarketSwitcher({ market, settings, guides = false, compact = false, previewPath, previewSearch = "" }: {
  market: ContentMarket;
  settings: StorefrontMarketSettings;
  guides?: boolean;
  compact?: boolean;
  previewPath?: string;
  previewSearch?: string;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const canSwitch = settings.showSwitcher && settings.enabledMarkets.length > 1;

  useEffect(() => {
    if (!canSwitch) return;

    function dismissOutside(event: PointerEvent) {
      const details = disclosure.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    }

    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [canSwitch]);

  if (!canSwitch) {
    return compact ? <span className="inline-flex min-h-11 items-center px-1.5 text-xs font-semibold" aria-label={`Ships to ${marketDetails[market].name}`}>{market === "GB" ? "UK" : "NG"}</span> : null;
  }

  const menuClassName = `absolute top-full z-[910] mt-1 w-48 rounded-lg border border-[#dfe6e1] bg-white p-1.5 text-[#172a21] shadow-lg ${guides || compact ? "right-0" : "left-1/2 -translate-x-1/2"}`;
  const optionClassName = "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2 text-left font-semibold hover:bg-[#edf4ee] focus-visible:outline-2 focus-visible:outline-[#215241]";
  const otherMarkets = settings.enabledMarkets.filter(code => code !== market);

  return (
    <nav aria-label="Shipping country" className={guides ? "ml-auto text-xs" : "text-xs"}>
      <details ref={disclosure} className="group relative"
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
            event.currentTarget.open = false;
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }}>
        <summary aria-label={compact ? `${previewPath ? "Previewing" : "Ship to"} ${marketDetails[market].name}. Change country` : undefined}
          className={`flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 [&::-webkit-details-marker]:hidden ${guides || compact ? "hover:bg-[#e7edf8]" : "hover:bg-white/10"}`}>
          {!compact && <span>Ship to</span>}
          <span className="font-semibold">{compact ? market === "GB" ? "UK" : "NG" : marketDetails[market].name}</span>
          <ChevronDown size={14} aria-hidden="true" className="motion-safe:transition-transform group-open:rotate-180" />
        </summary>
        {previewPath ? (
          <div className={menuClassName}>
            <p className="px-2 py-2 font-semibold">Preview country</p>
            {otherMarkets.map(code => (
              <Link key={code} href={marketPath(previewPath, code) + previewSearch} className={optionClassName}
                onClick={() => { if (disclosure.current) disclosure.current.open = false; }}>
                <span>{marketDetails[code].name}</span>
                <span className="font-normal text-[#52635b]">{marketDetails[code].currency}</span>
              </Link>
            ))}
          </div>
        ) : (
          <form action="/storefront/change-market" method="post" className={menuClassName}>
            {guides && <input type="hidden" name="from" value="guides" />}
            {compact && <p className="px-2 py-2 font-semibold">Ship to</p>}
            {otherMarkets.map(code => (
              <button key={code} type="submit" name="market" value={code} className={optionClassName}>
                <span>{marketDetails[code].name}</span>
                <span className="font-normal text-[#52635b]">{marketDetails[code].currency}</span>
              </button>
            ))}
          </form>
        )}
      </details>
    </nav>
  );
}
