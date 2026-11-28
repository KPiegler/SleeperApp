import { describe, expect, it } from 'vitest';
import { composeMoment } from '../events/moments';
import type { OwnerMedia } from './model';
import { buildMockPlayers, createMockShowModel } from './mockModel';
import { describeStory } from './inserts/storyContent';
import { STORY_DEMO_PLAYERS, STORY_DEMOS, storyDemoEvents } from './storyDemos';

describe('storyDemoEvents (Vorschau-Knöpfe für den zweiten Beat)', () => {
  const model = createMockShowModel();
  const players = { ...buildMockPlayers(), ...STORY_DEMO_PLAYERS };
  const context = { model, players, ownerMedia: new Map<number, OwnerMedia>(), ownerWalkup: false };

  it.each(STORY_DEMOS)('$label erzeugt einen Moment mit Story (kein stiller Rückfall auf den klassischen Aufbau)', ({ id }) => {
    const events = storyDemoEvents(id, model, players, 1_000);
    expect(events.length).toBeGreaterThan(0);
    const { headline, chips } = composeMoment(events, 2);
    const story = describeStory({ id: headline.id, key: 'k', headline, chips, members: events, openedAt: 0, revision: 0, upgradedFrom: null }, context);
    expect(story).not.toBeNull();
  });
});
