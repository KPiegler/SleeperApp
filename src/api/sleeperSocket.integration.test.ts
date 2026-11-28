import { describe, expect, it } from 'vitest';
import { connectSleeperLiveSocket } from './sleeperSocket';

/** Echter Verbindungstest gegen Sleepers Socket: `LIVE_API=1 npm test`, sonst übersprungen. */
describe.skipIf(!import.meta.env.LIVE_API)('Sleeper live socket (real network)', () => {
  it('joins the public score channels without credentials', async () => {
    const live = connectSleeperLiveSocket();
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`status ${live.status()} after 10 s`)), 10_000);
        live.onStatus(() => {
          if (live.status() !== 'live') return;
          clearTimeout(timeout);
          resolve();
        });
      });
      expect(live.status()).toBe('live');
    } finally {
      live.close();
    }
  }, 15_000);
});
