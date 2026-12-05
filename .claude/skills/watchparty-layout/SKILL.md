---
name: watchparty-layout
description: Use for ANY change to the watchparty live show UI (src/live/show/**, src/pages/LiveShowPage.tsx, inserts, settings panel styling). Loads the approved layout guide and the done-checklist.
---
# Watchparty layout

Read `design-system/LAYOUT-GUIDE.md` first (visual: `design-system/layout-guide.html`). It is owner-approved and binding; change it only with owner OK.

## Done checklist (per changed screen/component)
- [ ] Live players big; done/pre one quiet line; all starters visible; order live → done → pre
- [ ] Orange (`--live`) only for live, red zone, event reasons; team colour only on avatars + win bars
- [ ] Spacing from the 4px scale (4/8/12/16/20/24/32); radii 12/14/18
- [ ] Type from the guide's scale; weights ≤ 700; numerals Barlow Condensed, tabular
- [ ] No coloured position badges, side-stripe borders, gradient text, glows, looping animations
- [ ] Shared-element transitions use the guide's `layoutId` names; one easing; reduced-motion respected
- [ ] Screenshots at 1920×1080, 1280×720, 1440×900 (Playwright, `/live-show/preview`): no overflow, no clipping, readable from 4–5 m
- [ ] `npx tsc -p tsconfig.app.json --noEmit` and `npm test` green
