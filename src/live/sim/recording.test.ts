import { describe, expect, it } from 'vitest';
import type { PlayerLite } from '../../api/types';
import { espnNameIn } from './recording';

const player = (first_name: string, last_name: string, espn_id: string | null): PlayerLite =>
  ({ first_name, last_name, espn_id, team: null }) as PlayerLite;

describe('espnNameIn: ESPN spelling from the box score', () => {
  const athletes = new Map([['8439', 'Aaron Rodgers'], ['5000', 'KC Concepcion'], ['1', 'Mike Smith'], ['2', 'Mike Smith Jr.']]);

  it('uses the ESPN id first', () => {
    expect(espnNameIn(athletes, player('Aaron', 'Rodgers', '8439'))).toBe('Aaron Rodgers');
    // Sleeper liefert die ID als Zahl.
    expect(espnNameIn(athletes, player('Aaron', 'Rodgers', 8439 as unknown as string))).toBe('Aaron Rodgers');
  });

  it('without an ESPN id: the name without suffix ("KC Concepcion Jr." -> "KC Concepcion")', () => {
    expect(espnNameIn(athletes, player('KC', 'Concepcion Jr.', null))).toBe('KC Concepcion');
  });

  it('null when two athletes in the game share the name, undefined when absent', () => {
    expect(espnNameIn(athletes, player('Mike', 'Smith', '1'))).toBeNull();
    expect(espnNameIn(athletes, player('Joe', 'Nobody', null))).toBeUndefined();
  });
});
