// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EspnPlay, EspnScoreboard, EspnSummary } from '../../api/espn';
import type { DelayedFeed } from './delayedFeed';
import { TvClock, initialTvClockState } from './tvClock';
import { TvSyncControls, TvSyncStatus } from './TvSyncControls';
import { TvSyncPanel } from './TvSyncPanel';

const T0 = Date.parse('2026-11-29T18:00:00Z');
const MARGIN_MS = 3_000;

const play = (id: string, snapSec: number, clock: string, extra: Partial<EspnPlay> = {}): EspnPlay => ({
  id,
  type: { text: 'Rush' },
  text: id,
  wallclock: new Date(T0 + snapSec * 1000).toISOString(),
  period: { number: 1 },
  clock: { displayValue: clock },
  ...extra,
});

const summary: EspnSummary = {
  drives: {
    current: {
      plays: [
        play('r1', 20, '14:55', { start: { downDistanceText: '1st & 10 at DET 25' }, end: { downDistanceText: '2nd & 6 at DET 29' } }),
        play('i1', 59, '14:16', { type: { text: 'Pass Incompletion' }, end: { downDistanceText: '3rd & 6 at DET 29' } }),
        play('xp', 300, '9:00', { start: { downDistanceText: 'PAT' } }),
        play('ko', 330, '9:00', { type: { text: 'Kickoff' }, start: { downDistanceText: 'Kickoff DET 35' } }),
      ],
    },
  },
};

const scoreboard: EspnScoreboard = {
  week: { number: 13 },
  events: [
    {
      id: 'g1',
      status: { type: { state: 'in' } },
      competitions: [
        {
          competitors: [
            { homeAway: 'home', score: '21', team: { abbreviation: 'DET' } },
            { homeAway: 'away', score: '17', team: { abbreviation: 'CHI' } },
          ],
        },
      ],
    },
    { id: 'g2', status: { type: { state: 'pre' } }, competitions: [{ competitors: [] }] },
  ],
};

function fakeTv(delayMs = 60_000, calibratedDelayMs: number | null = null) {
  const clock = new TvClock({ ...initialTvClockState(delayMs, Date.now()), calibratedDelayMs });
  const tv = {
    clock,
    status: () => ({ waiting: false, waitingRemainingMs: null }),
    onStatus: () => () => {},
    latestScoreboard: () => scoreboard,
    latestSummary: (eventId: string) => (eventId === 'g1' ? summary : null),
    trackGame: vi.fn(async () => {}),
  } as unknown as DelayedFeed;
  return { tv, clock };
}

const at = (secondsAfterT0: number) => vi.setSystemTime(T0 + secondsAfterT0 * 1000);

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('TvSyncControls', () => {
  it('shows the delay, nudges it and toggles pause', () => {
    const { tv, clock } = fakeTv(60_000);
    render(<TvSyncControls tv={tv} onOpenSync={() => {}} />);
    expect(screen.getByText('60 s hinter live')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'TV ist 5 s früher' }));
    expect(clock.getState().delayMs).toBe(55_000);
    fireEvent.click(screen.getByRole('button', { name: 'TV-Sync pausieren' }));
    expect(clock.getState().paused).toBe(true);
    expect(screen.getByText('pausiert')).toBeTruthy();
  });

  it('offers "Zum TV" only when the delay left the last measurement', () => {
    const { tv, clock } = fakeTv(63_000, 63_000);
    render(<TvSyncControls tv={tv} onOpenSync={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Zum TV' })).toBeNull();
    act(() => clock.nudge(5_000));
    fireEvent.click(screen.getByRole('button', { name: 'Zum TV' }));
    expect(clock.getState().delayMs).toBe(63_000);
  });
});

describe('TvSyncStatus', () => {
  it('stays visible while paused and disappears when running normally', () => {
    const { tv, clock } = fakeTv(60_000);
    const { container } = render(<TvSyncStatus tv={tv} />);
    expect(container.textContent).toBe('');
    act(() => clock.pause());
    expect(screen.getByRole('status').textContent).toContain('pausiert');
  });
});

describe('TvSyncPanel', () => {
  it('lists only live games, without scores (no spoiler in the picker)', () => {
    const { tv } = fakeTv();
    render(<TvSyncPanel tv={tv} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'CHI @ DET' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/21|17/)).toBeNull();
    expect(tv.trackGame).toHaveBeenCalledWith('g1');
  });

  it('first measurement: tap at the snap, enter the TV clock, delay = tap − snap + margin', () => {
    const { tv, clock } = fakeTv(60_000);
    render(<TvSyncPanel tv={tv} onClose={() => {}} />);
    at(20 + 64.2);
    fireEvent.click(screen.getByRole('button', { name: 'Snap!' }));
    const clockInput = screen.getByPlaceholderText('6:15') as HTMLInputElement;
    // Vorschlag: der Snap, der bei 60 s Verzögerung gerade im TV lief.
    expect(clockInput.value).toBe('14:55');
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(clock.getState()).toMatchObject({ calibratedDelayMs: 64_200 + MARGIN_MS, delayMs: 64_200 + MARGIN_MS });
    expect(screen.getByRole('status').textContent).toContain('Gemessen 64,2 s');
  });

  it('asks which play it was when the clock stood still', () => {
    const { tv, clock } = fakeTv(60_000);
    render(<TvSyncPanel tv={tv} onClose={() => {}} />);
    at(300 + 61);
    fireEvent.click(screen.getByRole('button', { name: 'Snap!' }));
    fireEvent.change(screen.getByPlaceholderText('6:15'), { target: { value: '9:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    fireEvent.click(screen.getByRole('button', { name: 'PAT' }));
    expect(clock.getState().calibratedDelayMs).toBe(61_000 + MARGIN_MS);
  });

  it('explains when no snap matches the entered clock', () => {
    const { tv, clock } = fakeTv(60_000);
    render(<TvSyncPanel tv={tv} onClose={() => {}} />);
    at(100);
    fireEvent.click(screen.getByRole('button', { name: 'Snap!' }));
    fireEvent.change(screen.getByPlaceholderText('6:15'), { target: { value: '3:33' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(screen.getByRole('status').textContent).toContain('Kein Snap bei Q1 3:33');
    expect(clock.getState().calibratedDelayMs).toBeNull();
  });

  it('after a measurement: one tap on the "next on TV" card re-syncs', () => {
    // Gemessen 63 s; TV-Zeit = T0 + 35 s, der vorige Spielzug (Snap 20 s) ist im TV durch.
    at(98);
    const { tv, clock } = fakeTv(63_000, 63_000);
    render(<TvSyncPanel tv={tv} onClose={() => {}} />);
    expect(screen.getByText('Q1 14:16 · 2nd & 6 at DET 29')).toBeTruthy();
    at(59 + 65.5);
    fireEvent.click(screen.getByRole('button', { name: 'Snap!' }));
    expect(clock.getState().calibratedDelayMs).toBe(65_500 + MARGIN_MS);
    expect(screen.queryByPlaceholderText('6:15')).toBeNull();
  });
});
