# Vercel daily limit, commercial use and hosting options

Written by Team Two. Plain language first, details after. Nothing here has been
changed on Vercel, AWS or DNS. The owner decides.

## The short version

1. **The daily limit was self-inflicted.** The free (Hobby) plan allows 100
   deployments a day. Every pushed branch builds a Preview, so a busy day of
   pull requests uses all 100 and the builds you actually need are refused.
   Upgrading to Pro (done) removes the limit; see the update below.
2. **Commercial use is a separate question.** Check Vercel's
   [fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)
   (not read by Team Two) before a live, selling store runs on Hobby. Pro is
   the plan made for commercial use.
3. **Decide the long-term host before launch.** Options are below.

## Update (4 December 2026)

The owner upgraded to Vercel Pro (6,000 deployments a day), so the daily limit
is no longer a problem. The build-skip script from the first version of this
note was removed again. `main` already carries a `vercel.json` with
`git.deploymentEnabled` that controls which branches build; that file is the
one to keep, and two competing files would conflict when the dashboard branch
is merged into `main`.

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
