# Testing the live show: investigation and proposal

Status: proposal, on hold. None of it is built; the current simulator is good enough for now. Investigated 2026-12-16 on commit `4d31932`.

- [01-event-dashboard.md](01-event-dashboard.md): trigger any event by hand
- [02-pipeline.md](02-pipeline.md): run the same events automatically

## Recommendation

Extend the existing simulator. Do not build a second mock system.

Keep **one catalogue of scenarios**. A scenario describes a cause ("Kelce scores", "all games end"), not a finished alert.
The dashboard shows each scenario as a button, and the pipeline runs each one as a test. A new event type is added once and is covered in both.

## What exists today

| Piece | What it does | Limit |
|---|---|---|
| `/live-show?sim=11` | Replays a real week through the real page code, with speed control and scrubber | You wait for events, you can't cause them |
| `SimFeed.inject()` in `src/live/sim/simFeed.ts` | Adds a play or an outage to a running replay | **Nothing calls it**: no UI, no test |
| `/live-show/preview` | Mock game day with about 35 buttons, combos and frame sizes | Puts finished alerts in the queue, so detection is never tested |
| "Vorschau" buttons in settings (`sim/scenarios.ts`) | Shows one alert using real team names | Same: skips detection |
| `runAlertReport()` in `sim/report.ts` | Plays a week without UI and counts alerts | Own copy of the detection loop, see below |
| 520 tests | Cover detectors, queue, director and TV sync well | `useLiveShow` is covered by one page test with one touchdown |
| CI | None, no `.github/` folder | Nothing runs on a PR |

Keep the preview page. It is the right tool for design work and screenshots, but it can't prove that an alert fires.

## Measurements

The probes were temporary and are deleted. These are the results.

| Check | Result |
|---|---|
| Injected one TD (+30 points) into a synthetic one-game day, then ran the detectors (no UI) | `touchdown`, `leadChange`, `playerMilestone` and `winProbSwing` all fired. Run time 18 ms |
| Same probe, player stats | `rec_td` stayed empty: injection changes points but not stats |
| Real week 11 via `LIVE_API=1` | 13 games, 156 events, 120 inserts. A second run also gave 156 |
| Size of that week as JSON | 6.9 MB, of which projections are 5.5 MB and the 13 games 0.9 MB (107 KB gzipped) |
| Test suite | 520 passed, 2 skipped, about 5 s. Also green with `TZ=UTC` and `TZ=America/New_York` |
| `/live-show?sim=11` in the browser | Loads and runs. Needs about 75 external requests |
| Network run | One of the `LIVE_API` runs failed on DNS. Such tests must not block a PR |

## Main risk: the headless run tests a copy

`runAlertReport()` repeats the poll-and-detect loop from `useLiveShow.ts`, and the two have already drifted apart.
The page also runs `detectStatTouchdowns` (touchdowns from player stats); the report never loads stats.
A pipeline built on the report could stay green while the show is broken.

**Fix first:** move the detection step into one function used by the page, the report and the tests.

## Phases

Each phase is useful on its own and can become one issue.

| # | Phase | Result | Depends on |
|---|---|---|---|
| 0 | CI workflow | Existing 520 tests and the build run on every PR | – |
| 1 | Shared detection step, stat injection, quiet game day, scenario catalogue | Every event type can be caused on demand | – |
| 2 | Scenario tests | Pipeline proves each event type fires | 1 |
| 3 | Event dashboard | Click an event, see it in the show | 1 |
| 4 | Browser tests (optional) | Catches layout overflow and broken rendering | 1 |
| 5 | Nightly check against the real APIs (optional) | Early warning when ESPN or Sleeper changes | 0 |

Start with 0, then 1 and 2. Phase 3 is mostly UI once 1 exists.

## Decisions needed

1. **Where does the dashboard live?** Recommended: its own route, with the show in a frame beside the controls. The show components stay untouched, so the binding layout guide is not affected; the page wiring does change. Alternatives: a drawer inside the show, or a second window for the laptop while the beamer shows the show.
2. **Test data?** Recommended: the dashboard uses the real league, loaded from Sleeper as today, with a generated quiet game day. Automated tests use a small invented league. The repo is public, so no real names get checked in. The catch: the dashboard needs internet. Making it work offline means a complete fake league inside the app; not worth it for now.
3. **Add Playwright?** Only needed for phase 4. Phases 0–3 need no new dependency.

## Bugs found along the way

Found by replaying real weeks 11–13.

| Bug | Effect | Status |
|---|---|---|
| ESPN's "Pass Interception Return" was read as a touchdown | 24 interceptions thrown by starters, no alert | Fixed in a separate PR |
| The simulator scaled touchdown counters by points scored so far | False touchdown alerts in the replay, and real ones dropped as duplicates | Fixed in a separate PR |
| Names ending in "Jr." or "Sr." never match in ESPN plays (`matchPlayersInPlay` expects a word boundary after the final dot). Two starters named Williams in one game are ambiguous as well | 6 of 146 starter roles. Touchdown alerts should still come from the Sleeper stats, without play details; big plays by these players are missed | Open |
| `tsconfig.app.tsbuildinfo` is checked in | Changes on every `tsc -b` | Open |

`runAlertReport()` could not show the second bug, because it skips touchdowns from player stats. That is the drift described above.
