"use client";

import { useState } from "react";

import { parseTrendsCsv, summariseInterest, type SearchInterest } from "@/lib/discovery/search-interest";
import { saveInterest } from "@/lib/discovery/search-interest-storage";

const field = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-[#9eafa3] bg-white px-3 py-2 text-base text-[#172a21] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#215241]";

export const DIRECTION_TEXT = { rising: "Rising", steady: "Steady", falling: "Falling", unknown: "Not enough data" } as const;

/** Paste a Google Trends CSV per product word. Kept in this browser only. Search interest is not sales. */
export default function SearchInterestPanel({ saved, onChange }: { saved: SearchInterest[]; onChange: (next: SearchInterest[]) => void }) {
  const [term, setTerm] = useState("");
  const [csv, setCsv] = useState("");
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");

  function add(event: React.FormEvent) {
    event.preventDefault();
    const parsed = parseTrendsCsv(csv, term.trim() || undefined);
    if (!parsed.ok) {
      setProblem(parsed.error);
      setMessage("");
      return;
    }
    const next = [...saved.filter((entry) => entry.term !== parsed.interest.term), parsed.interest];
    const stored = saveInterest(next);
    onChange(next);
    setProblem("");
    setMessage(stored ? `Saved "${parsed.interest.term}" in this browser.` : "Added for now, but this browser would not save it.");
    setTerm("");
    setCsv("");
  }

  function remove(name: string) {
    const next = saved.filter((entry) => entry.term !== name);
    saveInterest(next);
    onChange(next);
  }

  return (
    <details className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <summary className="cursor-pointer text-base font-semibold">Search interest (Google Trends, free)</summary>
      <div className="mt-3 max-w-3xl space-y-3 text-sm leading-6 text-[#34443b]">
        <p>
          This shows whether people are searching for a product more or less than before. It is <strong>not a sales figure</strong>, so it
          does not change the score. It appears as its own column.
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open trends.google.com, choose your country, search one product word (for example &quot;water bottle&quot;) and pick &quot;Past 12 months&quot;.</li>
          <li>Click the download arrow on &quot;Interest over time&quot;, open the .csv file, copy everything and paste it below.</li>
        </ol>
        <form onSubmit={add} className="space-y-3">
          <label className="block font-medium">
            Product word (optional, taken from the file if empty)
            <input className={field} value={term} onChange={(e) => setTerm(e.target.value)} maxLength={60} />
          </label>
          <label className="block font-medium">
            Pasted Google Trends file
            <textarea className={field} rows={5} value={csv} onChange={(e) => { setCsv(e.target.value); setProblem(""); }} />
          </label>
          {problem ? <p role="alert" className="font-medium text-red-800">{problem}</p> : null}
          {message ? <p role="status" className="font-medium text-emerald-900">{message}</p> : null}
          <button type="submit" className="min-h-11 rounded-lg bg-[#215241] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#215241]">
            Save search interest
          </button>
        </form>
        {saved.length ? (
          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
            {saved.map((entry) => {
              const summary = summariseInterest(entry.points);
              return (
                <li key={entry.term} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span><strong>{entry.term}</strong>: {DIRECTION_TEXT[summary.direction]}, {summary.weeks} weeks</span>
                  <button type="button" onClick={() => remove(entry.term)} className="min-h-11 px-2 text-sm font-semibold underline">Remove</button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
