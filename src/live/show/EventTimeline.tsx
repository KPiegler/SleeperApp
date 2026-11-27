import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { LiveEvent } from '../events/types';
import { formatClock } from './format';
import { ShowIcon } from './icons';
import { EVENT_ICON, eventToneColor } from './inserts/insertContent';

export function EventTimeline({ events, maxItems }: { events: LiveEvent[]; maxItems: number }) {
  const visible = events.slice(0, maxItems);
  return (
    <section className="ls-timeline">
      <header className="ls-race-head">
        <span className="ls-kicker">Spieltag</span>
        <h2 className="ls-race-title">Verlauf</h2>
      </header>
      <ol className="ls-timeline-list">
        <AnimatePresence initial={false}>
          {visible.map((event) => (
            <motion.li
              key={event.id}
              className="ls-timeline-item"
              style={{ '--tone': eventToneColor(event.type) } as CSSProperties}
              initial={{ opacity: 0, transform: 'translateY(-12px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="ls-timeline-icon">
                <ShowIcon name={EVENT_ICON[event.type]} />
              </span>
              <span className="ls-timeline-body">
                <span className="ls-timeline-headline">
                  {event.headline}
                  <time className="ls-timeline-time">{formatClock(event.occurredAt)}</time>
                </span>
                <span className="ls-timeline-detail">{event.detail}</span>
              </span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}
