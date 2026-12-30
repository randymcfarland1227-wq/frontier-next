# Life Hub design system

Every Life Hub change works from this page. It names the shared parts (tokens and components), how a theme must
cover the whole site, Randy's design rules as hard requirements, and the checks a change must pass before Randy
sees it. It builds on `docs/DESIGN-SCALE.md` (densities, panel recipe, long panes) and `docs/SHIP-CHECKLIST.md`.

Why it exists (Randy, Dec 30): fixes he already asked for kept coming back, and tasks did one part of an ask well
and half-did the rest. Most repeats had one root cause: a colour or style typed straight into one component instead
of taken from a shared token, so a theme or a fix never reached it (the + quick add pop-out keeping old colours, the
white and yellow button, the washed-out night sidebar).

Plain words used here:
- **Token**: a named value (a CSS variable like `--sk-ink`) that every part reads. Change the token, everything changes.
- **Typed-in colour**: a colour written straight into a rule (`#1a2034`, `rgba(...)`) instead of a token. Themes can't reach it.
- **Contrast ratio**: how much text stands out from what's behind it. 4.5 to 1 is the web standard (WCAG 2.1 AA) for
  normal text, 3 to 1 for large titles and for outlines of controls.
- **Portal**: drawing a pop-out at the top of the page so a blurred panel can't trap or clip it.

---

## 1. Randy's rules (hard requirements)

A change that breaks one of these is not ready, however good the rest is. From his own words, Aug to Dec 2026
(memory, `life-hub-history.md`, and the design profile he shared Dec 30).

**Layout and space**
1. Full screen width. No wide empty margins left or right.
2. Fit the working view on one screen: one line per item, labels beside the content, no scroll for a small thing.
   Empty sections shrink or disappear. Cards line up at their edges.
3. Sections are collapsible and remember how he left them (`Section`, `ListHead`, `FoldGroup`). But anything he
   needs daily is never hidden behind extra clicks.
4. Layout comes from what the content is (money, fitness, Marvel each tell their own story), while tabs inside one
   section share one format.

**Readability**
5. The same kind of text is the same size everywhere. Use the type tokens and densities (section 3), never a new
   `font-size` for an existing role. Bold needs a reason; no heavy bold everywhere.
6. Things that are different must look different: list titles vs tasks, tabs vs sub-tabs, buttons vs plain text.
7. No grey, washed-out text, no narrow fonts. Every text/background pair passes contrast (section 6).
8. Technical words get a plain explanation next to them.

**Colour**
9. Rich, deep, saturated colour with one meaning per colour (Needs, Done, Open, Habit… section 3.1).
10. No muted or pastel "Easter" tones, no pink or fuchsia headers, no orange at night, no plain or pure white boxes.
11. Night mode is near-black with dark (black) edges, never white lines.
12. Use a theme's whole palette across the parts, not 90% one colour (Art Deco "took the gold and ran with it").

**Buttons and controls**
13. Never a white button with a yellow background, edge or offset shadow, anywhere. A main action is
    `.sk-btn.is-prominent`, the one shared glass button. Never give a main button its own fill or offset shadow.
14. Glassy, smooth, stylized. Motion is smooth and eased (`app/sticker/smooth.css`, `lib/motion.ts`), never "stop motion".

**Choosing and opening**
15. Never one giant list of options (no long `<select>`). Show options on click in a pop-out grouped into chunks,
    like the segments of a clock (section 4.4).
16. Every item, amount and card opens a pop-out with its full story, without leaving the page.
    Complete from the list, drag to reorder, right-click / long-press for everything else (`MenuRow`).
17. Task titles are the short action only ("Call Affirm"). Amounts, dates, numbers and details go in the item's pop-out.

**Themes**
18. A theme covers the entire site: every page, panel, pop-out, menu, sheet, tab bar, form field and button, day and
    night. Not only the panels in a preview (section 5).
19. A theme has a central plot or story world with spirit and soul (Gatsby's party, Christmas at the North Pole),
    not a vague mood.
20. No cheap hand-drawn clip art. Base the art on real references: real photos, objects, artwork (credit the licence).
21. Personality lives in scenery and colour; the working parts (rows, forms, numbers) stay clean.

**How the work is done**
22. Every part of an ask is done fully. Split the ask into numbered parts and answer each (AGENTS.md).
23. Fixes he already asked for never come back. Read `life-hub-history.md` before touching an area.
24. Keep every existing function in a redesign.
25. Make changes obvious; "it looks the exact same" is a failure. Show new looks at true size beside the old, as
    real visual options, not descriptions. Judge fonts by samples in place, not by name.
26. Nothing gets lost or reverts, and phone and Mac show the same thing (data rules in AGENTS.md).

---

## 2. How the styles are built

| Layer | File | What it holds |
|---|---|---|
| Old shell tokens | `app/globals.css` `:root` | `--bg --surface --ink --muted --line --accent`. Older Money views and forms (`.bal-btn`, `.gr-btn`, `.mny-btn`) still use these. |
| Life Hub tokens | `app/sticker/sticker.css` top, `.sk-app` + `.frontier-shell[data-color-mode="dark"] .sk-app` | Every `--sk-*`, `--gl-*`, `--sk-primary-*`, `--sk-glass-*` token (section 3). |
| Design scale | end of `sticker.css` | Densities and panel recipe (`docs/DESIGN-SCALE.md`). |
| Theme packs | `app/sticker/themes.css` | `--tp-*` tokens per pack × mode, and the shared rules that paint sidebar, header, tiles and section titles. |
| Art Deco recolour | `app/sticker/theme-deco-recolor.css` | GENERATED by `scripts/build-deco-recolor.py`: every typed-in colour in the app re-mapped under `html[data-pack="deco"]`. Re-run after any stylesheet change. |
| Art Deco finish | `app/sticker/theme-deco.css` | Deco values for every `--sk-*` / `--gl-*` / `--tp-*` token, plus finishing rules. Loads last and wins. |
| Colours in code | `lib/themeTint.ts` `tint()` | Same Deco (and Magician) mapping for colours set in `.tsx`/`.ts`. |
| The Magician recolour | `app/sticker/theme-magician-recolor.css` | GENERATED by `scripts/build-magician-recolor.py`, same method on the card's palette under `html[data-pack="magician"]`. Re-run after any stylesheet change. |
| The Magician finish | `app/sticker/theme-magician.css` | Art Deco's coverage moved onto the card's colours, plus its own shapes (The Arbor): velvet-table panels, arched gilt tarot cards, ledger rows, name-plate titles. Day keeps the deep cards (the shell stays dark, `life-hub.tsx`); only the backdrop turns to the garden. |
| Sword in the Stone | `app/sticker/theme-camelot-recolor.css`, `theme-camelot.css`, `camelot-story.css`, `camelotScene.ts`, `app/components/CamelotStory.tsx` | Pack `camelot`. Recolour GENERATED by `scripts/build-camelot-recolor.py` (also turns 5 to 40px rounded corners into 2px edges); finish file sets every token and the blade-cut shapes; story = dashboard sword. Re-run the script after any stylesheet change. |

Look selection: `html[data-pack="classic|aurora|comic|deco|magician|camelot"]` picks the look (Classic, Christmas, Comic, Art Deco
1927, The Magician, The Sword in the Stone); `.frontier-shell[data-color-mode="dark"]` picks night. Import order (`app/life-hub.tsx`): sticker →
themes → deco-recolor → deco → magician-recolor → magician → camelot-recolor → camelot → camelot-story → smooth.

---

## 3. Tokens

Use these names. A new part reads tokens; it never types a colour, font size, radius or shadow of its own.

### 3.1 Colour roles (`--sk-*`)
| Token | Job |
|---|---|
| `--sk-ink` | Main text |
| `--sk-ink-2` | Second line of a row (must still pass 4.5 to 1; not "grey") |
| `--sk-page` / `--sk-grid` | Page background and its grid lines |
| `--sk-paper` | Solid box background (never as a fill inside glass; it's see-through there) |
| `--sk-side` | Soft inset panel (goal cards, side blocks) |
| `--sk-line` / `--sk-edge` | Divider lines / strong outlines |
| `--sk-hover` / `--sk-wash` | Hover tint / soft wash |
| `--sk-tint` | Tappable text and focus ring (blue text = tappable, nothing else) |
| `--sk-on-fill` | Text on a coloured fill |
| `--sk-alert` / `--sk-alert-ink` | Warning fill / warning text |
| Meaning colours | `--sk-needs` (+ `-soft`), `--sk-done`, `--sk-open`, `--sk-habit`, `--sk-sched`, `--sk-focus`, `--sk-ground`, `--sk-marvel`, `--sk-ops`, `--sk-role`, `--sk-vent`. One meaning each; don't borrow one for decoration. |
| Money kinds | `--sk-cash --sk-credit --sk-owed --sk-due --sk-save --sk-shop --sk-plan --sk-sub` |

### 3.2 Glass (`--gl-*`, `--sk-glass-*`)
| Token | Job |
|---|---|
| `--gl-panel-bg/-border/-shadow` | Big glass panel (Daily Brief, Doing Now). A new glass area joins the `:is(#sk-brief, #sk-focus …)` list; it doesn't copy the rules. |
| `--gl-group-a/-b/-mixa/-mixb/-border/-shadow` | Group inside a panel, tinted by its meaning colour `--skf` |
| `--gl-row-bg/-border/-shadow` | One row inside a group |
| `--sk-glass-rim/-shadow/-lift/-disc/-track/-on` | Small glass controls (chips, switches, sidebar discs) |

### 3.3 Main button (`--sk-primary-*`)
`--sk-primary-fill`, `-fill-hi` (hover), `-rim`, `-tx`, `-glow`. Light glass in day, dark glass at night and in the
always-dark pop-outs. Change the look here, nowhere else.

### 3.4 Type (`--sk-*` font tokens, DM Sans + Unbounded)
| Token | Size at comfy | Use |
|---|---|---|
| `--sk-large` | 34 | Page greeting |
| `--sk-title` | 22 | Section and pop-out titles |
| `--sk-figure` | 36 | Big numbers |
| `--sk-headline` | 17 / 600 | Group heads |
| `--sk-body` | 16 | Row titles, body |
| `--sk-label` | 15 / 600 | Field labels, tabs |
| `--sk-secondary` | 14 | Second lines |
| `--sk-caption` | 12 / 600 | Tags, counts |

Densities (`.sk-d-comfy`, `.sk-d-compact`, `.sk-d-tight`) re-set these; add a section to a density instead of
setting sizes (DESIGN-SCALE §1). Write `font: var(--sk-body)`, never `font-size: 13.5px`.

### 3.5 Space, shape, depth
- Spacing: `--sk-s1` 4 · `--sk-s2` 8 · `--sk-s3` 12 · `--sk-s4` 16 · `--sk-s5` 24 · `--sk-s6` 40.
- Corners in use today (no tokens yet): 999px pills, 8–12px rows and buttons, 18–20px groups and pop-outs, 26px panels.
  Pick from these; don't add a new radius.
- Pop-out layer: `.sk-dialog-back` at z-index 60. Glass blur 22px on panels, 26px on header pop-outs.

### 3.6 Theme pack tokens (`--tp-*`, themes.css)
`--tp-base --tp-bg` page; `--tp-side --tp-side-paint --tp-side-tx --tp-side-edge --tp-side-glow` sidebar;
`--tp-nav-on --tp-nav-on-tx` current page; `--tp-accent`; `--tp-hero* --tp-greet-glow` Home header;
`--tp-ro-base --tp-ro-mix --tp-ro-tx --tp-ro-shadow` header tiles; `--tp-t1…t5` tile colours (Needs, Done, Open,
Focus, Habits); `--tp-head --tp-head-tx --tp-head-glow` section title bars. Art Deco adds `--dc-*` (its palette).

---

## 4. Components (use these; don't rebuild them)

### 4.1 Section and folds
`Section` (`app/sticker/kit.tsx`): every top-level block. Head = chevron + title + summary; remembers folded state
(`useFold`, `app/components/Collapsible.tsx`). Inside: `ListHead` (foldable list heading) and `FoldGroup`.
Every new block folds.

### 4.2 Row
`Row` (kit): `[lead check/dot] [title / second line] [trailing value] [chevron if it opens]`. Completion = `Circle`.
Tools go in the right-click / long-press menu (`MenuRow`, `app/components/RowMenu.tsx`), not as visible button rows.

### 4.3 Pop-outs
- **`Dialog`** (`app/sticker/Dialog.tsx`) is the one pop-out: portals into `.sk-app`, closes on Esc and backdrop,
  focuses once. Use it for anything new.
- **Portal rule**: a pop-out opened from inside a glass panel MUST portal into `.sk-app` (backdrop-filter traps
  `position: fixed`, which broke the Needs-you pop-out). Never portal to `document.body`: themes can't reach it.
  Only the full-screen Motivate and Bedtime overlays do, on purpose, with their own palette.
- **No blur inside a pop-out sheet** that hosts other pop-outs (it would trap them).
- **Two families today** (an inconsistency, section 7): paper pop-outs (`.sk-dialog`, light in day) and always-dark
  glass pop-outs (`.mqa-pop .qa-pop .sk-bfu-pop .sk-send-pop .lp-pop .sk-dir-pop .yt-pop .sk-hum-pop .cs-card
  .yt-view`). A new always-dark pop-out must be added to the dark `--sk-primary-*` list in sticker.css AND to the
  same list in the Deco files, or its button and colours stay un-themed.

### 4.4 Chunked picker (rule 15)
Options open on click in a pop-out, in labelled chunks (by site, by kind, by time of day), with search when long.
Today there are several copies: `ChunkPicker` in `FocusCards.tsx` and in `MoneyQuickAdd.tsx`, the chunks in
`QuickAdd.tsx` and `SendTo.tsx`. Copy the closest one's look until they're merged into one shared part. Never a
long `<select>`.

### 4.5 Buttons
| Kind | Class | Use |
|---|---|---|
| Main action | `.sk-btn.is-prominent` | One per form or pop-out. Shared glass; no own fill. |
| Normal | `.sk-btn` | Other actions |
| Quiet | `.sk-btn.is-quiet` | Low-key actions (Cancel, Undo) |
| Danger | `.sk-btn.is-danger` | Delete |
| Icon | `.sk-btn.is-icon` | Square icon button |
Older families still on screen: `.bal-btn`, `.gr-btn`, `.mny-btn` (globals.css, white `--surface`), Motivate's solid
purple `.mv-btn`, Bedtime's moonlight `.bt-btn`. Don't copy them for new work.

### 4.6 Other shared parts
`SegTabs` (every tab row), `SearchPick` (type-to-find), `CapPane` (long panes scroll inside a cap), `Tag`, `Dot`.

---

## 5. Themes: covering the whole site

A theme is done only when **every token in section 3** has a value for that pack in **both** day and night, and
nothing typed-in shows through. Recipe (from Art Deco, the first full-coverage pack):

1. Set every `--sk-*`, `--gl-*`, `--sk-primary-*`, `--sk-glass-*` and `--tp-*` token under
   `html[data-pack="<pack>"] .frontier-shell[data-color-mode="dark"] .sk-app` and `…:not([data-color-mode="dark"]) .sk-app`.
2. Cover typed-in colours: today only Art Deco has a recolour pass (`build-deco-recolor.py` + `tint()`). A new pack
   needs the same (generalise the script and `tint()` to take a palette), or its pop-outs keep old colours.
3. Cover the always-dark pop-outs list (4.3) and the old shell tokens (`--surface`, `--ink`, `--line` in Money views).
4. Use the palette richly: each panel, group and pop-out part gets its own colour from the palette (Deco PR #278).
5. Story world and real references (rules 19, 20).
6. Check with the coverage list below, in day AND night, before showing Randy.

**Coverage list** (open every one): sidebar (wide + slim) · phone tab bar · Home header + 5 tiles + their pop-outs
(Needs You, Done Today, Open, Direction, Habits & Tasks) · section title bars · Daily Brief · Doing Now & Sites
(All, Jots, site tabs) · task pop-out (every part: Day, Locked, Before, Notes, Subtasks, Worksheet, ••• menu) ·
round + quick add (Self and Money sides, every chunk) · Money quick add · right-click menus · confirm pop-outs ·
Needs-you inbox · project pop-out · Money (Classic + New look, every tab) · Worksheet (1/2/4) · Map (Sites, Agent runs,
2027) · Why pages (Goals, Logs, Being) · Look menu · empty states · form fields · focus rings.

---

## 6. Checks before Randy sees anything

Run in this order and report each by number (AGENTS.md has the gate):

1. **`node scripts/check-design.mjs`**: contrast of every token pair in all 8 looks (4 packs × day/night),
   typed-in colours (may only go down), the banned white/yellow button, pop-outs portalled to `<body>`. Plain Node,
   no install. `--report` prints everything. The baseline (`scripts/design-baseline.json`) lists older debts; only
   rewrite it with `--write-baseline` when Randy has okayed it, never to hide a new problem.
2. **`npm run check` and `npm run build:pages`** (needs `npm ci`, which needs Randy's yes in a cloud session).
3. **Browser pass**: night AND day, Classic AND the active pack; open every pop-out and menu the change touched;
   phone width (~390px) and split view; no sideways scroll; nothing cut off.
4. **Design critique** (design:design-critique): first impression, usability, hierarchy, consistency with this page,
   accessibility. Then hold the result against every rule in section 1 and write down what Randy would push back on.
5. **Accessibility** (design:accessibility-review): contrast of anything new, visible focus, keyboard (Tab, Enter,
   Esc), touch targets 44px on phone, labels on fields, reduced motion respected.
6. **Show it at true size beside the old** (rule 25).

What the script can't see: colours over a photo or moving scene (it tests against the pack's base colour), colours
mixed in `color-mix()`, and rules a pack adds for one part (like Deco's jewel tiles). The browser pass covers those.

---

## 7. Audit, Dec 30 2026 (what's inconsistent today)

Numbers from `node scripts/check-design.mjs --report` on main at 9ecdb82.

| # | Finding | Why it matters | Fix direction |
|---|---|---|---|
| 1 | **Theme coverage differs by pack.** Christmas and Comic paint only sidebar, header, tiles and section titles (themes.css says so); everything inside stays Classic. Only Art Deco covers the whole site. | Breaks rule 18 for 2 of 3 themes. | Give each pack the full token set + recolour pass (section 5). |
| 2 | **~4,200 typed-in colours in 70 files** (sticker.css 1,309, globals.css 780, scene art ~530, year-timeline 110, completion-log 87, being 86, money-quick-add 86). | Each one is a spot a theme or fix can't reach. Deco needed a 2,080-line generated file to chase them. | Move to tokens as areas are touched; the check stops new ones. |
| 3 | **Two token sets**: old `--surface/--ink/--line` (globals.css, white surfaces) vs `--sk-*`. Classic Money views and `.bal-btn/.gr-btn/.mny-btn` use the old one. | Plain white boxes (rule 10) and a second style in Money. | Map old tokens onto `--sk-*` inside `.sk-app`. |
| 4 | **Two pop-out families** (paper `.sk-dialog` with a 2px flat edge vs always-dark glass), each pop-out with its own background and backdrop (5 different backdrop values). | Pop-outs look different from each other; new ones get missed by themes. | One `--pop-*` token set and one dark-pop class every pop-out uses. |
| 5 | **Several chunk pickers** (FocusCards, MoneyQuickAdd, QuickAdd, SendTo) and 67 `<select>` drop-downs (18 in MoneyPage), not all long. | Rule 15; looks differ between pickers. | One shared `ChunkPicker`. |
| 6 | **Contrast misses (9):** Art Deco day main button text 3.0 to 1; Art Deco current page in sidebar 3.1 to 1 (day and night); Art Deco night text on Needs colour 4.1; Comic night current page 3.4; Comic night header tiles 4.25; Comic day sidebar text 4.5 (just under); Christmas day and Comic day second-line text on glass over the sky (2.5 and 4.3). | Rule 7; the night sidebar problem Randy caught late. | Darken those fills or lighten text; each is one token. |
| 7 | **29 different corner sizes, 48 font sizes typed in (1,859 `font-size` rules vs 321 using type tokens).** | Rule 5 ("inconsistent text size" was his biggest gripe). | Radius tokens; move sizes to type tokens/densities. |
| 8 | **Night glass edges are light** (white at 16–18% on dark), while Randy wants dark edges at night. | Rule 11. | Night `--gl-*-border` and `--sk-glass-rim` toward black. Ask Randy with a side-by-side first. |
| 9 | **Fonts**: DM Sans + Unbounded app-wide; Randy rejected DM Sans in the first Life Hub. Art Deco uses Bodoni Moda + Josefin Sans. | Open question for Randy. | Show samples in place (rule 25). |
| 10 | `Dialog` doesn't return focus to the button that opened it, and doesn't keep Tab inside the pop-out. | Keyboard use. | Small fix in Dialog.tsx. |

What works well: one shared glass main button (no banned buttons left), one `Dialog` used in 33 places, every
pop-out found portals into `.sk-app`, foldable `Section` everywhere, densities, 57 reduced-motion rules, Classic
passes every contrast pair.
