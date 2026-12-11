# Layout guide: Watchparty Live-Show (`/live-show`)
Owner-approved 2026-11-27 (sketch v7; round 3 changes: sketch v8 Spotlight + v11 Konferenz/Ticker, `.scratch/watchparty/design/sketch-v11.html`). Binding for all show UI (`src/live/show/**`, `src/pages/LiveShowPage.tsx`). Visual reference: `design-system/layout-guide.html`. Done-checklist: `.claude/skills/watchparty-layout/SKILL.md`.

## Context
- Projector 720p/1080p, read from a couch at 4–5 m; fallback 27" monitor, 16" laptop. NFL RedZone runs on a TV next to it.
- All sizes are defined at 1920×1080 and scale with viewport height: `--u: calc(100vh / 1080)`, size = `calc(var(--u) * N)`.
- Size classes by container width: ≥1600 full layout; 1100–1599 full layout (720p/1080p projector, 16" laptop); <1100 compact (right column below, rail scrolls horizontally).

## Screens
| View | Structure (top → bottom, left → right) |
|---|---|
| all | one-line top bar: league logo 26 · league · Week N · Simulation/Live · Stand hh:mm · N live · Auto only: why line (orange dot + muted 18, ellipsis, max 440; owner 2026-11-27 "only small") · mode switch (Auto Spotlight Konferenz Ticker, pin) right |
| Spotlight | top bar / 5 result boxes over the main area / spotlight panel (header: teams + score + win bar + leverage line; two player lists without own heading, team + "N live" only in the header, owner 2026-11-28) · right column full height (Playoff-Rennen, Verlauf) / NFL strip |
| Konferenz | top bar / 3 columns × 2 widgets: 5 matchup widgets + Playoff-Rennen widget (row-major order, columns fixed); no result boxes, no Verlauf / NFL strip. Inactive matchup (nobody can score: halftime, pause, opponent has ball; `DirectorState.inactive`) collapses to reason + header + win bar if another widget in its column is active; active matchup in that column grows (owner 2026-11-28, sketch-v16 `.scratch/smart-director/design/`) |
| Ticker | top bar / 5 matchup cards full height (result box as card header, two team lists side by side split by 1px rule, all 10 starters each in roster-slot order) / NFL strip |
| result box | owner A avatar + name over score (left) · owner B (right, mirrored); win bar + both % under; selected = surface-2 + border .35 |
| Konferenz widget | reason line (dot + text; grey dot when inactive) / owner A · score A · score B · owner B / win bar 5 (no %) / two team lists side by side: live-with-ball rows (photo 30 + # pill, short name, RZ tag, points 26), then idle live, done, pre as one-column lines (18). Grown: live-with-ball rows two-line (photo 40, name over stat line or Red Zone + clock 15, points 30), idle live as muted rows (photo 30, points 22), as far as the height allows (`grownSideLayout`) |
| Takeover inserts | full screen: touchdown, final, season record |
| Scene takeovers (sketch-v15, `SceneInsert`) | full screen, 7.5 s: win-prob swing, lead change, decided, playoff race (in/out/clinched/eliminated), big play/INT/fumble. Frame: team-colour band right edge only (22 % + 2.4 % + 0.6 % ink seam, skew −14°), content on opaque `--bg`, kicker (avatar + owner) + word 132 condensed 900 uppercase; colour + headline = team that benefits; one signature shape each: swing = split bar, lead = two crossing lanes, decided = goal line, playoff = seeds around cut line, big play = field with run line. Values start at the real previous state; no count-up from 0 except yards along the run |
| Takeover beat 2: play story (sketch-v18, owner 2026-11-28, `PlayStory.tsx`) | from 3.2 s: word shrinks under the kicker (0.46), lane left 4 % top 28.5 % w 50 % h 21 % (chip dock + info bar stay free); pass = passer cut-in 8.4em + ball arc to hero chest, trail behind hero (stack / opponent duel with net / other team / unowned); run = field strip (run, long ≥40 yd zoom-out, goal line ≤2 yd wall, QB run); return = INT/fumble/kick/punt/blocked; double = 2nd TD same team, own points, ×2; INT/fumble lost/bench check = takeover with story (defense catches and holds; no flying points on fumble; bench = played vs bench cards + difference). Duration: TD +3 s, story takeover 8 s. No play known → beat 1 only. Reduced motion → static end state |
| Panel inserts | ≈ 35 % screen height: milestones, ex-player, bench check, team milestone |
| Smart alerts (sketch v17, owner 2026-11-28, `.scratch/alert-engine/`) | one insert per moment (`events/moments.ts`): headline = top event, max 2 chips; chip = skewed `--bg` pill, 8 team-colour edge, icon 48 + label 38 condensed 800 uppercase + value 46 condensed 900; rail: takeover left 4 % top 52 % column, scene left 112 bottom 40 row, panel above panel row; restzeit bar 6 at bottom, ink .55 |
| Playoff table moment (sketch v17 case 5, FEEDBACK-1 L2) | one scene for all seat changes of a moment: movers column (avatar 150, ↗/↘ + seed 84 condensed 900, label rein/raus/klettert/fällt/sicher/vorbei), up to 8 rows; mover lifts 450 ms then travels 2000 ms, others shift 1400 ms stagger 160, faller +300 ms, mover rows opaque; seat number rolls mid-travel; line pulses once mid-travel; replaces the old panel-grows-to-table overlay |
| Transitions (`useShowTransition`, setting „Übergänge → Stil") | every matchup or view change: stinger (default, B) = two skewed doors in the target matchup's team colours (view change: league indigo + light) with owner names + "vs", cover 380 ms, total 1.32 s (matchup change: 2.02 s, names hold longer; owner 2026-11-28); wipe (A) and sweep (C) = team-colour band with light seam crossing the screen; fade. New view swaps only once covered. Reduced motion → fade |
| Intro duels (sketch-v20, owner 2026-11-29, `opponents/OpponentView.tsx`, setting „Intro: Duelle“, default on) | presenter mode (owner 2026-11-29: timed was too fast to read with live data): opener timed, matchup list holds; → / Space / Enter / PageDown / click = next step, ← / PageUp = back (never before the list), Esc = skip intro (`introActionForKey`, page shortcuts yield during the intro, keys off while settings/help/TV-Sync are open); hint pill bottom centre after 4 s per step („→ oder Klick: weiter · ← zurück · Esc: Intro überspringen“); per matchup 3 steps (Face-off → Direktvergleich → Fun Facts, facts step skipped if none; `introNav.ts`): stinger doors in team colours stop on the diagonal (54 % top → 46 % bottom, ink seam) = two halves; custom image (`ownerMedia`) full-bleed, else Sleeper avatar/monogram as crest 15em; ghost initials; kicker „Week N · Matchup i von n“. Face-off (builds from 0.45 s): mood word (letter mask) + ink reason strip + VS badge on the seam; lower third per side (team 3.4em, seed + record pills). Direktvergleich: row band over the seam (top 11.6em, rows 3.1em, gap .35em: 7 rows clear the lower third) (rows by history: 1 duel = „Hinspiel“ (this season) or „Letztes Duell“ only; ≥ 2 duels + Bilanz; ≥ 3 duels + Ø Punkte im Duell; then Saison, Playoffs (final week), Ø pro Woche (from `baseStandings`), Form (last 5 games as S/N/U blocks green/red/grey, oldest left; lead = wins − losses; owner 2026-12-11, replaces Serie), Siegchance or Ergebnis if finished; max 7 rows, dropped first: Ø Punkte im Duell → Ø pro Woche → Form; owner 2026-11-29: no average/record from a single game), photos dim to .5. Fun facts: max one „Wusstet ihr?“ card per side, on its own side, replacing the lower third. Final regular week (`finalRegularWeek`, `src/live/playoffs/playoffStakes.ts`: all win/loss outcomes from `baseStandings`, points-for tiebreak exact: decided in a head-to-head when the winner already leads, else a points condition (owner 2026-12-10, Greifer bug)): stakes moods first — Playoff-Endspiel (both Sieg = drin; clash) → Kampf ums Freilos (both bye chance; beams) → Spielverderber (one out, other alive; crack) → Matchball (Sieg = drin vs clinched; beams) → Alles oder nichts (both alive or one needs help; clash) → Freilos gegen Playoffs (bye chance vs playoff chance, „X spielt ums Freilos, Y um die Playoffs“; beams; owner 2026-11-29: no vague titles) → Ehrenrunde / Kellerduell (both out); extra tape row „Playoffs“ (Sicher drin, Sieg = drin, Braucht Hilfe, Raus; clinched teams show Freilos sicher / Sieg = Freilos / Freilos möglich), word values 1.25em uppercase. Otherwise (`opponentCard.ts`): Spitzenspiel (seeds 1+2; beams + seed stamps) → Kellerduell (both bottom 3; drop + dust, desaturated; Rote Laterne tag if last place) → David gegen Goliath (win prob ≥ 75 %, not finished; split starts 14 % toward the favourite, springs back) → Kampf um die Playoffs (both seeds within cut −1/+2, not final week; beams) → Erzrivalen (≥ 6 duels, wins ±1; doors overshoot, sparks, one shake) → last duel this season: Offene Rechnung (draw; clash) / Revanche (lost by ≤ 20; crack along the seam) / Rückspiel (> 20) → Premiere / Das Duell. Draw in history = top fun fact („Unentschieden“). History = all seasons of the `previous_league_id` chain, matched by owner. Reduced motion → fades, no effects |
| Playoff stakes intro (sketch-v23, owner 2026-12-10, `opponents/StakesScene.tsx`) | final regular week + „Intro: Duelle“ on: after the matchup list, before the duels, presenter steps (`introNav` kind `stakes`). Step 0: pre-week table (rows 3.05em, seed · avatar · team · record · status word 1.61em condensed 900 uppercase: Freilos sicher/Sicher drin green, Sieg = Freilos/Sieg = drin ink, Freilos möglich/Braucht Hilfe amber, Raus dim), Freilos line (indigo) after byes and Playoffs line (ink) after playoff spots, labels right; motion: rows slide in (stagger 55 ms) → lines draw (scaleX) → status words stamp; card „Endspiel diese Woche“ if a pairing is both Sieg = drin. Then one step per open race (Kampf ums Freilos, Kampf um die Playoffs, Nur mit Hilfe; empty races skipped): table narrows left, race teams lit (surface-2 + ring), others .28; one card per team from the left: „Freilos/Playoffs, wenn …“ + max 2 paths („oder“), blocks: own result ink pill, other team loses grey chip with logo, points condition outlined chip; „+N weitere Wege mit Punkte-Rechnung“ |
| Playoff race panel, final week (sketch-v27 variant E, owner 2026-12-10, `PlayoffPanel.tsx`) | table as before (seed · avatar · team · record) + labelled Freilos line (indigo) and Playoffs line (ink, label centred) + one status: 🔒 drin (green), ◉ Sieg reicht (text), ! braucht Hilfe (`--show-help` amber), raus (dim row); exact from `playoffOutlook` (finished matchups fixed), no percentages (owner: too complicated); status change crossfades; place change ▲/▼ for 4 s next to the seed (same tracker as points, `useDeltaTracker`). Spotlight: Verlauf compact (3 one-line entries) |
| Daumen drücken, final week (sketch-v23 P5, `RootingLine.tsx`) | from the paths: team roots for side A if a path needs B to lose and none needs A to lose. Konferenz: right in the reason row „♡ für <owner>“ + logos 18 (no extra row: all starters stay visible). Spotlight: line under the leverage line, logos 24 + „<teams> drücken <owner> die Daumen“ 18 |
| Final-week locks (`detectFinalWeekLocks`) | playoffs sicher / Freilos sicher / raus as soon as mathematically certain, only changes against pre-week, once per team and goal; existing playoff scene, word „Playoffs sicher“/„Freilos sicher“/„Playoffs vorbei“, kicker = team · deciding result („Sieg gegen X“, „X verliert“) |
| Was jetzt noch passieren muss (sketch-v23 P6, `opponents/NeedsScene.tsx`) | full screen, key W toggles, Esc/click closes, auto once when no game live and next kickoff ≥ 4 h (before MNF). Per open team: avatar · name + goal · remaining paths (finished games already counted) with live icon per block (◉ on course, ! shaky amber); own result chip adds „führt/liegt X hinten · noch N Spieler“; settled teams one line at the bottom |
Keyboard: A/S/K/T mode, ←/→ and 1–5 matchup, P pin, F fullscreen, M mute, E settings, Space sim pause, W final-week „Was jetzt noch passieren muss“, ? help (`src/live/director/shortcuts.ts`).
Takeover inserts, intro and recap keep their broadcast styling (weights up to 900, uppercase kickers, animations bounded to their timed phase): owner-approved exception. Panel inserts follow the base rules (no side colour column).
Live rows keep a stable order by roster slot (no re-sorting by points). Ticker rows: roster-slot order regardless of state.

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
| positive / negative | #4ade80 / #f87171 | playoff ▲/▼, leverage high %, „drin“ |
| `--show-help` | #fbbf24 | „braucht Hilfe“ status and shaky path icon (final week only) |
| `--show-surface-3` / `--show-surface-deep` / `--show-text-2` | #222e46 / #0f1626 / #c9d2e3 | selected Konferenz widget rows / ticker card background / ticker sideline points |
| team colour | per fantasy team; palette setting „Teamfarben": classic (default), stadium, retro (`TEAM_PALETTES` in `src/live/show/format.ts`) | avatars, win bar halves, scene bands, transition doors |
| ticker tile states | live with ball: `rgb(249 115 22 / .13)` + 1px `/.28`, text 700 · red zone: `/.26` + 1px `/.6`, "Red Zone" orange · live idle: surface-2, 600 · done: surface-2 at 62 % opacity, 400 · pre: transparent + 1px line, dim | Ticker only (owner-approved exception to orange = markers only) |
Forbidden: coloured position badges, tinted side washes, gradients on surfaces, glows, gradient text, side-stripe borders.

## Type
Families: system UI stack (`'Segoe UI', system-ui, -apple-system, sans-serif`) for text; Barlow Condensed (bundled `@fontsource/barlow-condensed` 500/600/700) for all scores, points, jersey numbers, seeds, records, win %. `font-variant-numeric: tabular-nums` everywhere.
| Style | Size | Weight | Colour |
|---|---|---|---|
| spotlight score | 104 | 700 condensed | text / muted (trailer) |
| spotlight team name | 40 condensed, uppercase | 700 | text |
| Konferenz score | 52 condensed | 700 | text / muted |
| result box score | 40 condensed | 700 | text / muted |
| Konferenz widget score | 44 condensed | 700 | text / muted |
| Konferenz widget owner | 20 | 600 | text |
| ticker tile name / meta / points | 18 / 15 / 24 condensed | 700 live, 600 idle, 400 done/pre | see colour table |
| live row points | 34 condensed | 700 | text |
| jersey number pill (on photo, bottom-right) | 15 condensed (14 in Konferenz) | 600 | muted on surface-2, pill radius 999, 1px line |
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
| gap between ticker cards / Konferenz widgets | 20 / 16 (owner: matchups must separate clearly) |
| Konferenz widget rows | padding 2 vertical (row pitch measured 39.2, `WIDGET_METRICS` in `src/live/show/showDensity.ts`) |
| panel padding (spotlight, side panels) | 20–24 |
| tile / card padding | 12 / 16 |
| live row padding | 8 |
| gap between live rows | 8 |
| small-line line-height | 1.75 |
Radius: tiles/cards 14, panels 18, live rows/chips 12, small pills 999. Nested radius = outer − padding (min 4).

## Players (core rule)
| State | Rendering |
|---|---|
| live, own unit on field (offense with ball / DEF while opponent has ball) or possession unknown | big row: photo 52 (spotlight) / 30 (Konferenz) with # pill, name + pos·NFL team, stat line + game clock (Spotlight only), red zone in live colour, points + projection |
| live, own unit off field (H6) | Spotlight: one-line row under "Live · Gegner hat den Ball", photo 34, muted name, pos · team · clock, points 28 muted; Konferenz: text-colour line; Ticker: idle tile |
| just scored | live row with live tint + ring for 1.5 s, then normal |
| done | one small line: pos, #no, name, points (muted) |
| pre | one small line: pos, #no, name, kickoff, projection (dim). Spotlight: kickoff 15 + „Proj.“ 15 + number 21 condensed 600; Konferenz: kickoff 16 + number 20, no label; Ticker: kickoff replaces position, projection in the points place 24 condensed 400. No projection → kickoff only (friend feedback 2026-11-29; owner OK pending) |
Order inside a side (Spotlight, Konferenz): live on field, live off field, done, pre. All starters always visible, except a collapsed inactive Konferenz widget (header only, owner 2026-11-28).
Photos: Sleeper CDN `sleepercdn.com/content/nfl/players/thumb/{id}.jpg` (DEF: `sleepercdn.com/images/team_logos/nfl/{abbr}.png`), fallback ESPN headshot, then initials. Undocumented by Sleeper (docs list avatars only) → fallback chain mandatory.

## Motion
Motion v14 (`motion/react`). One easing `cubic-bezier(0.22, 1, 0.36, 1)`; 300–600 ms; stagger 40–60 ms. Base layout static: no loops, pulses, marquees.
Shared elements (`layoutId`): `matchup-{id}-score-{rosterId}` (one per side: tile/card stack them, spotlight puts them side by side), `matchup-{id}-winbar`, `matchup-{id}-panel` (card ↔ spotlight background), `team-{rosterId}-avatar`, `player-{id}`, `player-{id}-photo`, `player-{id}-number`, `seed-{rosterId}`. Exactly one element owns an id at a time (`identityHost()` in `src/live/show/identity.tsx`). Konferenz widget ↔ spotlight (owner: keep), result box → spotlight switch = crossfade 300 ms (no shared-element morph from the boxes; H5), small line ↔ live row, live row ↔ TD takeover, score ↔ FINAL, playoff panel ↔ big table (reorder 600 ms, stagger 60 ms, hold 6 s). Konferenz collapse/grow (sketch-v16): panel surface + Playoff panel morph size (`layout`), header/why/win bar/lists glide (`layout="position"`, no scaling of text), lists fade (exit 150 ms); identity easing 500 ms. Reduced-motion setting → crossfade only.
Insert transitions (`inserts/insertMotion.ts`): chip added = white bolt from screen edge 240 ms, pill snaps open 420 ms (overshoot 1.06), parts slide in stagger 55, one light streak; +2 s per chip, cap 12 s. Upgrade = team-colour cover wipes in 380 ms (stripes + seam), holds 90, tears right 520; old title flies (900 ms) into first chip. Same kind = frame stays: new bands slide over 520 ms, old letters drop (stagger 14), new letters drop in from above with overshoot. Different kind = stinger doors (matchup) or wipe band (no matchup), swap under cover. Director cut while an insert stands = no own transition.

## Eye path
1 result boxes / widget scores (all scores) → 2 spotlight score / Konferenz scores → 3 live players → 4 playoff race → 5 Verlauf → 6 small lines, NFL strip.
