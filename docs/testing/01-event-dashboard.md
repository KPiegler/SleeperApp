# Event dashboard

Goal: click an event and watch the real show react, without waiting for a game. Covers phases 1 and 3 of the [overview](README.md).

## How it works

```
Button ─► scenario ─► SimFeed.inject() ─► polling ─► detectors ─► queue ─► director ─► screen
                                          └────────── unchanged show code ──────────┘
```

The preview page enters at "queue". This enters at the data source, so a click tests everything behind it.
The simulator polls every 2 s, so an alert should appear about 2 s after the click.

## Screen

New route, for example `/live-show/test`. The show runs in a scaled frame, as `ShowPreview` already does.

```
┌───────────────────────────┬──────────────────────────────────────────────┐
│ Game day  [Quiet day   ▾] │                                              │
│ ❚❚  1×  60×  600×   ⟲     │                                              │
├───────────────────────────┤                                              │
│ Matchup  [Knights–Raiders]│              live show                       │
│ Player   [T. Kelce     ▾] │              (1280×720 / 1920×1080 / …)      │
├───────────────────────────┤                                              │
│ PLAYS                     │                                              │
│ [TD pass] [TD run] [INT]  │                                              │
│ [Fumble] [Long] [Pick six]│                                              │
│ FANTASY                   │                                              │
│ [Lead change] [30 pts]    ├──────────────────────────────────────────────┤
│ [Team 100] [Decided]      │ LOG                                          │
│ [Record] [Bench] [Ex]     │ 19:04:10  clicked   TD pass · Kelce          │
│ PLAYOFFS                  │ 19:04:12  detected  touchdown      ✓ expected│
│ [In] [Out] [Clinch] [Bye] │ 19:04:12  detected  leadChange     + extra   │
│ GAME STATE                │ 19:04:12  on screen TOUCHDOWN (+1 chip)      │
│ [Kickoff] [All final]     │                                              │
│ FAULTS                    │                                              │
│ [ESPN down] [Sleeper down]│                                              │
└───────────────────────────┴──────────────────────────────────────────────┘
```

The log is the useful part: it separates "not detected" from "detected but never shown".
`controller.history` and `controller.activeInsert` already provide both.

## Phase 1: what has to be built

**1. One detection step.** Extract it from `useLiveShow.ts` and use it in `report.ts` too. See "Main risk" in the overview.

**2. Missing injections.** `SimInjection` today knows plays and outages.

| Gap | Effect today | Addition |
|---|---|---|
| Player stats | Stat touchdowns, and pairing them with the ESPN play, can't be triggered | `stats` injection. Compute points from it with the league scoring, so both always agree. Replaces `pointsDelta`, which nothing uses |
| Game state | Kickoff and final only happen when the clock reaches them | `gameState` injection: pre / in / post per game. A convenience for the dashboard; tests can move the clock instead |

Stats and play stay separate injections with their own time. Live they arrive apart: in the recorded DEN–PIT game the stats came 29 s after the snap.

**3. A quiet game day.** A generated recording in which games are live but nothing happens. It is built from the league's matchups and lineups, so names and teams are your real ones. Reasons:

- Only your clicks cause events.
- In a real recording, the next recorded play resets the injected NFL score. This follows from how `simFeed.ts` picks the last play; not tested.

Two variants: a normal week, and the final regular week (needed for clinches).

**4. A way into the page.** Today a dashboard can't reach the simulation:

| File | Change |
|---|---|
| `src/live/feed/useShowFeed.ts` | Accept a generated day, for example `?sim=quiet`. Today it only builds recordings from a past week |
| `src/pages/LiveShowPage.tsx` | Hand `sim` and `controller` to the dashboard. Today both are internal to the page |
| `src/App.tsx` | New route |

**5. The catalogue.** Sketch:

```ts
interface Scenario {
  id: string;
  label: string;
  group: 'plays' | 'fantasy' | 'playoffs' | 'gameState' | 'faults';
  day: 'regular' | 'finalWeek';
  /** Reads the current state: a lead change needs to know the score. */
  steps(target: { matchupId: number; playerId: string }, now: LiveSnapshot): Step[];
  /** Event types that must fire. The dashboard log and the tests both check this. */
  expect: LiveEventType[];
}

/** `wait` is feed time, e.g. 15 min for the playoff hold. */
type Step = { inject: SimInjection } | { wait: number };
```

## All event types and how to cause them

"Works today" means `inject()` plus the simulation clock is enough. ✓ = fired in a throwaway probe that ran the detectors without the page. (✓) = follows from the code, not run as an injection.

| Event | Cause | Works today |
|---|---|---|
| `touchdown` from ESPN | Play | ✓ |
| `touchdown` from stats | Stat counter +1 | no, needs `stats` |
| `bigPlay` (long, INT, fumble) | Play | (✓) |
| `leadChange` | Points | ✓ |
| `playerMilestone` | Points | ✓ |
| `teamMilestone` | Points | (✓) |
| `winProbSwing` | Points; then 10 min cooldown per matchup | ✓ |
| `matchupDecided` | Big lead, and the trailing team needs projections | (✓) with suitable day |
| `seasonRecord` | Points above the season high; needs earlier weeks | (✓) with suitable day |
| `exPlayer` | Play by a player another team dropped earlier | (✓) with suitable day |
| `playoffRace` reorder | Points; then 45 s cooldown | (✓) with suitable day |
| `playoffRace` in / out | Place change that holds for 15 min | (✓) plus clock at high speed |
| `matchupFinal` | All games of both teams over | (✓) by moving the clock to the end; on click needs `gameState` |
| `benchShame` | Bench player far ahead of a same-position starter whose game is over | (✓) same |
| `playoffRace` clinched / eliminated / bye | Final regular week, matchups ending one by one | (✓) same, with suitable day |

Also worth a button: ESPN and Sleeper outage (stale badge), intro, recap, "Was jetzt noch passieren muss".

## Traps

- **Seeking resets the show.** The scrubber calls `controller.reset()`. To get past the 15 min hold, raise the speed instead.
- **Speed affects the swing alert.** At 600× one poll covers 20 min, longer than its 15 min comparison window. Keep the clock slow or paused for it.
- **Events fire once.** IDs are remembered in `localStorage` for a day. A fresh play ID per click is enough for touchdowns and big plays. Player and team milestones, records, finals, decided and ex-player alerts are remembered per player, team or matchup: a second click does nothing. The dashboard should grey out those buttons until reset or until another target is picked.
- **Restart drops injections**, because it creates a new feed.

## Not covered

TV sync and the Sleeper socket are switched off in simulation. They keep their unit tests and the `?tv=` preview. Simulating them means faking the socket, which is a project of its own.

## Done when

- Every row in the table above has a button, and the log shows the expected event.
- The show components under `src/live/show/` are unchanged.
