# Content-Security-Policy draft (4 December 2026)

**In plain words.** A Content-Security-Policy (CSP) is a rule list the website gives the browser: "only run scripts from these places, only show frames from these places". If an attacker ever manages to inject a script into a page, the browser refuses to run it. Zayvi has none yet. Team Two wrote the rule list as tested code, but **did not switch it on**, because turning it on can break the checkout if a needed site is missing. That decision and the rollout belong to Team One.

## What is in the draft
`lib/security/csp.ts` builds the policy text. `tests/csp-builder.test.ts` checks it (8 tests). Nothing imports it yet, so the live behaviour is unchanged.

| Rule | Setting | Why |
| --- | --- | --- |
| Scripts | own site, Square payment script, a per-request nonce | Stops injected scripts. The nonce lets Next.js's own inline scripts run. |
| Eval | never in production | Development only (hot reload). |
| Frames | own site and Square; nobody else may frame Zayvi | Matches the existing `X-Frame-Options: SAMEORIGIN`. Theme previews use same-site frames. |
| Plugins, `<base>`, form targets | none / own site / own site | Closes three common tricks. |
| Connections | own site, Square, AWS Cognito (London) | The only outside calls the browser makes. |
| Pictures | any https site, data and blob | Supplier feeds supply image links from many hosts, so this cannot be a short list yet. |
| Fonts | own site | `next/font` serves Google fonts from Zayvi itself. |
| Styles | own site and inline | Many components use style attributes. Scripts are the real risk. |
| Square sandbox | only when asked for | Preview only, never live. |

## Decisions for Team One
1. **Nonce or not.** A nonce is the strong option, but it makes every page render per request, which costs more server time and loses some caching. Without a nonce the policy must allow inline scripts, which is much weaker. Suggested path: start without a nonce in report-only mode, then decide using the cost model in `lib/cost/`.
2. **Report-only first.** Use `Content-Security-Policy-Report-Only` for at least two weeks on Preview and then production traffic, fix every real violation, then enforce. Use `cspHeaderName(true)`.
3. **Report endpoint.** Pass `reportUri`. Needs a small route that logs reports, rate limited. Not built, because it belongs next to the Vercel firewall work.
4. **Add the header** in `next.config.ts` (static, no nonce) or in `proxy.ts` (needed for a nonce). Do not do this without a Preview test of: checkout with Square, admin login, theme studio frames, supplier portal, product pictures.
5. **Pictures from any https host** keeps the checkout from breaking but is loose. Tighten once supplier image hosts are known (`extraImageOrigins`).
6. If PayPal's browser script is ever added, its hosts must be added first. Today PayPal is only called from the server.

## Limits
Written from reading the code for outside hosts. It has not been run in a browser against the live pages, so expect a few report-only findings.
