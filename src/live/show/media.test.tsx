// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Headshot } from './media';

afterEach(cleanup);

describe('Headshot', () => {
  it('renders a Sleeper team logo as a logo (contained, padded), not as a cropped photo (review #1)', () => {
    const { container } = render(
      <Headshot url="https://sleepercdn.com/images/team_logos/nfl/was.png" logo nflTeam="WAS" name="Washington Commanders" />,
    );
    expect(container.querySelector('.ls-headshot')?.classList.contains('ls-headshot-logo')).toBe(true);
  });

  it('keeps player photos as photos', () => {
    const { container } = render(<Headshot url="https://sleepercdn.com/content/nfl/players/thumb/4046.jpg" nflTeam="KC" name="Patrick Mahomes" />);
    expect(container.querySelector('.ls-headshot')?.classList.contains('ls-headshot-logo')).toBe(false);
  });
});
