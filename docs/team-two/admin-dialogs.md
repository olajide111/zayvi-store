# Admin pop-ups and the hand cursor

## For the owner (plain language)

- Every question Zayvi asks you in Admin, and in the vendor portal, now appears as a proper Zayvi window instead of the grey box your browser used to show. Examples: marking a supplier verified, approving a product and setting its price, rejecting a return, receiving stock, revoking access.
- The window has clearly named buttons. Dangerous ones (reject, revoke, cancel) are red, and a plain question starts on the safe choice so pressing Enter cannot do something destructive by accident.
- If something is required or wrong (a blank rejection reason, a price that is not a number), the message appears next to that box and nothing is sent. Escape or Cancel always closes it without changing anything.
- Approving a discovery product now asks for the price and the note in one window, not two in a row.
- Everything you can click now shows the hand cursor, and anything switched off shows a "not allowed" cursor.
- No data, payment, supplier or publishing rule changed. Only how the questions look.

## For developers

- `components/admin/useAdminDialog.tsx`: `const ask = useAdminDialog()`, then `await ask.confirm(...)`, `await ask.prompt(...)` or `await ask.form(...)`, and render `{ask.dialog}` once in the page. Cancel, Escape or leaving the page resolves to `false` / `null`, so a promise never hangs.
- It uses a native `<dialog>` with `showModal()` (focus trap and Escape for free), labelled fields, inline `role="alert"` errors, 44px targets.
- Fields support `required`, `validate`, `inputMode`, `multiline`, `type: "date"`.
- Existing server-side checks are unchanged; each page keeps its own validation after the dialog as a second guard.
- `app/globals.css` (base layer): pointer for links, buttons, selects, summaries, checkbox and radio labels, `role=button/tab/menuitem`; `not-allowed` for disabled controls. A `cursor-*` utility on one element still wins.
- `tests/admin-dialog.test.tsx` fails if `window.prompt/confirm/alert` comes back anywhere in `app`, `components` or `lib`.
