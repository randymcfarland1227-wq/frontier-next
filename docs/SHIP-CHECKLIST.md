# Ship checklist (every change)
1. `npm run check` passes (types, lint baseline 3/3, saved keys filed, class names, design check, tests). Design rules and tokens: `docs/design-system.md`.
2. Look at it in: single view · split view · phone width (≈390px) · day mode · night mode. No sideways page scroll; nothing cut off; long panes scroll inside their cap.
3. If it touched size: measure `getBoundingClientRect` heights before/after (site row ≈40, All row ≈41, On Deck row ≈34, focus card ≈88) and keep them.
4. If it saves anything: it is filed in `lib/dataRegistry.ts` and, if `cloud`, merged in `lib/syncState.ts`.
5. If it writes outside the browser (TickTick, sheet, Gmail, Worker): say so in the PR and test with one harmless item.
6. Restore any test data you created; close browser tabs.
7. Design critique + accessibility review on what changed (design-system §6), and every pop-out it touched opened in night and day.
