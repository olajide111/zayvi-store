# API route security review (4 December 2026)

**In plain words.** Zayvi has 86 web endpoints ("API routes"). Team Two read how each one decides who is calling. No critical hole was found. Every admin route checks the admin login. Every supplier route is tied to the logged-in supplier. The few public routes are public on purpose. Below are the small things worth fixing, and a new CI check that stops a future route being shipped open by accident.

## What was checked
- All 86 routes classified: admin, supplier portal, supplier API key, signed webhook, shopper (public), merchant and owner sign-in, developer sandbox.
- For the supplier portal, the AWS Lambda code was read to confirm a supplier cannot change another supplier's offers or purchase orders. Both updates filter by `supplier_id` taken from the session, not from the request.
- Cookies, redirects, signature checks and error messages.

## Good
- Admin cookie is HttpOnly, Secure, SameSite=Strict, which also blocks cross-site request forgery.
- Supplier sessions are signed (HMAC), compared in constant time, expire after 8 hours; viewers cannot write.
- Square webhook checks the signature, caps size at 64 KB and re-reads the payment from Square instead of trusting the message.
- Kredal webhook is signed and only runs in test mode on the Preview origin.
- Shopper "order status" needs a signed cookie tied to the order, so order numbers cannot be guessed to read other orders.
- Merchant/owner sign-in: pinned HTTPS origin, `__Host-` cookies, Origin check on POST, return address resolved against the pinned origin (no open redirect), and switched off unless fully configured.

## To fix (none urgent, all Team One's files)
1. **Supplier feed and stock sync have no size limit in the web layer** (`app/api/vendor-feed/v1/ingest`, `app/api/vendor-inventory/v1/sync`). A valid supplier could post a very large list. Cap the number of items (the Lambda caps some other lists at 50), and reject bodies over a few hundred KB.
2. **Supplier API key attempts are not rate limited.** Keys are long random strings, so guessing is not realistic, but add a Vercel firewall rate limit on both paths anyway (same task as the admin login rate limit).
3. **Supplier sessions cannot be revoked** before the 8 hours end, because the session is a signed cookie with nothing stored on the server. If a supplier account is suspended, the Lambda re-checks the account (`resolveActiveVendorAccount`), which covers writes; reads such as the context and feed-history routes should do the same.
4. **Backend error text is passed to the supplier** on the ingest, sync and vendor update routes. The Lambda already returns short codes for server errors, so today this is fine; keep it that way.
5. **The supplier signing secret is `ZAYVI_UPLOAD_SECRET`**, shared with uploads. Signatures are separated by a `vendor:` prefix so they cannot be swapped, but a separate secret is cleaner. Changing it needs AWS and Vercel access, so it is Team One's.

## New safety net
`tests/api-route-auth-coverage.test.ts` fails CI if any route has no login or signature check and is not on a short reviewed list of public routes. A route added to that list needs a reason. Admin routes cannot be added except sign-in itself.

## Limits
Reading code is not a penetration test. Routes were judged by their checks, not attacked. Lambda code was read only for the supplier paths.
