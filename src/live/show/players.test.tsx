// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createMockShowModel } from './mockModel';
import type { ShowPlayer } from './model';
import { SmallLine } from './players';

function prePlayer(overrides: Partial<ShowPlayer> = {}): ShowPlayer {
  const template = createMockShowModel().matchups[0].sides[0].starters[0];
  return { ...template, status: 'pre', points: 0, projection: 14.23, gameClock: 'So 19:00', onField: null, justScored: false, pace: null, ...overrides };
}

describe('SmallLine', () => {
  it('shows kickoff and projection for a player who has not started yet', () => {
    const { container } = render(<ol><SmallLine player={prePlayer()} shared={false} /></ol>);
    expect(container.querySelector('.ls-line-kickoff')?.textContent).toBe('So 19:00');
    expect(container.querySelector('.ls-line-proj')?.textContent).toBe('Proj. 14,2');
  });

  it('shows only the kickoff when there is no projection', () => {
    const { container } = render(<ol><SmallLine player={prePlayer({ projection: null })} shared={false} /></ol>);
    expect(container.querySelector('.ls-line-pt')?.textContent).toBe('So 19:00');
    expect(container.querySelector('.ls-line-proj')).toBeNull();
  });

  it('keeps points only for a finished player', () => {
    const { container } = render(<ol><SmallLine player={prePlayer({ status: 'done', points: 9.4 })} shared={false} /></ol>);
    expect(container.querySelector('.ls-line-pt')?.textContent).toBe('9,40');
    expect(container.querySelector('.ls-line-proj')).toBeNull();
  });
});
