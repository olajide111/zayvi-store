"use client";

/**
 * One in-page dialog for every "are you sure?" and "type a note" step in Admin
 * and the vendor portal. It replaces the browser's own pop-ups (window.prompt
 * and window.confirm), which cannot be styled, cannot hold more than one field,
 * cannot show a message next to the field that needs fixing, and look like a
 * warning from the browser rather than part of Zayvi.
 *
 * Usage inside a client component:
 *
 *   const { dialog, confirm, prompt, form } = useAdminDialog();
 *   ...
 *   const note = await prompt({ title: "Verify this supplier", label: "Note", ... });
 *   if (note === null) return;           // the person cancelled
 *   ...
 *   return <main>...{dialog}</main>;     // render the dialog once
 *
 * Every function returns a promise that always settles: cancelling, pressing
 * Escape or leaving the page resolves to null (or false for confirm).
 */

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

export type DialogField = {
  name: string;
  label: string;
  initial?: string;
  hint?: string;
  placeholder?: string;
  multiline?: boolean;
  required?: boolean;
  inputMode?: "text" | "numeric" | "decimal";
  type?: "text" | "date";
  /** Return a plain-language problem, or null when the value is fine. */
  validate?: (value: string) => string | null;
};

export type FormRequest = {
  title: string;
  detail?: string;
  fields: DialogField[];
  submitLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  /**
   * Called when the person edits a field. Return values for OTHER fields to keep them in step
   * (for example price, profit and margin). Return null to change nothing.
   */
  derive?: (changed: string, values: Record<string, string>) => Record<string, string> | null;
  /** Live content shown under the fields, re-rendered as the values change. */
  summary?: (values: Record<string, string>) => ReactNode;
};

export type ConfirmRequest = {
  title: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
};

export type PromptRequest = Omit<FormRequest, "fields"> & { field: DialogField };

type Values = Record<string, string>;
type Pending = { request: FormRequest; resolve: (values: Values | null) => void };

const buttonBase =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2";
const cancelButton = `${buttonBase} border border-[#cbd8cf] bg-white text-[#215241] hover:bg-[#edf4ee] focus-visible:outline-[#215241]`;
const primaryButton = `${buttonBase} bg-[#17251e] text-white hover:bg-[#215241] focus-visible:outline-[#215241]`;
const dangerButton = `${buttonBase} bg-red-800 text-white hover:bg-red-900 focus-visible:outline-red-800`;
const fieldClass =
  "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-[#9eafa3] bg-white px-3 py-2 text-base text-[#172a21] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#215241] aria-[invalid=true]:border-red-700";

function DialogBody({ pending, close, baseId }: { pending: Pending; close: (values: Values | null) => void; baseId: string }) {
  const { request } = pending;
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(request.fields.map((field) => [field.name, field.initial ?? ""])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const firstField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const danger = request.tone === "danger";

  useEffect(() => {
    // A question with a field starts in the field; a plain question starts on the
    // safe choice, so Enter or Space never confirms something destructive by accident.
    (firstField.current ?? cancel.current)?.focus();
    firstField.current?.select?.();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    for (const field of request.fields) {
      const value = (values[field.name] ?? "").trim();
      if (field.required && !value) found[field.name] = `${field.label} is required.`;
      else if (field.validate) {
        const problem = field.validate(value);
        if (problem) found[field.name] = problem;
      }
    }
    setErrors(found);
    const firstProblem = request.fields.find((field) => found[field.name]);
    if (firstProblem) {
      document.getElementById(`${baseId}-${firstProblem.name}`)?.focus();
      return;
    }
    close(Object.fromEntries(request.fields.map((field) => [field.name, (values[field.name] ?? "").trim()])));
  }

  return (
    <form onSubmit={submit} noValidate>
      <h2 id={`${baseId}-title`} className="text-lg font-semibold tracking-tight">
        {request.title}
      </h2>
      {request.detail ? (
        <p id={`${baseId}-detail`} className="mt-2 text-sm leading-relaxed text-[#52635b]">
          {request.detail}
        </p>
      ) : null}
      {request.fields.map((field, index) => {
        const id = `${baseId}-${field.name}`;
        const error = errors[field.name];
        const described = [field.hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
        const shared = {
          id,
          name: field.name,
          value: values[field.name] ?? "",
          placeholder: field.placeholder,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": described,
          "aria-required": field.required ? true : undefined,
          className: fieldClass,
          onChange: (event: { target: { value: string } }) => {
            const next = event.target.value;
            setValues((current) => {
              const merged = { ...current, [field.name]: next };
              const extra = request.derive?.(field.name, merged);
              return extra ? { ...merged, ...extra, [field.name]: next } : merged;
            });
          },
        };
        return (
          <div key={field.name} className="mt-4">
            <label htmlFor={id} className="block text-sm font-semibold text-[#172a21]">
              {field.label}
              {field.required ? null : <span className="font-normal text-[#52635b]"> (optional)</span>}
            </label>
            {field.multiline ? (
              <textarea
                {...shared}
                rows={3}
                ref={index === 0 ? (node) => { firstField.current = node; } : undefined}
              />
            ) : (
              <input
                {...shared}
                type={field.type ?? "text"}
                inputMode={field.inputMode}
                autoComplete="off"
                ref={index === 0 ? (node) => { firstField.current = node; } : undefined}
              />
            )}
            {field.hint ? (
              <p id={`${id}-hint`} className="mt-1 text-xs text-[#52635b]">
                {field.hint}
              </p>
            ) : null}
            {error ? (
              <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium text-red-800">
                {error}
              </p>
            ) : null}
          </div>
        );
      })}
      {request.summary ? request.summary(values) : null}
      <div className="mt-6 flex flex-wrap gap-2 sm:justify-end">
        <button ref={cancel} type="button" className={cancelButton} onClick={() => close(null)}>
          {request.cancelLabel ?? "Cancel"}
        </button>
        <button type="submit" className={danger ? dangerButton : primaryButton}>
          {request.submitLabel ?? "Confirm"}
        </button>
      </div>
    </form>
  );
}

function DialogShell({ pending, close }: { pending: Pending | null; close: (values: Values | null) => void }) {
  const element = useRef<HTMLDialogElement>(null);
  const baseId = useId();

  useEffect(() => {
    const dialog = element.current;
    if (pending && dialog && !dialog.open) dialog.showModal();
    else if (!pending && dialog?.open) dialog.close();
  }, [pending]);

  return (
    <dialog
      ref={element}
      aria-labelledby={`${baseId}-title`}
      aria-describedby={pending?.request.detail ? `${baseId}-detail` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        close(null);
      }}
      className="fixed inset-0 m-auto max-h-[calc(100%_-_2rem)] w-[calc(100%_-_2rem)] max-w-[30rem] overflow-y-auto rounded-2xl border border-[#dfe6e1] bg-white p-5 text-[#172a21] shadow-2xl backdrop:bg-[#142e26]/45 sm:p-6"
    >
      {pending ? <DialogBody pending={pending} close={close} baseId={baseId} /> : null}
    </dialog>
  );
}

export function useAdminDialog(): {
  dialog: ReactNode;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  prompt: (request: PromptRequest) => Promise<string | null>;
  form: (request: FormRequest) => Promise<Values | null>;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const current = useRef<Pending | null>(null);

  const settle = useCallback((values: Values | null) => {
    const open = current.current;
    current.current = null;
    setPending(null);
    open?.resolve(values);
  }, []);

  // Leaving the page with a question open must not leave its promise hanging.
  useEffect(() => () => { current.current?.resolve(null); current.current = null; }, []);

  const form = useCallback(
    (request: FormRequest) =>
      new Promise<Values | null>((resolve) => {
        current.current?.resolve(null);
        const next = { request, resolve };
        current.current = next;
        setPending(next);
      }),
    [],
  );

  const confirm = useCallback(
    async (request: ConfirmRequest) => {
      const answer = await form({
        title: request.title,
        detail: request.detail,
        fields: [],
        submitLabel: request.confirmLabel ?? "Confirm",
        cancelLabel: request.cancelLabel,
        tone: request.tone,
      });
      return answer !== null;
    },
    [form],
  );

  const prompt = useCallback(
    async (request: PromptRequest) => {
      const { field, ...rest } = request;
      const answer = await form({ ...rest, fields: [field] });
      return answer === null ? null : (answer[field.name] ?? "");
    },
    [form],
  );

  return { dialog: <DialogShell pending={pending} close={settle} />, confirm, prompt, form };
}
