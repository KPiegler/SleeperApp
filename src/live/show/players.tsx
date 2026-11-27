import { motion } from 'motion/react';
import { espnHeadshotUrl } from '../../lib/espnMedia';
import { formatPoints, formatProjection } from './format';
import { IDENTITY_TRANSITION, usePlayerLayoutIds } from './identity';
import type { ShowPlayersMap } from './inserts/insertContent';
import { Headshot } from './media';
import type { ShowPlayer, ShowSide } from './model';

/**
 * Spielerdarstellung nach dem Grundsatz des Layout-Guides: live = groß (Foto, Nummer, Statlinie),
 * fertig/kommt noch = eine ruhige Zeile. Dieselbe `player-{id}`-Identität in Spotlight-Zeile,
 * Konferenz-Chip und kleiner Zeile lässt Motion zwischen ihnen morphen.
 */

/**
 * Live zuerst, dann fertig, dann noch nicht gestartet; innerhalb jeder Gruppe in Aufstellungsreihenfolge.
 * Nicht nach Punkten sortieren: sonst springen Zeilen bei jedem Poll.
 */
export function splitStarters(side: ShowSide): { live: ShowPlayer[]; rest: ShowPlayer[] } {
  const live = side.starters.filter((player) => player.status === 'live');
  const done = side.starters.filter((player) => player.status === 'done' || player.status === 'bye');
  const pre = side.starters.filter((player) => player.status === 'pre');
  return { live, rest: [...done, ...pre] };
}

function headshotFor(player: ShowPlayer, players: ShowPlayersMap): string | null {
  return player.headshotUrl ?? espnHeadshotUrl(players[player.playerId]?.espn_id);
}

function liveMeta(player: ShowPlayer, showRedZone: boolean) {
  const clock = player.gameClock;
  if (showRedZone && player.redZone) {
    return (
      <>
        <span className="ls-rz">Red Zone · {player.redZone}</span>
        {clock && ` · ${clock}`}
      </>
    );
  }
  return [player.statLine, clock].filter(Boolean).join(' · ') || 'Live';
}

function PlayerPhoto({ player, players, layoutId, className }: { player: ShowPlayer; players: ShowPlayersMap; layoutId?: string; className: string }) {
  return (
    <Headshot
      key={`photo-${layoutId ?? 'plain'}`}
      className={className}
      url={headshotFor(player, players)}
      nflTeam={player.nflTeam}
      name={player.name}
      layoutId={layoutId}
    />
  );
}

function JerseyNumber({ number, layoutId, className }: { number: number | null; layoutId?: string; className: string }) {
  return (
    <motion.span key={`number-${layoutId ?? 'plain'}`} className={className} layoutId={layoutId} transition={IDENTITY_TRANSITION}>
      {number ?? ''}
    </motion.span>
  );
}

/** Große Live-Zeile im Spotlight. */
export function LiveRow({ player, players, showRedZone }: { player: ShowPlayer; players: ShowPlayersMap; showRedZone: boolean }) {
  const ids = usePlayerLayoutIds(player.playerId, true);
  return (
    <motion.li
      layoutId={ids.row}
      layout={ids.row ? true : undefined}
      transition={IDENTITY_TRANSITION}
      className={`ls-live-row ${player.justScored ? 'is-scored' : ''}`}
    >
      <PlayerPhoto player={player} players={players} layoutId={ids.photo} className="ls-live-photo" />
      <JerseyNumber number={player.number} layoutId={ids.number} className="ls-live-no" />
      <span className="ls-live-body">
        <span className="ls-live-name">
          {player.name}
          <small>{[player.position, player.nflTeam].filter(Boolean).join(' · ')}</small>
        </span>
        <span className="ls-live-meta">{liveMeta(player, showRedZone)}</span>
      </span>
      <span className="ls-live-points">
        {formatPoints(player.points)}
        {player.projection != null && <small>Proj. {formatProjection(player.projection)}</small>}
      </span>
    </motion.li>
  );
}

function lineValue(player: ShowPlayer, short: boolean): string {
  if (player.status === 'pre') {
    const kickoff = player.gameClock ?? 'offen';
    // "So 22:25" -> "22:25", wenn die Zeile halb so breit ist.
    return short ? kickoff.split(' ').pop() ?? kickoff : kickoff;
  }
  if (player.status === 'bye') return 'Bye';
  return formatPoints(player.points);
}

/** "J. Jefferson" -> "Jefferson"; Defense ("BAL D/ST") bleibt. */
function lastName(shortName: string): string {
  return shortName.replace(/^\S+\.\s+/, '');
}

/**
 * Eine ruhige Zeile: Position, #Nummer, Name, Punkte bzw. Kickoff. Live-Spieler ohne Platz für einen
 * Chip bekommen den Punkt. `short` (zweispaltige Konferenz-Karte): nur Nachname und Wert.
 */
export function SmallLine({ player, shared, short = false }: { player: ShowPlayer; shared: boolean; short?: boolean }) {
  const ids = usePlayerLayoutIds(player.playerId, shared);
  return (
    <motion.li layoutId={ids.row} transition={IDENTITY_TRANSITION} className={`ls-line is-${player.status}`}>
      {!short && <span className="ls-line-pos">{player.position ?? ''}</span>}
      {!short && <span className="ls-line-no">{player.number != null ? `#${player.number}` : ''}</span>}
      <span className="ls-line-name">
        {player.status === 'live' && <span className="ls-dot" aria-label="live" />}
        <span className="ls-ellipsis">{short ? lastName(player.shortName) : player.shortName}</span>
      </span>
      <span className="ls-line-pt">{lineValue(player, short)}</span>
    </motion.li>
  );
}

/** Live-Chip der Konferenz-Karte; morpht beim Wechsel ins Spotlight in die große Zeile. */
export function LiveChip({
  player,
  players,
  teamTag,
  shared,
  showRedZone,
}: {
  player: ShowPlayer;
  players: ShowPlayersMap;
  teamTag: string;
  shared: boolean;
  showRedZone: boolean;
}) {
  const ids = usePlayerLayoutIds(player.playerId, shared);
  return (
    <motion.li layoutId={ids.row} transition={IDENTITY_TRANSITION} className={`ls-chip ${player.justScored ? 'is-scored' : ''}`}>
      <PlayerPhoto player={player} players={players} layoutId={ids.photo} className="ls-chip-photo" />
      <JerseyNumber number={player.number} layoutId={ids.number} className="ls-chip-no" />
      <span className="ls-chip-name">
        {player.shortName}
        <small className={showRedZone && player.redZone ? 'ls-rz' : undefined}>
          {showRedZone && player.redZone ? 'Red Zone' : player.gameClock ?? 'Live'} · {teamTag}
        </small>
      </span>
      <span className="ls-chip-pt">{formatPoints(player.points)}</span>
    </motion.li>
  );
}
