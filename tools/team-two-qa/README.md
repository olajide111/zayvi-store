# Team Two QA runner

`a11y-qa.cjs` takes screenshots and runs axe-core (WCAG 2.2 AA), sideways-scroll, tap-target, keyboard and reduced-motion checks on theme preview pages. `summarise.cjs` turns the JSON results into a table. See `docs/team-two/a11y-qa.md` for method and results.

Quick start (local only; never point it at production):

1. `npm install axe-core@4.10.2` in a folder OUTSIDE the repo and set `AXE_PATH` to its `axe.min.js`.
2. Start the app with made-up secrets: `ZAYVI_UPLOAD_SECRET=x ZAYVI_ADMIN_PASSWORD=y npx next dev -p 3111`.
3. Run with the same two values: `BASE_URL=http://localhost:3111 OUT_DIR=./qa-out AXE_PATH=... ZAYVI_UPLOAD_SECRET=x ZAYVI_ADMIN_PASSWORD=y node tools/team-two-qa/a11y-qa.cjs --themes=mayfair,camden`
4. `node tools/team-two-qa/summarise.cjs ./qa-out`

Options: `--views`, `--motion=expressive`, `--routes=/admin/themes,...`, `--quick`, `--interact`.
