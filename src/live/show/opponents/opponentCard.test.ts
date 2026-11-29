import { describe, expect, it } from 'vitest';
import type { SleeperMatchup } from '../../../api/types';
import { createMockShowModel } from '../mockModel';
import type { ShowModel } from '../model';
import { duelsBetween, type HistorySeason, type LeagueHistory } from './leagueHistory';
import { buildOpponentCards } from './opponentCard';

/** Ein Spiel als Sleeper-Matchup-Paar; Bank = ein Spieler mit `bench` Punkten. */
function pair(matchupId: number, [rosterA, pointsA]: [number, number], [rosterB, pointsB]: [number, number], bench: [number, number] = [0, 0]): SleeperMatchup[] {
  const entry = (rosterId: number, points: number, benchPoints: number): SleeperMatchup => ({
    roster_id: rosterId,
    matchup_id: matchupId,
    points,
    starters: [`s${rosterId}`],
    players: [`s${rosterId}`, `b${rosterId}`],
    players_points: { [`s${rosterId}`]: points, [`b${rosterId}`]: benchPoints },
  });
  return [entry(rosterA, pointsA, bench[0]), entry(rosterB, pointsB, bench[1])];
}

function season(name: string, weeks: SleeperMatchup[][][], owners: Record<number, string> = {}): HistorySeason {
  const ownerByRoster = new Map<number, string>();
  for (let rosterId = 1; rosterId <= 10; rosterId += 1) ownerByRoster.set(rosterId, owners[rosterId] ?? `owner-${rosterId}`);
  return {
    season: name,
    ownerByRoster,
    weeks: weeks.map((_, index) => index + 1),
    matchupsByWeek: new Map(weeks.map((games, index) => [index + 1, games.flat()])),
  };
}

function history(...seasons: HistorySeason[]): LeagueHistory {
  return { seasons, current: seasons[seasons.length - 1] };
}

/** Mock-Spieltag; Siegchancen und Tabelle lassen sich je Test setzen. */
function model(overrides: { winA?: Record<number, number>; seeds?: Record<number, number> } = {}): ShowModel {
  const base = createMockShowModel();
  const matchups = base.matchups.map((matchup) => {
    const winA = overrides.winA?.[matchup.matchupId] ?? 0.55;
    const [first, second] = matchup.sides;
    return { ...matchup, sides: [{ ...first, winProbability: winA }, second && { ...second, winProbability: 1 - winA }] as typeof matchup.sides };
  });
  const standings = base.standings.map((row) => ({ ...row, seed: overrides.seeds?.[row.rosterId] ?? row.seed }));
  return { ...base, matchups, standings };
}

// Mock: Matchup 1 = Roster 1 vs 2, 2 = 3 vs 4, 3 = 5 vs 6, 4 = 7 vs 8, 5 = 9 vs 10.
const NEUTRAL_SEEDS = { 1: 3, 2: 4, 3: 5, 4: 6, 5: 1, 6: 2, 7: 7, 8: 8, 9: 9, 10: 10 };
const MID_SEEDS = { 1: 4, 2: 5, 3: 3, 4: 6, 5: 1, 6: 2, 7: 7, 8: 9, 9: 8, 10: 10 };

describe('duelsBetween', () => {
  it('findet Duelle über Saisons hinweg über die Owner, auch wenn die Roster-ID wechselt', () => {
    const old = season('2024', [[pair(1, [3, 100], [4, 90])]], { 3: 'owner-1', 4: 'owner-2' });
    const now = season('2025', [[pair(1, [1, 80], [2, 120])]]);
    expect(duelsBetween(history(old, now), 'owner-1', 'owner-2')).toEqual([
      { season: '2024', week: 1, points: [100, 90] },
      { season: '2025', week: 1, points: [80, 120] },
    ]);
  });

  it('ignoriert Wochen ohne Punkte (noch nicht gespielt)', () => {
    const now = season('2025', [[pair(1, [1, 0], [2, 0])]]);
    expect(duelsBetween(history(now), 'owner-1', 'owner-2')).toEqual([]);
  });
});

describe('buildOpponentCards', () => {
  it('Spitzenspiel, wenn Platz 1 und 2 aufeinandertreffen', () => {
    const card = buildOpponentCards(model({ seeds: NEUTRAL_SEEDS }), null).find((entry) => entry.matchupId === 3)!;
    expect(card.mood).toMatchObject({ kind: 'top', title: 'Spitzenspiel', reason: 'Platz 1 gegen Platz 2' });
    expect(card.effect).toBe('beams');
  });

  it('Kellerduell mit Roter Laterne, wenn der Letzte im Keller-Duell steht', () => {
    const card = buildOpponentCards(model({ seeds: NEUTRAL_SEEDS }), null).find((entry) => entry.matchupId === 5)!;
    expect(card.mood.kind).toBe('cellar');
    expect(card.mood.reason).toContain('Rote Laterne');
    expect(card.effect).toBe('thud');
    expect(card.lantern).toBe(true);
  });

  it('David gegen Goliath bei klarer Siegchance, Favorit benannt', () => {
    const card = buildOpponentCards(model({ seeds: MID_SEEDS, winA: { 4: 0.22 } }), null).find((entry) => entry.matchupId === 4)!;
    expect(card.mood).toMatchObject({ kind: 'giant', title: 'David gegen Goliath', reason: 'Jana ist mit 78 % Siegchance klarer Favorit' });
    expect(card.favourite).toBe(1);
  });

  it('Revanche, wenn der Verlierer des letzten Duells in dieser Saison wieder antritt', () => {
    const now = season('2025', [[pair(1, [1, 101.2], [2, 97.9])]]);
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), history(now)).find((entry) => entry.matchupId === 1)!;
    expect(card.mood).toMatchObject({ kind: 'revenge', title: 'Revanche', reason: 'Week 1: Lisa verlor mit 3,3 Punkten' });
    expect(card.effect).toBe('crack');
  });

  it('Erzrivalen bei vielen, ausgeglichenen Duellen', () => {
    const results: Array<[number, number]> = [[100, 90], [90, 100], [100, 90], [90, 100], [100, 90], [90, 100]];
    const seasons = results.map(([pointsA, pointsB], index) => season(String(2020 + index), [[pair(1, [1, pointsA], [2, pointsB])]]));
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), history(...seasons, season('2026', []))).find((entry) => entry.matchupId === 1)!;
    expect(card.mood).toMatchObject({ kind: 'rivals', title: 'Erzrivalen' });
    expect(card.effect).toBe('clash');
  });

  it('abgeschlossenes Matchup: kein David gegen Goliath, Ergebnis statt Siegchance', () => {
    const base = model({ seeds: MID_SEEDS, winA: { 4: 1 } });
    const finished = { ...base, matchups: base.matchups.map((matchup) => (matchup.matchupId === 4 ? { ...matchup, finished: true } : matchup)) };
    const card = buildOpponentCards(finished, null).find((entry) => entry.matchupId === 4)!;
    const [first, second] = finished.matchups.find((matchup) => matchup.matchupId === 4)!.sides;
    expect(card.mood.kind).not.toBe('giant');
    expect(card.rows.map((row) => row.label)).toEqual(['Saison', 'Ergebnis']);
    expect(card.rows[1].lead).toBe(first.points > second!.points ? 0 : 1);
  });

  it('Premiere ohne gemeinsame Vorgeschichte', () => {
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), history(season('2025', []))).find((entry) => entry.matchupId === 1)!;
    expect(card.mood).toMatchObject({ kind: 'first', title: 'Premiere' });
  });

  it('Direktvergleich: Bilanz, Schnitt und letztes Duell aus der Historie, Führender markiert', () => {
    const old = season('2024', [[pair(1, [1, 120], [2, 100])], [pair(1, [1, 90], [2, 110])]]);
    const now = season('2025', [[pair(1, [1, 130], [2, 110])]]);
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), history(old, now)).find((entry) => entry.matchupId === 1)!;
    const byLabel = Object.fromEntries(card.rows.map((row) => [row.label, row]));
    expect(byLabel.Bilanz).toMatchObject({ values: ['2', '1'], lead: 0, sub: '3 Duelle seit 2024' });
    expect(byLabel['Ø Punkte im Duell']).toMatchObject({ values: ['113,3', '106,7'], lead: 0 });
    expect(byLabel['Letztes Duell']).toMatchObject({ values: ['130,0', '110,0'], sub: 'Week 1 · 2025' });
    expect(byLabel.Siegchance).toMatchObject({ values: ['55 %', '45 %'], lead: 0 });
    expect(byLabel.Saison.sub).toBe('Platz 4 · Platz 5');
  });

  it('ohne Historie nur Saison und Siegchance, keine leeren Zeilen', () => {
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), null).find((entry) => entry.matchupId === 1)!;
    expect(card.rows.map((row) => row.label)).toEqual(['Saison', 'Siegchance']);
  });

  it('Fun Facts: höchstens einer je Seite, aus Saison-Rekorden und Direktvergleich', () => {
    const now = season('2025', [
      [pair(1, [1, 168.3], [2, 100], [0, 40]), pair(2, [3, 61.2], [4, 90])],
      [pair(1, [1, 120], [2, 119.6]), pair(2, [3, 100], [4, 99])],
    ]);
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), history(now)).find((entry) => entry.matchupId === 1)!;
    expect(card.facts.map((fact) => fact.rosterId)).toEqual([1, 2]);
    expect(card.facts[0]).toMatchObject({ value: '168,3', source: 'Fun Facts · Beste Wochenpunktzahl' });
    expect(card.facts[1]).toMatchObject({ value: '40,0 Bankpunkte', source: 'Awards · Bankwärmer' });
  });

  it('Fun Facts: nie zwei Fakten zur selben Seite; Saison-Bestwert als Fakt für die andere Seite', () => {
    const now = season('2025', [[pair(1, [1, 168.3], [2, 101.5]), pair(2, [3, 61.2], [4, 90])]]);
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), history(now)).find((entry) => entry.matchupId === 1)!;
    expect(card.facts.map((fact) => fact.rosterId)).toEqual([1, 2]);
    expect(card.facts[1]).toMatchObject({ value: '101,5', source: 'Saison · Bestwert' });
  });

  it('Fun Facts ohne Historie: nur der Punkte-Spitzenreiter der Tabelle, kein Ersatz für die andere Seite', () => {
    const cards = buildOpponentCards(model({ seeds: MID_SEEDS }), null);
    expect(cards.find((entry) => entry.matchupId === 3)!.facts).toEqual([
      { rosterId: 5, value: '1.688,4', text: 'Kevin hat die meisten Punkte der Liga erzielt.', source: 'Tabelle · Punkte' },
    ]);
    expect(cards.find((entry) => entry.matchupId === 1)!.facts).toEqual([]);
  });

  it('kein Opponent-View für Spielfrei', () => {
    const base = model();
    const bye = { ...base, matchups: [{ ...base.matchups[0], sides: [base.matchups[0].sides[0], null] as typeof base.matchups[0]['sides'] }] };
    expect(buildOpponentCards(bye, null)).toEqual([]);
  });
});
