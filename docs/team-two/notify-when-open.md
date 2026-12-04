# "Tell me when it opens" sign-up box

Plain-language note for the owner and for Team One. Status: **built, not deployed, not merged.** It
needs a database change and a Lambda deploy, which only Team One and the owner can do.

## What a visitor sees

A small box on the Preview storefront (in the basket panel and above the Default Store footer):
"Tell me when it opens". They type an email, tick a box saying they agree to be emailed once, and
press "Notify me". They see "Thank you". Nothing is emailed by this change; it only collects.

## What is stored

Only: email, market (UK or Nigeria) and the time. One row per email per market. Nothing else.
Rows are private to the tenant (row level security) and append only (no update or delete rights).

## How the owner sees sign-ups

Admin page **Insights > Opening-day sign-ups** (`/admin/storefront-interest`): totals per market, the
latest 500 (cards on a phone, a table on a larger screen) and a "Download as spreadsheet (CSV)" button.
Read-only. The CSV neutralises spreadsheet formulas. The same data is at
`GET /api/admin/storefront-interest` (admin login required; add `?format=csv` for the file).

## Deploy order (Team One, owner signs off first)

1. Apply `database/migrations/0034_storefront_interest.sql`. (Number 0033 is used by PR #197; 0034
   avoids a clash. If #197 does not land first, renumber or leave the gap.)
2. Deploy the Preview Lambda (`infra/lambda`). Until step 1 is done the route answers
   "Sign-ups are unavailable" and the form shows a friendly error.
3. Merge and deploy the frontend. Merging this before steps 1 and 2 shows a form that cannot save.

## Safety built in

- Public route, closed in production (`VERCEL_ENV=production` returns 503). To open it at launch, the
  owner decides and removes that check.
- Same-origin only, a consent tick is required, a hidden "honeypot" field catches simple bots, only
  validated fields are forwarded, and a repeat sign-up gets the same answer as a new one so the form
  cannot be used to check who has signed up.
- A hard cap of 5,000 sign-ups per market stops the table filling up.
- Listed on the public-routes guard with its reason.

## Not done, for Team One or the owner

- **No per-visitor rate limit.** Only the cap above. Add an API Gateway throttle or WAF rule.
- **Privacy wording.** Add a link to the privacy notice next to the tick box and say who holds the
  list. A solicitor or the owner should check UK and Nigeria data-protection wording.
- **Removing someone on request** is a manual database task today.
- **Sending the "we are open" email** is not built. Pick the email tool first.
- The older `Newsletter` strip on the non-default storefront does not store anything. It could use
  this same route.
