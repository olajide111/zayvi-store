"use client";

import { useEffect, useState } from "react";
import {
  isUsablePermissionNote,
  loadPermissionNote,
  MAX_PERMISSION_LENGTH,
  savePermissionNote,
} from "@/lib/discovery/photo-permission";

/** Lets the owner save one permission note, so supplier photos can be approved in one click. */
export default function PhotoPermissionPanel({ onChange }: { onChange: (note: string) => void }) {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const note = loadPermissionNote();
    setText(note);
    setSaved(note);
    onChange(note);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function save() {
    const ok = savePermissionNote(text);
    setFailed(!ok);
    const note = ok ? text.trim() : "";
    setSaved(note);
    onChange(note);
  }

  const usable = isUsablePermissionNote(text);
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 text-sm" aria-label="Supplier photo permission">
      <div className="font-semibold">Supplier photo permission</div>
      <p className="mt-1 text-xs text-[#52635b]">
        Save the written permission you hold to use the supplier&apos;s photos (for example, the date and
        wording of CJ&apos;s reply). With it saved, each product shows &quot;Approve with supplier photo&quot;, and the
        photo comes in automatically. The original photo link is kept so you can restore it later.
        This only records permission you already have. It does not give you any.
      </p>
      <textarea
        rows={2}
        maxLength={MAX_PERMISSION_LENGTH}
        aria-label="Photo permission note"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="mt-2 w-full rounded-lg border border-[#9eafa3] p-2 text-base"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!usable && text.trim().length > 0}
          onClick={save}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
        >
          Save note
        </button>
        <span className="text-xs text-[#52635b]" role="status">
          {failed
            ? "Could not save in this browser."
            : saved
              ? "Saved in this browser only."
              : text.trim() && !usable
                ? "Write a little more (10 characters or more)."
                : "Nothing saved."}
        </span>
      </div>
    </section>
  );
}
