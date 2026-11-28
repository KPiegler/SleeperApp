import { describe, expect, it } from 'vitest';
import { conferenceColumns } from './conferenceLayout';

describe('conferenceColumns (sketch-v16)', () => {
  it('keeps the approved order: row-major in 3 columns, extra widget last', () => {
    expect(conferenceColumns([1, 2, 3, 4, 5], [], true)).toEqual([
      [{ kind: 'matchup', matchupId: 1, size: 'full' }, { kind: 'matchup', matchupId: 4, size: 'full' }],
      [{ kind: 'matchup', matchupId: 2, size: 'full' }, { kind: 'matchup', matchupId: 5, size: 'full' }],
      [{ kind: 'matchup', matchupId: 3, size: 'full' }, { kind: 'extra' }],
    ]);
  });

  it('collapses an inactive matchup and grows its active column partner', () => {
    const [first, second, third] = conferenceColumns([1, 2, 3, 4, 5], [4, 3], true);
    expect(first).toEqual([{ kind: 'matchup', matchupId: 1, size: 'grown' }, { kind: 'matchup', matchupId: 4, size: 'collapsed' }]);
    expect(second.map((slot) => slot.kind === 'matchup' && slot.size)).toEqual(['full', 'full']);
    // Partner ist das Playoff-Rennen: es bekommt den Platz.
    expect(third).toEqual([{ kind: 'matchup', matchupId: 3, size: 'collapsed' }, { kind: 'extra' }]);
  });

  it('does not collapse when the whole column is inactive (nobody gains the space)', () => {
    const [first] = conferenceColumns([1, 2, 3, 4, 5], [1, 4], true);
    expect(first.map((slot) => slot.kind === 'matchup' && slot.size)).toEqual(['full', 'full']);
  });

  it('works with other league sizes (6 matchups, no extra)', () => {
    const columns = conferenceColumns([1, 2, 3, 4, 5, 6], [6], false);
    expect(columns[2]).toEqual([{ kind: 'matchup', matchupId: 3, size: 'grown' }, { kind: 'matchup', matchupId: 6, size: 'collapsed' }]);
  });
});
