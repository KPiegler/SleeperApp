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
function model(overrides: { winA?: Record<number, number>; seeds?: Record<number, number>; final?: boolean; wins?: Record<number, number> } = {}): ShowModel {
  const base = createMockShowModel({ finalRegularWeek: overrides.final ?? false });
  const matchups = base.matchups.map((matchup) => {
    const winA = overrides.winA?.[matchup.matchupId] ?? 0.55;
    const [first, second] = matchup.sides;
    return { ...matchup, sides: [{ ...first, winProbability: winA }, second && { ...second, winProbability: 1 - winA }] as typeof matchup.sides };
  });
  const standings = base.standings.map((row) => ({ ...row, seed: overrides.seeds?.[row.rosterId] ?? row.seed }));
  const baseStandings = overrides.wins
    ? base.baseStandings.map((row) => ({ ...row, wins: overrides.wins![row.rosterId] ?? row.wins, losses: 13 - (overrides.wins![row.rosterId] ?? row.wins), pointsFor: 1500 }))
    : base.baseStandings;
  return { ...base, matchups, standings, baseStandings };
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

const card = (source: ShowModel, matchupId: number, leagueHistory: LeagueHistory | null = null) =>
  buildOpponentCards(source, leagueHistory).find((entry) => entry.matchupId === matchupId)!;

describe('buildOpponentCards · letzter Hauptrunden-Spieltag', () => {
  // Mock-Tabelle (Week 14, 6 Playoff-Plätze, 2 Freilose): Paarungen 1–2, 3–4, 5–6, 7–8, 9–10.
  it('Matchball: Mareike ist mit einem Sieg sicher drin, Tobi schon durch', () => {
    expect(card(model({ final: true, seeds: MID_SEEDS }), 2).mood).toMatchObject({ kind: 'matchball', title: 'Matchball', reason: 'Mit einem Sieg ist Mareike sicher in den Playoffs' });
  });

  it('Alles oder nichts: Sophie braucht einen Sieg und Schützenhilfe', () => {
    expect(card(model({ final: true, seeds: MID_SEEDS }), 3).mood).toMatchObject({ kind: 'allIn', title: 'Alles oder nichts', reason: 'Sophie braucht einen Sieg und Schützenhilfe' });
  });

  it('Playoff-Endspiel: wer gewinnt, ist drin', () => {
    const wins = { 1: 12, 2: 11, 5: 11, 6: 10, 7: 10, 3: 7, 4: 7, 8: 6, 9: 4, 10: 3 };
    const result = card(model({ final: true, seeds: MID_SEEDS, wins }), 2);
    expect(result.mood).toMatchObject({ kind: 'decider', title: 'Playoff-Endspiel', reason: 'Wer gewinnt, ist in den Playoffs' });
    expect(result.rows.find((row) => row.label === 'Playoffs')).toMatchObject({ values: ['Sieg = drin', 'Sieg = drin'], lead: null });
  });

  it('Kampf ums Freilos, Spielverderber, Ehrenrunde', () => {
    const wins = { 1: 12, 2: 12, 5: 12, 6: 12, 3: 8, 4: 3, 7: 8, 8: 7, 9: 2, 10: 2 };
    const source = model({ final: true, seeds: { ...MID_SEEDS, 9: 5, 10: 6 }, wins });
    expect(card(source, 1).mood).toMatchObject({ kind: 'bye', title: 'Kampf ums Freilos' });
    expect(card(source, 2).mood).toMatchObject({ kind: 'spoiler', title: 'Spielverderber', reason: 'Mareike ist raus, kann Tobi aber die Playoffs vermiesen' });
    expect(card(source, 2).rows.find((row) => row.label === 'Playoffs')?.values).toEqual(['Sieg = drin', 'Raus']);
    expect(card(source, 5).mood).toMatchObject({ kind: 'honour', title: 'Ehrenrunde' });
  });

  it('Freilos gegen Playoffs: eine Seite spielt ums Freilos, die andere um die Playoffs', () => {
    const wins = { 5: 12, 6: 11, 2: 11, 3: 9, 4: 9, 7: 9, 8: 8, 1: 8, 9: 2, 10: 2 };
    expect(card(model({ final: true, seeds: MID_SEEDS, wins }), 1).mood).toMatchObject({
      kind: 'byeVsPlayoffs',
      title: 'Freilos gegen Playoffs',
      reason: 'Lisa spielt ums Freilos, Julian um die Playoffs',
    });
  });

  it('ohne letzten Spieltag keine Playoff-Zeile', () => {
    expect(card(model({ seeds: MID_SEEDS }), 2).rows.some((row) => row.label === 'Playoffs')).toBe(false);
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

  it('Rückspiel statt Revanche, wenn das Hinspiel deutlich war', () => {
    const now = season('2025', [[pair(1, [1, 130], [2, 100])]]);
    expect(card(model({ seeds: MID_SEEDS }), 1, history(now)).mood).toMatchObject({ kind: 'rematch', title: 'Rückspiel', reason: 'Hinspiel Week 1: Julian gewann 130,0 : 100,0' });
  });

  it('Offene Rechnung nach einem Unentschieden im Hinspiel, samt Fakt', () => {
    const now = season('2025', [[pair(1, [1, 103.1], [2, 103.1])]]);
    const result = card(model({ seeds: MID_SEEDS }), 1, history(now));
    expect(result.mood).toMatchObject({ kind: 'openScore', title: 'Offene Rechnung', reason: 'Hinspiel Week 1: 103,1 : 103,1 – kein Sieger' });
    expect(result.facts[0]).toMatchObject({ value: 'Unentschieden', source: 'Direktvergleich' });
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
    expect(card.rows.map((row) => row.label)).toEqual(['Saison', 'Ø pro Woche', 'Ergebnis']);
    expect(card.rows[2].lead).toBe(first.points > second!.points ? 0 : 1);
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

  it('ohne Historie: Saison, Ø pro Woche (aus der Tabelle vor dem Spieltag) und Siegchance', () => {
    const card = buildOpponentCards(model({ seeds: MID_SEEDS }), null).find((entry) => entry.matchupId === 1)!;
    expect(card.rows.map((row) => row.label)).toEqual(['Saison', 'Ø pro Woche', 'Siegchance']);
    // Mock-Tabelle: Julian 1612,9 in 14 Spielen, Lisa 1590,2 in 14 Spielen.
    expect(card.rows[1]).toMatchObject({ values: ['115,2', '113,6'], lead: 0 });
  });

  it('nur ein früheres Duell: eine Zeile „Hinspiel“, keine Bilanz und kein Schnitt aus einem Spiel', () => {
    const now = season('2025', [[pair(1, [1, 130], [2, 100])]]);
    const result = card(model({ seeds: MID_SEEDS }), 1, history(now));
    expect(result.rows.map((row) => row.label)).toEqual(['Hinspiel', 'Saison', 'Ø pro Woche', 'Form', 'Siegchance']);
    expect(result.rows[0]).toMatchObject({ values: ['130,0', '100,0'], sub: 'Week 1 · 2025', lead: 0 });
  });

  it('höchstens 7 Zeilen (mehr passt nicht über die Bauchbinden): Ø Punkte im Duell fällt zuerst weg, Form bleibt', () => {
    const seasons = ['2022', '2023', '2024'].map((name) => season(name, [[pair(1, [1, 120], [2, 100])]]));
    const now = season('2025', [[pair(1, [1, 130], [2, 100])]]);
    const rows = card(model({ final: true, seeds: MID_SEEDS }), 1, history(...seasons, now)).rows.map((row) => row.label);
    expect(rows).toEqual(['Bilanz', 'Letztes Duell', 'Saison', 'Playoffs', 'Ø pro Woche', 'Form', 'Siegchance']);
  });

  it('Form statt Serie (Owner 2026-12-11, wie im Fußball): letzte 5 Spiele, älteste links, Vorteil = mehr Siege minus Niederlagen', () => {
    // Julian (1) gegen 110: S S N S S N S → letzte 5 = N S S N S; Lisa (2) spiegelbildlich.
    const now = season('2025', [130, 120, 90, 125, 140, 95, 135].map((points) => [pair(1, [1, points], [2, 110])]));
    const form = card(model({ seeds: MID_SEEDS }), 1, history(now)).rows.find((row) => row.label === 'Form')!;
    expect(form.sub).toBe('letzte 5');
    expect(form.form).toEqual([
      ['L', 'W', 'W', 'L', 'W'],
      ['W', 'L', 'L', 'W', 'L'],
    ]);
    expect(form.values).toEqual(['N-S-S-N-S', 'S-N-N-S-N']);
    expect(form.lead).toBe(0);
  });

  it('zwei Duelle: Bilanz und letztes Duell, der Schnitt erst ab drei Duellen', () => {
    const old = season('2024', [[pair(1, [1, 90], [2, 110])]]);
    const now = season('2025', [[pair(1, [1, 130], [2, 100])]]);
    const labels = card(model({ seeds: MID_SEEDS }), 1, history(old, now)).rows.map((row) => row.label);
    expect(labels.slice(0, 2)).toEqual(['Bilanz', 'Letztes Duell']);
    expect(labels).not.toContain('Ø Punkte im Duell');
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
