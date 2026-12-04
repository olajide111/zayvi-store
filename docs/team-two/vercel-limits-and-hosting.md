# Vercel daily limit, commercial use and hosting options

Written by Team Two. Plain language first, details after. Nothing here has been
changed on Vercel, AWS or DNS. The owner decides.

## The short version

1. **The daily limit is self-inflicted.** The free (Hobby) plan allows 100
   deployments a day. Every pushed branch builds a Preview, so a busy day of
   pull requests uses all 100 and the builds you actually need are refused.
   This PR fixes that for free (see "What this PR changes").
2. **Commercial use is a separate question.** Check Vercel's
   [fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)
   (not read by Team Two) before a live, selling store runs on Hobby. Pro is
   the plan made for commercial use.
3. **Decide the long-term host before launch.** Options are below.

## What this PR changes

- Adds `vercel.json` with an "ignored build step" that runs
  `scripts/vercel-ignore-build.sh`.
- Builds only `main` and `zayvi-admin-dashboard`.
- A branch can still get a Preview in two ways: put `[vercel build]` in the
  commit message, or add the branch name to the Vercel environment variable
  `ZAYVI_VERCEL_BUILD_BRANCHES` (comma separated).
- To undo: delete `vercel.json`.

Not confirmed: whether a skipped build still counts toward the 100 a day.
Vercel's own guide describes skipped builds as cancelled builds, so it likely
does not, but watch the first busy day.

Needs the owner's approval because it changes how Vercel builds the project.
Team Two has not merged it.

## Options compared

| | Vercel Hobby (now) | Vercel Pro | Cloudflare Workers (OpenNext) | AWS |
|---|---|---|---|---|
| Cost | Free | $20 per developer seat per month; viewers free; base price not confirmed | Paid plan $5 per month plus usage | Not priced; backend already on AWS |
| Deployments per day | 100 | 6,000 | Not checked | Not applicable |
| Commercial use | Check fair use page | Intended for it | Check Cloudflare terms | Allowed (normal cloud terms) |
| Effort | None | Click upgrade | Real migration and testing | Largest set-up |
| Risks | Limit, commercial terms | Cost grows per seat | Some Node features partial; caching, images and bundle size need set-up; adapter lags new Next.js | You run more yourself |

Sources: [Hobby plan](https://vercel.com/docs/plans/hobby),
[Vercel on Cloudflare vs Vercel](https://vercel.com/kb/guide/next-js-on-vercel-vs-cloudflare)
(Vercel's own view, so it may lean towards Vercel),
[ignored build step guide](https://vercel.com/kb/guide/how-do-i-use-the-ignored-build-step-field-on-vercel).

## Suggested path (cost first)

1. Approve this PR now. Free, removes the daily-limit problem.
2. Before launch, either start the free Pro trial or test the storefront on a
   Cloudflare staging branch. Compare real cost and whether checkout, images
   and the admin all work.
3. Choose once, then move production in one planned step with the owner's
   sign-off on DNS and environment variables.

## Decisions for the owner

- Approve the ignored build step?
- Stay on Vercel (Pro) or test Cloudflare or AWS?
- Who owns the Vercel account and billing?
