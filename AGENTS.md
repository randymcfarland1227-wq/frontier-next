# AGENTS.md — Randy's Life Hub (repo `frontier-next`)

Read this whole file before you touch anything. Randy uses this site every day with his real money,
tasks and debts in it. A careless push breaks his live site and can write wrong data into his Google Sheet.

For how the hub fits together (goals → focus cards → lists → tasks, Doing Now, TickTick, Daily Brief, sync), read `docs/HUB_SCHEME.md`.

## Read first, every task (in this order)
1. This file.
2. **`docs/design-system.md`**: tokens, shared parts, how a theme covers the whole site, and Randy's design rules
   (section 1) as hard requirements. Any change that shows on screen works from it.
3. **Life Hub history** (memory `/channel_private/life-hub-history.md` in Randy's Claude project, or the history the
   brief gives you): what was already asked for and fixed in the area you're touching, so it doesn't come back.

## How to do the work (Randy, Dec 30: "it will do one part of the ask well and than half ass the other part")
1. **Split his ask into numbered parts**, every part he wrote, before you start. Write the list in your notes and PR.
2. Do each part fully. A part you can't finish is said plainly, not quietly dropped or half done.
3. Keep every existing function. Use the shared parts (`Section`, `Dialog`, `.sk-btn.is-prominent`, `MenuRow`,
   `SegTabs`, a chunked picker) and tokens. Never type a colour, font size, radius or shadow into a component.
4. A new pop-out uses `Dialog` (portals into `.sk-app`). A theme change covers every token in day and night and
   every pop-out (design-system §5 coverage list).

## Before you show Randy anything (all of these, every time)
1. `node scripts/check-design.mjs`: must print `design: ok`. Contrast of every token pair in all 8 looks, no new
   typed-in colours, no white/yellow button, no pop-out portalled to `<body>`. No install needed. Never run
   `--write-baseline` to make a failure go away.
2. `npm run check` and `npm run build:pages` (below). If you can't install packages, say so.
3. Open it in a browser in **night AND day**, Classic and the active theme, at phone width and split view.
   **Open every pop-out, menu and sheet the change touched**, and look at each.
4. Run a design critique (design:design-critique) and an accessibility pass (design:accessibility-review) on what you
   changed, then check it against every rule in design-system §1. Fix what Randy would push back on first.
5. Re-read his ask. Show new looks at true size beside the old.
6. **Report part by part**: for each numbered part, what you did and how you checked it. Nothing is "ready" until
   every part is. Say what you could NOT check.

## What this is
- React + TypeScript + Vite single-page app, deployed to GitHub Pages.
- **Live:** https://randymcfarland1227-wq.github.io/frontier-next/
- **A push to `main` IS a live deploy, with writes ON** (the site edits his Radall Google Sheet and his
  Cloudflare cloud backup). There is no staging.
- `CLAUDE.md` describes the older `frontier` repo; the rules there still apply, but its URLs are old.
  `LIFE_HUB.md` explains how the pieces work (newest notes at the bottom).

## Hard rules (do not break these)
1. **Work on a branch and open a PR. Never push to `main`.** Randy (or his Claude chat) merges.
2. **Never touch his data.** Don't edit, clear or "clean up" localStorage, the Worker backup
   (`/api/state`, `/api/debts`), the Radall sheet (id `19rw8MAYTZ70Qy2GFAi0DaCGdsp7hQc67l8nkvw17jQk`),
   TickTick or Move OS. Don't mark anything paid, done, hidden or deleted for him.
3. **Never read, print or handle his backup / sync key.**
4. **Don't deploy anything else:** no `wrangler` / `npm run deploy` (Worker), no `clasp` (Apps Script
   in `apps-script/`). If a change needs those, stop and say so in the PR.
5. **Don't rewrite or reformat big files.** `app/components/MoneyPage.tsx` is very large; make small,
   targeted edits. No mass renames, no prettier runs over the repo, no dependency upgrades.
6. **Merges only combine.** `lib/syncState.ts` runs on both the Worker and the browser; never add code
   that overwrites the backup. Only real completions count (`isRealCompletion`).
7. **Every new localStorage key must be listed in `lib/dataRegistry.ts`** (with `backup: 'cloud' |
   'device' | 'cache'`), or `npm run check` fails.
8. Ask (in the PR description) before changing product decisions: wording Randy chose, area ids in
   `public/data/focus-areas.json` (ids never change), money rules, what counts as overdue/paid.

## Before you open the PR (all must pass)
```
npm ci
npm run check        # tsc + lint baseline (3 errors / 3 warnings already known — don't add any) + saved-keys + class names + design check + tests
npm run build:pages
```
Say in the PR exactly what you changed, what you tested, and what you could NOT test.

## Money logic that is easy to get wrong
- **Subscriptions:** a sub's sheet row holds its LAST charge date. This month's charge is a projected
  copy (`projected: true` in `lib/money.ts`). A sub row dated in an earlier month is history, not
  overdue (`moneyDues`). Paying a sub crosses out its sheet row (`crossOffEdit`).
- **Hub subscriptions** (`lib/lifeSubs.ts`): charges dated before the sub was added don't count.
- **Taxes / Legal** (`app/components/OutstandingView.tsx` `outstandingParts`): private debt file
  liability items + hand-added `own:` items from `lib/finFindings.ts` (e.g. the two Monongalia County
  tax tickets, which step up each month via `schedule`). Totals skip `unverified` items — keep it that way.
- **Sheet writes** go through the Mail Sync Apps Script (`apps-script/LifeHubMoney.gs`, ops like
  `addRows`). Don't change cell positions or sheet block names; the sheet layout is fragile.
- **Site tab tasks** come from each site's snapshot (`lifehub-source-snapshots`). Hiding a task on Life
  Hub (`lib/siteMoves.ts` `removeItem`) never changes the source site.

## Randy's style rules
- Plain words, no jargon. No walls of identical boxes. Item text first; tools go in right-click /
  long-press menus. Money "at a glance" bar is never sticky. No pure white backgrounds.
- No half-finished features: if you can't finish something, leave it out and say so.
