import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { espnHeadshotUrl } from '../../lib/espnMedia';
import { formatPoints, formatProjection } from './format';
import { IDENTITY_TRANSITION, usePlayerLayoutIds } from './identity';
import type { ShowPlayersMap } from './inserts/insertContent';
import { Headshot } from './media';
import { PointsDelta } from './pointsDelta';
import type { ShowPlayer, ShowSide } from './model';

/**
 * Spielerdarstellung nach dem Layout-Guide: live mit eigener Einheit auf dem Feld = groß (Foto mit
 * Trikotnummer, Statlinie), live an der Seitenlinie = ruhige Zeile (H6), fertig/kommt noch = eine
 * Zeile. Dieselbe `player-{id}`-Identität in Spotlight-Zeile, Konferenz-Zeile und kleiner Zeile lässt
 * Motion zwischen ihnen morphen.
 */

export interface SplitStarters {
  live: ShowPlayer[];
  /** Live und die eigene Einheit steht auf dem Feld (oder Ballbesitz unbekannt). */
  onField: ShowPlayer[];
  /** Live, aber die eigene Einheit ist gerade nicht auf dem Feld (kann nicht punkten). */
  idle: ShowPlayer[];
  /** Fertig, dann noch nicht gestartet. */
  rest: ShowPlayer[];
}

/**
 * Live zuerst, dann fertig, dann noch nicht gestartet; innerhalb jeder Gruppe in Aufstellungsreihenfolge.
 * Nicht nach Punkten sortieren: sonst springen Zeilen bei jedem Poll.
 */
export function splitStarters(side: ShowSide): SplitStarters {
  const live = side.starters.filter((player) => player.status === 'live');
  const done = side.starters.filter((player) => player.status === 'done' || player.status === 'bye');
  const pre = side.starters.filter((player) => player.status === 'pre');
  return {
    live,
    onField: live.filter((player) => player.onField !== false),
    idle: live.filter((player) => player.onField === false),
    rest: [...done, ...pre],
  };
}

/** Leichte Tönung der Punkte, wenn der Spieler deutlich über/unter seiner anteiligen Projektion liegt. */
export function paceClass(player: ShowPlayer): string {
  return player.pace ? `ls-pace-${player.pace}` : '';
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

/** Foto mit Trikotnummer als kleines Badge unten rechts (H2); beide morphen getrennt (TD-Hero). */
function PlayerPhoto({
  player,
  players,
  ids,
  className,
  showNumber = true,
}: {
  player: ShowPlayer;
  players: ShowPlayersMap;
  ids: ReturnType<typeof usePlayerLayoutIds>;
  className: string;
  showNumber?: boolean;
}) {
  return (
    <span className={`ls-photo ${className}`}>
      <Headshot
        key={`photo-${ids.photo ?? 'plain'}`}
        className="ls-photo-img"
        url={player.headshotUrl}
        fallbackUrl={player.headshotFallbackUrl ?? espnHeadshotUrl(players[player.playerId]?.espn_id)}
        logo={player.position === 'DEF'}
        nflTeam={player.nflTeam}
        name={player.name}
        layoutId={ids.photo}
      />
      {showNumber && player.number != null && (
        <motion.span key={`number-${ids.number ?? 'plain'}`} className="ls-photo-no" layoutId={ids.number} transition={IDENTITY_TRANSITION}>
          {player.number}
        </motion.span>
      )}
    </span>
  );
}

/** Große Live-Zeile im Spotlight: Spieler, dessen Einheit auf dem Feld steht. */
export function LiveRow({ player, players, showRedZone }: { player: ShowPlayer; players: ShowPlayersMap; showRedZone: boolean }) {
  const ids = usePlayerLayoutIds(player.playerId, true);
  return (
    <motion.li
      layoutId={ids.row}
      layout={ids.row ? true : undefined}
      transition={IDENTITY_TRANSITION}
      className={`ls-live-row ${player.justScored ? 'is-scored' : ''}`}
    >
      <PlayerPhoto player={player} players={players} ids={ids} className="ls-live-photo" />
      <span className="ls-live-body">
        <span className="ls-live-name">
          {player.name}
          <small>{[player.position, player.nflTeam].filter(Boolean).join(' · ')}</small>
        </span>
        <span className="ls-live-meta">{liveMeta(player, showRedZone)}</span>
      </span>
      <span className={`ls-live-points ${paceClass(player)}`}>
        <PointsDelta playerId={player.playerId} />
        {formatPoints(player.points)}
        {player.projection != null && <small>Proj. {formatProjection(player.projection)}</small>}
      </span>
    </motion.li>
  );
}

/** Spotlight: live, aber die eigene Einheit steht nicht auf dem Feld - eine ruhigere Zeile (H6). */
export function IdleRow({ player, players }: { player: ShowPlayer; players: ShowPlayersMap }) {
  const ids = usePlayerLayoutIds(player.playerId, true);
  return (
    <motion.li
      layoutId={ids.row}
      layout={ids.row ? true : undefined}
      transition={IDENTITY_TRANSITION}
      className={`ls-live-row is-idle ${player.justScored ? 'is-scored' : ''}`}
    >
      <PlayerPhoto player={player} players={players} ids={ids} className="ls-live-photo" />
      <span className="ls-live-name">
        {player.name}
        <small>{[player.position, player.nflTeam, player.gameClock].filter(Boolean).join(' · ')}</small>
      </span>
      <span className={`ls-live-points ${paceClass(player)}`}>
        <PointsDelta playerId={player.playerId} />
        {formatPoints(player.points)}
      </span>
    </motion.li>
  );
}

/** Anstoßzeit eines Spielers, der noch nicht spielt. */
export function kickoffLabel(player: ShowPlayer): string {
  return player.gameClock ?? 'offen';
}

/** Spielt noch nicht und hat eine Projektion: die Zeile zeigt Anstoß und Projektion statt nur den Anstoß. */
export function hasUpcomingProjection(player: ShowPlayer): player is ShowPlayer & { projection: number } {
  return player.status === 'pre' && player.projection != null;
}

function lineValue(player: ShowPlayer): ReactNode {
  if (hasUpcomingProjection(player)) {
    return (
      <>
        <span className="ls-line-kickoff">{kickoffLabel(player)}</span>
        <span className="ls-line-proj">
          <small>Proj. </small>
          {formatProjection(player.projection)}
        </span>
      </>
    );
  }
  if (player.status === 'pre') return kickoffLabel(player);
  if (player.status === 'bye') return 'Bye';
  return formatPoints(player.points);
}

/**
 * Eine ruhige Zeile: Position, #Nummer, Name, Punkte bzw. Kickoff + Projektion. `compact` (Konferenz): nur
 * Name und Wert. Live-Spieler an der Seitenlinie (Konferenz) stehen in Textfarbe, fertige gedämpft, offene dim.
 */
export function SmallLine({ player, shared, compact = false }: { player: ShowPlayer; shared: boolean; compact?: boolean }) {
  const ids = usePlayerLayoutIds(player.playerId, shared);
  return (
    <motion.li layoutId={ids.row} transition={IDENTITY_TRANSITION} className={`ls-line is-${player.status} ${compact ? 'is-compact' : ''}`}>
      {!compact && <span className="ls-line-pos">{player.position ?? ''}</span>}
      {!compact && <span className="ls-line-no">{player.number != null ? `#${player.number}` : ''}</span>}
      <span className="ls-line-name ls-ellipsis">
        {player.shortName}
        {player.status === 'live' && <span className="ls-visually-hidden"> (live)</span>}
      </span>
      <span className={`ls-line-pt ${paceClass(player)}`}>
        <PointsDelta playerId={player.playerId} />
        {lineValue(player)}
      </span>
    </motion.li>
  );
}

/** Konferenz-Widget: Live-Spieler auf dem Feld; morpht beim Wechsel ins Spotlight in die große Zeile. */
/**
 * Konferenz-Reihe. `detailed` (gewachsenes Widget, sketch-v16): zweizeilig mit Statlinie bzw. Red Zone
 * und Uhr wie im Spotlight; `idle`: live an der Seitenlinie, gedämpft.
 */
export function WidgetRow({
  player,
  players,
  shared,
  showRedZone,
  variant = 'plain',
}: {
  player: ShowPlayer;
  players: ShowPlayersMap;
  shared: boolean;
  showRedZone: boolean;
  variant?: 'plain' | 'detailed' | 'idle';
}) {
  const ids = usePlayerLayoutIds(player.playerId, shared);
  return (
    <motion.li layoutId={ids.row} transition={IDENTITY_TRANSITION} className={`ls-wrow is-${variant} ${player.justScored ? 'is-scored' : ''}`}>
      <PlayerPhoto player={player} players={players} ids={ids} className="ls-wrow-photo" showNumber={variant !== 'idle'} />
      {variant === 'detailed' ? (
        <span className="ls-wrow-text">
          <span className="ls-wrow-name ls-ellipsis">{player.shortName}</span>
          <span className="ls-wrow-meta ls-ellipsis">{liveMeta(player, showRedZone)}</span>
        </span>
      ) : (
        <span className="ls-wrow-name ls-ellipsis">{player.shortName}</span>
      )}
      {variant === 'plain' && showRedZone && player.redZone && <span className="ls-wrow-rz">RZ</span>}
      <span className={`ls-wrow-pt ${paceClass(player)}`}>
        <PointsDelta playerId={player.playerId} />
        {formatPoints(player.points)}
      </span>
    </motion.li>
  );
}
