# Pipeline

Goal: every PR proves that each event type still fires and reaches the screen. Covers phases 0, 2, 4 and 5 of the [overview](README.md).

| Layer | Runs | Catches | Blocks PR |
|---|---|---|---|
| Existing tests and build | every PR | Logic and type errors | yes |
| Scenario tests (Vitest) | every PR | An event no longer fires, fires twice, or never shows | yes |
| Browser tests (Playwright, optional) | every PR | Overflow, clipping, broken rendering | yes, once stable |
| Real API check | nightly | ESPN or Sleeper changed their format | no |

## Phase 0: CI with what exists

`.github/workflows/ci.yml`:

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
```

The tests already pass in other time zones. `npm test` and `npm run build` pass locally with Node 24; `npm ci` and the workflow itself are untested.

## Phase 2: scenario tests

Needs phase 1 ([dashboard doc](01-event-dashboard.md)). Two levels, same catalogue.

**Detection, for every scenario.** No UI. Build the quiet day from a small invented league, apply the steps, run the shared detection step, compare event types.

```ts
it.each(SCENARIOS)('$id', async (scenario) => {
  const events = await runScenario(scenario);
  expect(events.map((event) => event.type)).toEqual(expect.arrayContaining(scenario.expect));
});

it('quiet day stays quiet', async () => {
  expect(await runScenario({ ...QUIET, steps: () => [] })).toEqual([]);
});
```

The quiet-day test matters as much as the others: it catches false alarms. Add a check that every `LiveEventType` appears in some `expect`, so a new event type without a scenario fails the build.

**Page, for a few scenarios.** Render `LiveShowPage` and expect the text on screen. `LiveShowPage.test.tsx` already does this for one touchdown. Suggested set:

- touchdown from stats first, ESPN play second → one insert, not two
- matchup final → recap opens
- ESPN outage → stale badge, show keeps running (the badge waits at least 20 s of real time, so use fake timers)
- reload after a touchdown → the alert does not repeat

**Where to cut the network.** Mock `src/api/sleeper.ts` and `src/api/espn.ts`, as the existing page test does. Mocking `LiveFeed` is not enough: `LeagueDataContext` and the transactions call bypass it.

**Avoiding flaky tests**

- Assert on detected events, not on timing. Queue and director use real time (`Date.now()`), even when the simulation runs at 600×.
- One injection per on-screen test.
- Reset between tests: `localStorage` (game day memory `watchparty-gameday-v1:*`, feature settings, `watchparty-show-mode`, `sleeper_players_cache_v3`) and `sessionStorage` (`playoffNeedsShown:*`).

## Phase 4: browser tests (optional)

The layout checklist already asks for manual screenshots at 1920×1080, 1280×720 and 1440×900. This automates them.

- **Screenshots** from the preview page. Its URL parameters were built for this: `/live-show/preview?bare&reduced&insert=<id>&hold=<sec>`. Taken from the code, not tried.
- **One full run** through the dashboard route: open it, click "TD pass", see the insert.
- Serve every Sleeper and ESPN call from local files with Playwright's `page.route`, and set `VITE_SLEEPER_LEAGUE_ID` to the invented league. Even the preview page needs this: it only opens after the league has loaded. The files must cover league, users, rosters, NFL state, players, earlier weeks, transactions and projections.
- Check for overflow first (`scrollWidth > clientWidth`), then add image comparison for a few key screens. Every wanted design change means updating those images.
- Create reference images on the CI system only. Fonts render differently on a Mac.

Cost: one new dev dependency (`@playwright/test`) and a browser download in CI.

## Phase 5: nightly real API check (optional)

Two tests exist and are skipped by default: `recording.integration.test.ts` (replays week 11) and `sleeperSocket.integration.test.ts`. Run them on a schedule:

```yaml
on:
  schedule:
    - cron: '0 6 * * *'
  workflow_dispatch:
# same steps as CI, but:
#   - run: npx vitest run integration
#     env: { LIVE_API: '1' }
```

Never let this block a PR; one run during this investigation failed on a DNS error. Week and league ID are hard-coded, so the test needs a new league ID next season.

## Done when

- Breaking any detector on purpose turns the PR red.
- The blocking tests pass without internet access.
- A new event type without a scenario fails the build.
