import { describe, expect, it } from 'vitest';
import { ev } from '../events/fixtures';
import type { LiveEvent } from '../events/types';
import { countInserts } from './report';

const at = (event: LiveEvent, occurredAt: number, matchupId = 1) => ({ ...event, occurredAt, matchupId }) as LiveEvent;

describe('countInserts (Alert-Report mit smarten Alerts)', () => {
  it('ein Play mit Folgen = eine Einblendung, getrennte Momente bleiben getrennt', () => {
    const events = [at(ev.touchdown('td', 'kelce'), 0), at(ev.lead(), 5_000), at(ev.swing(), 6_000), at(ev.lead('lead2'), 120_000), at(ev.bench(), 121_000)];
    expect(countInserts(events)).toBe(3);
  });
});
