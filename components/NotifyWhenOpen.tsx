"use client";

import { useId, useState, type FormEvent } from "react";

type Props = { market: "GB" | "NG" | string };

// Small "tell me when it opens" form. Collects an email and an explicit tick box, nothing else.
export default function NotifyWhenOpen({ market }: Props) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "saving") return;
    setState("saving");
    setMessage("");
    try {
      const response = await fetch("/api/storefront/interest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, market, consent, website }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data?.saved === true) {
        setState("saved");
        return;
      }
      setState("error");
      setMessage(typeof data?.error === "string" ? data.error : "Could not save that. Please try again.");
    } catch {
      setState("error");
      setMessage("Could not save that. Please try again.");
    }
  }

  if (state === "saved") {
    return (
      <section aria-labelledby={`${id}-title`} className="rounded-lg border border-[#c9d6cd] bg-[#f4f8f5] p-4 text-sm text-[#1f3a30]">
        <h2 id={`${id}-title`} className="font-semibold">Thank you.</h2>
        <p role="status" className="mt-1">We will email you once when ordering opens.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-lg border border-[#c9d6cd] bg-[#f4f8f5] p-4 text-sm text-[#1f3a30]">
      <h2 id={`${id}-title`} className="font-semibold">Tell me when it opens</h2>
      <p className="mt-1 text-[#52635b]">Ordering is not open yet. Leave your email and we will let you know.</p>
      <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
        <label className="block">
          <span className="font-medium">Email address</span>
          <input
            type="email" required autoComplete="email" inputMode="email" maxLength={160}
            value={email} onChange={(event) => setEmail(event.target.value)}
            className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-[#9eafa3] bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-[#215241]"
          />
        </label>
        {/* Honeypot: hidden from people and screen readers, bots fill it in. */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", height: 0, overflow: "hidden" }}>
          <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-5 w-5" />
          <span>Yes, email me once when ordering opens. I can ask to be removed at any time.</span>
        </label>
        <button
          type="submit" disabled={state === "saving" || !consent || !email.trim()}
          className="min-h-11 w-full rounded-lg bg-[#215241] px-3 font-semibold text-white disabled:opacity-50"
        >
          {state === "saving" ? "Saving…" : "Notify me"}
        </button>
        {state === "error" && <p role="alert" className="text-red-800">{message}</p>}
      </form>
    </section>
  );
}
