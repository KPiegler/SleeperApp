import { describe, expect, it } from 'vitest';
import type { LiveEvent } from '../events/types';
import { createMockShowModel } from './mockModel';
import type { ShowModel } from './model';
import { buildRecapSlides, matchupResult } from './recap';

function kinds(model: ShowModel): string[] {
  return buildRecapSlides(model).map((slide) => slide.kind);
}

describe('buildRecapSlides', () => {
  it('baut aus einem vollen Spieltag alle Slides in fester Reihenfolge, Outro zuletzt', () => {
    expect(kinds(createMockShowModel())).toEqual([
      'winners',
      'bestPlayer',
      'closestWin',
      'biggestSwing',
      'playoffPicture',
      'records',
      'exPlayer',
      'outro',
    ]);
  });

  it('enthält keine Slides über Verlierer oder Bank-Schande', () => {
    const forbidden = ['loser', 'benchShame', 'worst'];
    expect(kinds(createMockShowModel()).some((kind) => forbidden.includes(kind))).toBe(false);
  });

  it('lässt Rekord-, Ex-Spieler- und Swing-Slides ohne passende Events weg', () => {
    const model = createMockShowModel({ recentEvents: [] });
    expect(kinds(model)).toEqual(['winners', 'bestPlayer', 'closestWin', 'playoffPicture', 'outro']);
  });

  it('wählt den Spieler mit den meisten Punkten über alle Teams', () => {
    const model = createMockShowModel();
    const slide = buildRecapSlides(model).find((candidate) => candidate.kind === 'bestPlayer');
    const maxPoints = Math.max(
      ...model.matchups.flatMap((matchup) => matchup.sides.flatMap((side) => side?.starters.map((player) => player.points) ?? [])),
    );
    expect(slide?.kind === 'bestPlayer' && slide.player.points).toBe(maxPoints);
  });

  it('nimmt für den knappsten Sieg das Matchup mit dem kleinsten Abstand', () => {
    const model = createMockShowModel();
    const slide = buildRecapSlides(model).find((candidate) => candidate.kind === 'closestWin');
    const margins = model.matchups.map((matchup) => matchupResult(matchup)!.margin);
    expect(slide?.kind === 'closestWin' && slide.result.margin).toBe(Math.min(...margins));
  });

  it('zeigt den größten Swing aus Sicht des Teams, dessen Chance gestiegen ist', () => {
    const base = createMockShowModel();
    const swing: LiveEvent = {
      id: 'swing-drop', type: 'winProbSwing', priority: 60, style: 'cornerBug', occurredAt: 0, matchupId: 1,
      rosterIds: [2], headline: '', detail: '', from: 0.8, to: 0.2,
    };
    const smaller: LiveEvent = { ...swing, id: 'swing-small', rosterIds: [3], from: 0.4, to: 0.6 };
    const slide = buildRecapSlides({ ...base, recentEvents: [smaller, swing] }).find((candidate) => candidate.kind === 'biggestSwing');
    expect(slide?.kind === 'biggestSwing' && slide.side.rosterId).toBe(1);
    expect(slide?.kind === 'biggestSwing' && slide.from).toBeCloseTo(0.2);
    expect(slide?.kind === 'biggestSwing' && slide.to).toBeCloseTo(0.8);
  });

  it('überspringt den knappsten Sieg bei nur einem entschiedenen Matchup', () => {
    const base = createMockShowModel();
    expect(kinds({ ...base, matchups: base.matchups.slice(0, 1), recentEvents: [] })).not.toContain('closestWin');
  });

  it('endet immer mit dem Liga-Outro, auch ohne Daten', () => {
    const base = createMockShowModel();
    const slides = buildRecapSlides({ ...base, matchups: [], standings: [], recentEvents: [] });
    expect(slides).toEqual([{ kind: 'outro', leagueName: 'Knightmare League', week: 14 }]);
  });
});
