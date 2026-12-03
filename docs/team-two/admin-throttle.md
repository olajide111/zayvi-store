# Admin sign-in hardening (admin-throttle)

## For the owner (plain language)

### What was weak
- **Unlimited guesses.** Anyone could try passwords against the admin sign-in page as fast as they liked. With one shared admin password, that is the main risk.
- **A small hint about the password.** The old check stopped early when a guess was the wrong length, so in theory an attacker could time responses to learn how long the password is.
- **No way to sign everyone out.** Signing out only cleared the cookie in your own browser. If someone copied a session cookie, it stayed valid for up to 12 hours unless you changed the admin password.
- **The `?next=` link on /admin** was checked and is safe: it only accepts a few fixed words (`dashboard`, `setup`, `product-images`, `payments`), never a web address, so it cannot send you to another site. It is now covered by tests.

### What changed
- **Lockout after 5 wrong passwords in 15 minutes** from the same connection. The sign-in page then says, for example, "Too many attempts. Try again in 15 minutes." If it keeps happening, each lockout is twice as long (15 min, 30 min, 1 hour, up to 24 hours).
- **A cap across everyone.** If more than 100 wrong passwords arrive from all connections together within 15 minutes, sign-in pauses for everyone until that window ends. This stops an attack spread across many addresses. The trade-off is that during such an attack you may also have to wait.
- **Each wrong guess takes a little longer** (0.4 seconds). A correct password is never slowed down.
- **The password check no longer gives away the password's length.**
- **"Wrong password" always looks the same,** whatever the reason.
- **Optional "sign everyone out" switch** (see below). Nothing changes until you use it.

### What you still need to do
1. **Use a long, unique admin password** (at least 16 characters, or 4 to 5 random words, not used anywhere else). The lockout slows guessing down; a strong password is what actually makes it hopeless.
2. **Add a Vercel firewall rate-limit rule** for `/api/admin/session` (for example, 10 POST requests per minute per IP, then block or challenge). This is the real protection. The in-app lockout is a backup, because each Vercel server copy keeps its own count (see limits below). Team Two did not change any Vercel settings.
3. **Optional: `ZAYVI_ADMIN_SESSION_EPOCH`.** Add this environment variable in Vercel with any random value (for example `2026-12-a`). To sign out every admin session at once without changing the password, change the value (for example to `2026-12-b`) and redeploy. Setting it the first time also signs everyone out once. If you never set it, sessions work exactly as before.

### Limits you should know about
- The lockout counters live in the memory of each running server copy. On Vercel there can be several copies, and they restart, so the limit is **best effort**, not exact.
- If you lock yourself out, you have to wait for the time shown (the right password is also refused during a lockout). Restarting or redeploying clears the counters.
- Off Vercel (for example local development), all visitors share one counter, so the lockout is stricter there, never looser.

---

## Developer notes

### Files
- `lib/admin-login-guard.ts` (server only): `adminPasswordMatches`, `identifyAdminClient`, `adminClientKey`, `createMemoryAdminLoginLimiter`, `attemptAdminLogin`, the `ADMIN_LOGIN_LIMITS` constants and the process-wide `adminLoginLimiter`.
- `lib/admin-sign-in.ts` (client-safe): `adminSignInDestination` (the `next` allow-list), `adminSignInErrorMessage` / `adminTooManyAttemptsMessage` (429 copy for the form), `ADMIN_WRONG_PASSWORD`.
- Edited: `app/api/admin/session/route.ts` (uses the guard; 429 + `Retry-After` + `Cache-Control: no-store`), `app/admin/page.tsx` (destination logic moved to the helper, same mapping), `components/admin/AdminSignIn.tsx` (one line: uses the 429-aware message; same `role="alert"` paragraph, no layout change), `lib/admin-auth.ts` (optional epoch in the session signing key).
- Tests: `tests/admin-login-hardening.test.ts` (12 tests, clock and sleep injected, no real waiting), registered at the end of `scripts/test-store-access.mjs`.

### Password comparison
Both the supplied and the configured password are hashed with domain-separated SHA-256 (32 bytes each) and compared with `crypto.timingSafeEqual`. There is no length check before the compare. An empty supplied password never matches. The password and its digest are never logged or stored.

### Limiter behaviour
- Order: limiter `check` (locked → 429 without checking the password) → compare → on success `recordSuccess` (deletes only that client's record, no delay) → on failure `recordFailure`, fixed delay, then 401, or 429 if this failure triggered a lockout.
- Per client: fixed 15-minute window from the first failure; the 5th failure locks for `15 min × 2^(lockouts−1)`, capped at 24 h. Lockout history is forgotten after 24 h without failures.
- Global: fixed 15-minute window, 100 failures, then 429 for all callers until the window ends.
- Memory: at most 5,000 tracked clients; expired records are pruned, then the stalest are evicted.
- Client key: HMAC-SHA256 of the address with a random per-process key. Raw addresses are not stored.

### Client address assumption
Only `x-vercel-forwarded-for` is read, and only when `VERCEL=1`, matching `lib/merchant-preview-connection.ts`. It must be a single valid IP. `x-forwarded-for` and `x-real-ip` are never read, because browsers can set them. Missing or invalid values fall into one shared `untrusted-connection` bucket (fails safe). This assumes Vercel's edge overwrites `x-vercel-forwarded-for`; Team One should confirm that at the deployed ingress, as already noted in `docs/preview-owner-activation.md`.

### Why not the existing owner limiter
`lib/owner-rate-limit.ts` (`OwnerLimitStore.consume(action, keyHash)`) counts every request for four fixed owner actions in one-minute windows and is backed by a PostgreSQL proposal that is not deployed. The admin login needs failure-only counting, reset on success, escalating lockouts and a `Retry-After` value, which that interface cannot express. The new `AdminLoginLimiter` interface (`check`, `recordFailure`, `recordSuccess`) is small so a durable store can implement it later.

### Proposed durable store (proposal only, no migration added)
For Team One, if a shared limit across server copies is wanted:

```sql
-- PROPOSAL ONLY. Not a migration. Would live in a private schema, owned by a non-login role.
CREATE TABLE zayvi_admin_auth.login_failures (
  key_hash      char(64)    PRIMARY KEY,  -- HMAC of client address with a stable deployment secret; 'global' row for the ceiling
  window_start  timestamptz NOT NULL,
  failures      integer     NOT NULL DEFAULT 0 CHECK (failures >= 0),
  lockouts      integer     NOT NULL DEFAULT 0 CHECK (lockouts >= 0),
  locked_until  timestamptz,
  last_failure  timestamptz NOT NULL
);
CREATE INDEX ON zayvi_admin_auth.login_failures (last_failure);
-- Access only through SECURITY DEFINER functions: check_login(key_hash), record_failure(key_hash), record_success(key_hash),
-- using database time and atomic upserts (same pattern as database/proposals/owner-rate-limits.sql), plus a bounded purge.
```

The HMAC key would need to be a stable deployment secret (not per process) so all copies agree. A Vercel firewall rule is cheaper and still recommended first.

### Session epoch
`ZAYVI_ADMIN_SESSION_EPOCH`, when non-empty, is mixed into the HMAC key that signs the `zayvi_admin_session` cookie. Unset or empty gives exactly the previous key, so existing sessions stay valid. Cookie name, format and 12-hour lifetime are unchanged. `proxy.ts` and the admin pages use the same `isAdminSessionCookieValid`, so a change applies everywhere after redeploy.
