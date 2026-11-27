import { AnimatePresence, motion } from 'motion/react';
import type { LiveEvent } from '../events/types';
import { formatClock } from './format';
import { IDENTITY_TRANSITION } from './identity';
import { timelineTitle } from './timelineTitle';

/** Verlauf (sketch-v7 .ev): neue Ereignisse schieben sich oben rein, der Rest rückt per Layout nach unten. */
export function EventTimeline({ events, maxItems }: { events: LiveEvent[]; maxItems: number }) {
  const visible = events.slice(0, maxItems);
  return (
    <section className="ls-panel ls-timeline">
      <h2>Verlauf</h2>
      <p className="ls-panel-sub">Spieltag</p>
      <ol className="ls-events">
        <AnimatePresence initial={false}>
          {visible.map((event) => (
            <motion.li
              key={event.id}
              layout="position"
              className="ls-event"
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={IDENTITY_TRANSITION}
            >
              <time className="ls-event-time">{formatClock(event.occurredAt)}</time>
              <span className="ls-event-body">
                <b>{timelineTitle(event)}</b>
                <span>{event.detail}</span>
              </span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}
