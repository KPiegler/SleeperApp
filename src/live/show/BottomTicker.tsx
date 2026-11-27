import type { CSSProperties } from 'react';
import type { LiveEvent } from '../events/types';
import { ShowIcon } from './icons';
import { EVENT_ICON, eventToneColor } from './inserts/insertContent';
import { NflLogo } from './media';
import type { ShowGame } from './model';

/** Spiele mit Liga-Startern zuerst, laufende vor geplanten vor beendeten. */
const STATE_ORDER: Record<ShowGame['state'], number> = { in: 0, pre: 1, post: 2 };

function GameChip({ game }: { game: ShowGame }) {
  const awayLeads = game.state !== 'pre' && game.away.score > game.home.score;
  const homeLeads = game.state !== 'pre' && game.home.score > game.away.score;
  return (
    <span className={`ls-game is-${game.state} ${game.redZone ? 'is-redzone' : ''}`}>
      <span className={`ls-game-team ${awayLeads ? 'is-leading' : ''}`}>
        <NflLogo className="ls-game-logo" abbr={game.away.abbr} />
        {game.away.abbr}
        {game.possession === game.away.abbr && <span className="ls-game-ball" aria-label="Ballbesitz" />}
        {game.state !== 'pre' && <b>{game.away.score}</b>}
      </span>
      <span className={`ls-game-team ${homeLeads ? 'is-leading' : ''}`}>
        {game.state !== 'pre' && <b>{game.home.score}</b>}
        {game.possession === game.home.abbr && <span className="ls-game-ball" aria-label="Ballbesitz" />}
        {game.home.abbr}
        <NflLogo className="ls-game-logo" abbr={game.home.abbr} />
      </span>
      <span className="ls-game-label">
        {game.redZone && game.downDistance ? game.downDistance : game.label}
        {game.state === 'pre' && game.broadcast ? ` · ${game.broadcast}` : ''}
      </span>
      {game.leagueStarters > 0 && <span className="ls-game-starters">{game.leagueStarters}</span>}
    </span>
  );
}

function EventChip({ event }: { event: LiveEvent }) {
  return (
    <span className="ls-ticker-event" style={{ '--tone': eventToneColor(event.type) } as CSSProperties}>
      <ShowIcon className="ls-ticker-event-icon" name={EVENT_ICON[event.type]} />
      <b>{event.headline}</b>
      <span>{event.detail}</span>
    </span>
  );
}

/**
 * Laufband unten: NFL-Spiele, auf kleineren Screens zusätzlich die letzten Ereignisse (dort gibt es
 * keine Timeline-Spalte). Inhalt doppelt, damit die Endlosschleife nahtlos ist.
 */
export function BottomTicker({
  games,
  events,
  showGames,
}: {
  games: ShowGame[];
  events: LiveEvent[];
  showGames: boolean;
}) {
  const sortedGames = showGames
    ? games.slice().sort((left, right) => {
        const starterOrder = Number(right.leagueStarters > 0) - Number(left.leagueStarters > 0);
        return starterOrder !== 0 ? starterOrder : STATE_ORDER[left.state] - STATE_ORDER[right.state];
      })
    : [];
  const itemCount = sortedGames.length + events.length;
  if (itemCount === 0) return <footer className="ls-ticker" />;
  // Gleichmäßiges Lesetempo unabhängig von der Anzahl der Einträge.
  const durationSec = Math.max(30, itemCount * 6);

  const content = (
    <>
      {events.map((event) => (
        <EventChip key={`event-${event.id}`} event={event} />
      ))}
      {sortedGames.map((game) => (
        <GameChip key={`game-${game.eventId}`} game={game} />
      ))}
    </>
  );

  return (
    <footer className="ls-ticker">
      <span className="ls-ticker-label">{showGames ? 'NFL' : 'Live'}</span>
      <div className="ls-ticker-viewport">
        <div className="ls-ticker-track" style={{ '--ticker-duration': `${durationSec}s` } as CSSProperties}>
          <div className="ls-ticker-group">{content}</div>
          <div className="ls-ticker-group" aria-hidden="true">
            {content}
          </div>
        </div>
      </div>
    </footer>
  );
}
