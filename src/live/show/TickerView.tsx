import type { DirectorCommand } from '../director/types';
import { formatPoints, formatProjection } from './format';
import { hasUpcomingProjection, kickoffLabel, paceClass } from './players';
import { PointsDelta } from './pointsDelta';
import type { ShowMatchup, ShowPlayer, ShowSide } from './model';
import { ResultBox } from './ResultBox';

type TileState = 'live' | 'idle' | 'done' | 'pre';

function tileState(player: ShowPlayer): TileState {
  if (player.status === 'live') return player.onField === false ? 'idle' : 'live';
  return player.status === 'pre' ? 'pre' : 'done';
}

/** "J. Jefferson" -> "Jefferson"; Defense -> "KC D/ST". */
function surname(player: ShowPlayer): string {
  if (player.position === 'DEF') return player.nflTeam ? `${player.nflTeam} D/ST` : player.shortName;
  return player.shortName.replace(/^\S+\.\s+/, '');
}

/**
 * Ein Spieler im Ticker (sketch-v11): Zustand über Fläche + Schriftgewicht. Live mit Ball orange
 * getönt und fett, Red Zone stärker getönt, Seitenlinie neutral, fertig blass, offen nur Umriss. Offen mit
 * Projektion: Anstoß rückt an die Stelle der Position, die Projektion an die der Punkte.
 */
function TickerTile({ player, showRedZone }: { player: ShowPlayer; showRedZone: boolean }) {
  const state = tileState(player);
  const redZone = showRedZone && state === 'live' && player.redZone != null;
  const upcoming = hasUpcomingProjection(player);
  return (
    <li className={`ls-ttile is-${state} ${redZone ? 'is-rz' : ''}`}>
      <span className="ls-ttile-name">
        {player.status === 'live' && <span className="ls-dot" />}
        <span className="ls-ellipsis">{surname(player)}</span>
      </span>
      <span className={`ls-ttile-meta ${redZone ? 'ls-rz' : ''}`}>
        {redZone ? (
          <>
            <span className="ls-ttile-long">Red Zone</span>
            <span className="ls-ttile-short">RZ</span>
          </>
        ) : upcoming ? (
          kickoffLabel(player)
        ) : (
          (player.position ?? '')
        )}
      </span>
      <span className={`ls-ttile-pt ${paceClass(player)}`}>
        <PointsDelta playerId={player.playerId} />
        {upcoming ? (
          <span className="ls-ttile-proj">{formatProjection(player.projection)}</span>
        ) : player.status === 'pre' ? (
          kickoffLabel(player)
        ) : player.status === 'bye' ? (
          'Bye'
        ) : (
          formatPoints(player.points)
        )}
      </span>
    </li>
  );
}

function TickerList({ side, showRedZone }: { side: ShowSide; showRedZone: boolean }) {
  return (
    <ol className="ls-tlist" aria-label={side.teamName}>
      {/* Kaderreihenfolge unabhängig vom Zustand: Zeilen springen nie. */}
      {side.starters.map((player) => (
        <TickerTile key={player.playerId} player={player} showRedZone={showRedZone} />
      ))}
    </ol>
  );
}

/**
 * Ticker (H8, sketch-v11): eine Karte je Matchup über die volle Höhe - Ergebnis-Box als Kopf, darunter
 * beide Aufstellungen nebeneinander. Klick auf eine Karte holt das Matchup ins Spotlight.
 */
export function TickerView({
  matchups,
  showRedZone,
  onDirectorCommand,
}: {
  matchups: ShowMatchup[];
  showRedZone: boolean;
  onDirectorCommand(command: DirectorCommand): void;
}) {
  return (
    <section className="ls-ticker">
      {matchups.map((matchup) => {
        const [first, second] = matchup.sides;
        return (
          <article
            key={matchup.matchupId}
            className="ls-tcard"
            role="button"
            tabIndex={0}
            aria-label={`${first.ownerName}${second ? ` gegen ${second.ownerName}` : ''} im Spotlight zeigen`}
            onClick={() => onDirectorCommand({ type: 'focus', matchupId: matchup.matchupId })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onDirectorCommand({ type: 'focus', matchupId: matchup.matchupId });
            }}
          >
            <ResultBox matchup={matchup} className="ls-tcard-head" />
            <div className="ls-tcols">
              <TickerList side={first} showRedZone={showRedZone} />
              <span className="ls-tcols-rule" />
              {second ? <TickerList side={second} showRedZone={showRedZone} /> : <span />}
            </div>
          </article>
        );
      })}
    </section>
  );
}
