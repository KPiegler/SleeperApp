# Layout guide: Watchparty Live-Show (`/live-show`)
Owner-approved 2026-11-27 (sketch v7). Binding for all show UI (`src/live/show/**`, `src/pages/LiveShowPage.tsx`). Visual reference: `design-system/layout-guide.html`. Done-checklist: `.claude/skills/watchparty-layout/SKILL.md`.

## Context
- Projector 720p/1080p, read from a couch at 4–5 m; fallback 27" monitor, 16" laptop. NFL RedZone runs on a TV next to it.
- All sizes are defined at 1920×1080 and scale with viewport height: `--u: calc(100vh / 1080)`, size = `calc(var(--u) * N)`.
- Size classes by container width: ≥1600 full layout; 1100–1599 full layout (720p/1080p projector, 16" laptop); <1100 compact (right column below, rail scrolls horizontally).

## Screens
| View | Structure (top → bottom, left → right) |
|---|---|
| Spotlight | rail (brand + 5 matchup tiles) / spotlight panel (header: teams + score + win bar + leverage line; two player lists) · right column (Playoff-Rennen, Verlauf) / NFL strip |
| Konferenz | rail / "Konferenz · gleich im Spotlight: …" line / 5 matchup cards (reason, 2 owners + scores, win bar, live chips, small lines for all other starters, footer) · right column / NFL strip |
| Takeover inserts | full screen: touchdown, final, season record, playoffs clinched |
| Panel inserts | ≈ 35 % screen height, centred or bottom: lead change, milestones, big play, ex-player, decided, win-prob swing, bench check, team milestone, playoff in/out |
Mode indicator (Auto / Spotlight / Konferenz, pin) sits quietly in the rail's brand cell. Keyboard: A/S/K mode, ←/→ and 1–5 matchup, P pin, F fullscreen, M mute, E settings, Space sim pause, ? help (`src/live/director/shortcuts.ts`).
Takeover inserts, intro and recap keep their broadcast styling (weights up to 900, uppercase kickers, animations bounded to their timed phase): owner-approved exception. Panel inserts follow the base rules (no side colour column).
Live rows keep a stable order by roster slot (no re-sorting by points).

## Colour
| Token | Value | Use |
|---|---|---|
| `--bg` | #0b1220 | page |
| `--surface` | #121a2b | panels, tiles, cards |
| `--surface-2` | #1a2438 | live rows/chips, selected tile, panel headers |
| `--line` | rgb(230 235 245 / .08) | 1px borders, dividers |
| `--text` | #e6ebf5 | primary text, leader score |
| `--muted` | #98a4bb | secondary text, trailer score, small-line points |
| `--dim` | #6c7891 | position labels, kickoff, meta |
| `--accent` | #6366f1 | brand logo only |
| `--live` | #f97316 | live dot, red zone text, "N live" count in the spotlight header, scored row tint `rgb(249 115 22 / .2)` + 1px `rgb(249 115 22 / .6)` ring. Reason lines are muted text with an orange dot |
| positive / negative | #4ade80 / #f87171 | playoff ▲/▼, leverage high % |
| team colour | per fantasy team (palette, owner-overridable) | avatars, win bar halves, mini bar in tiles. Nowhere else |
Forbidden: coloured position badges, tinted side washes, gradients on surfaces, glows, gradient text, side-stripe borders.

## Type
Families: system UI stack (`'Segoe UI', system-ui, -apple-system, sans-serif`) for text; Barlow Condensed (bundled `@fontsource/barlow-condensed` 500/600/700) for all scores, points, jersey numbers, seeds, records, win %. `font-variant-numeric: tabular-nums` everywhere.
| Style | Size | Weight | Colour |
|---|---|---|---|
| spotlight score | 104 | 700 condensed | text / muted (trailer) |
| spotlight team name | 40 condensed, uppercase | 700 | text |
| Konferenz score | 52 condensed | 700 | text / muted |
| rail score | 32 condensed | 700 | text / muted |
| live row points | 34 condensed | 700 | text |
| live row jersey number | 38 condensed | 700 | muted |
| live row name | 22 | 600 | text |
| live row meta (stat line, clock, red zone) | 15 | 400 | muted / live |
| small line (pos · #no · name · points) | 18 (points 21 condensed) | 400 (points 600) | muted; pre = dim |
| Konferenz owner name | 19 | 600 | text |
| panel title | 22 | 600 | text |
| body / list text | 17 | 400 | text / muted |
| labels, meta | 14–15 | 400–600 | muted / dim |
| minimum: information (names, points, times, reasons, stat lines) | 18 | | |
| minimum: meta and labels (position, seed arrows, sub-labels) | 15 | | |
| absolute minimum | 14 | | |
Reason: 1080 units ×0.667 on a 720p projector; 18 units ≈ 12 px. When space is tight, drop columns (#number, team name, position) or use two columns before shrinking text.
Weights max 700. Uppercase only for spotlight team names and inside inserts. No letter-spaced uppercase labels.

## Spacing (4px grid)
Scale: 4, 8, 12, 16, 20, 24, 32. Group gap < section gap.
| Where | Value |
|---|---|
| page padding | 20 sides, 20 top |
| gap between rail / main / NFL strip | 16 |
| gap between columns, tiles, cards | 12 |
| panel padding (spotlight, side panels) | 20–24 |
| tile / card padding | 12 / 16 |
| live row padding | 8 |
| gap between live rows | 8 |
| small-line line-height | 1.75 |
Radius: tiles/cards 14, panels 18, live rows/chips 12, small pills 999. Nested radius = outer − padding (min 4).

## Players (core rule)
| State | Rendering |
|---|---|
| live | big row: photo 52 (spotlight) / 34 (Konferenz chip), jersey number, name + pos·NFL team, stat line + game clock, red zone in live colour, points + projection |
| just scored | live row with live tint + ring for 1.5 s, then normal |
| done | one small line: pos, #no, name, points (muted) |
| pre | one small line: pos, #no, name, kickoff (dim) |
Order inside a side: live first, then done, then pre. All starters always visible.

## Motion
Motion v14 (`motion/react`). One easing `cubic-bezier(0.22, 1, 0.36, 1)`; 300–600 ms; stagger 40–60 ms. Base layout static: no loops, pulses, marquees.
Shared elements (`layoutId`): `matchup-{id}-score-{rosterId}` (one per side: tile/card stack them, spotlight puts them side by side), `matchup-{id}-winbar`, `matchup-{id}-panel` (card ↔ spotlight background), `team-{rosterId}-avatar`, `player-{id}`, `player-{id}-photo`, `player-{id}-number`, `seed-{rosterId}`. Exactly one element owns an id at a time (`identityHost()` in `src/live/show/identity.tsx`). Rail tile ↔ spotlight, card ↔ spotlight, small line ↔ live row, live row ↔ TD takeover, score ↔ FINAL, playoff panel ↔ big table (reorder 600 ms, stagger 60 ms, hold 6 s). Reduced-motion setting → crossfade only.

## Eye path
1 rail (all scores) → 2 spotlight score / Konferenz scores → 3 live players → 4 playoff race → 5 Verlauf → 6 small lines, NFL strip.
