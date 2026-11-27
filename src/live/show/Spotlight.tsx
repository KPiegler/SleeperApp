import { useRef, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, stagger, useReducedMotionConfig, type Variants } from 'motion/react';
import { AnimatedNumber } from './AnimatedNumber';
import { formatPercent, formatPoints, formatProjection, matchupAccents, positionColor } from './format';
import { Headshot, TeamAvatar } from './media';
import type { ShowLeverage, ShowMatchup, ShowPlayer, ShowSide } from './model';
import type { ShowPlayersMap } from './inserts/insertContent';
import { espnHeadshotUrl } from '../../lib/espnMedia';

const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];
const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const WIPE_DURATION = 0.9;

/** Diagonale Wischkante: oben bei `edge` %, unten 15 Prozentpunkte weiter links (gleiche Neigung wie die Streifen). */
function wipePolygon(edge: number): string {
  return `polygon(-20% 0, ${edge}% 0, ${edge - 15}% 100%, -20% 100%)`;
}

const rowListVariants: Variants = {
  hidden: {},
  show: { transition: { delayChildren: stagger(0.035, { startDelay: 0.3 }) } },
};

const rowVariants: Variants = {
  hidden: (mirrored: boolean) => ({ opacity: 0, x: mirrored ? 28 : -28 }),
  show: { opacity: 1, x: 0, transition: { duration: 0.45, ease: EASE_OUT } },
};

function playerSubline(player: ShowPlayer): string {
  if (player.status === 'pre') return player.gameClock ?? 'Kickoff folgt';
  if (player.status === 'bye') return 'Spielfrei';
  const parts = [player.statLine, player.gameClock].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : player.status === 'done' ? 'Final' : 'Live';
}

function PlayerRow({
  player,
  mirrored,
  showRedZone,
  players,
}: {
  player: ShowPlayer;
  mirrored: boolean;
  showRedZone: boolean;
  players: ShowPlayersMap;
}) {
  const headshotUrl = player.headshotUrl ?? espnHeadshotUrl(players[player.playerId]?.espn_id);
  return (
    <motion.li
      custom={mirrored}
      variants={rowVariants}
      className={`ls-row is-${player.status} ${player.justScored ? 'is-scoring' : ''} ${player.redZone && showRedZone ? 'is-redzone' : ''}`}
      style={{ '--pos-color': positionColor(player.position) } as CSSProperties}
    >
      <span className="ls-row-pos">{player.position ?? '–'}</span>
      <Headshot className="ls-row-headshot" url={headshotUrl} nflTeam={player.nflTeam} name={player.name} />
      <span className="ls-row-body">
        <span className="ls-row-name">
          <span className="ls-row-name-full">{player.name}</span>
          <span className="ls-row-name-short">{player.shortName}</span>
          {player.nflTeam && <span className="ls-row-team">{player.nflTeam}</span>}
        </span>
        <span className="ls-row-sub">
          {player.status === 'live' && <span className="ls-live-dot" />}
          {playerSubline(player)}
        </span>
      </span>
      {showRedZone && player.redZone && <span className="ls-redzone">RZ · {player.redZone}</span>}
      {player.justScored && <span className="ls-row-scored">+TD</span>}
      <span className="ls-row-points">
        <span key={player.points} className="ls-row-points-value">
          {formatPoints(player.points)}
        </span>
        {player.projection != null && player.status !== 'done' && (
          <span className="ls-row-proj">{formatProjection(player.projection)}</span>
        )}
      </span>
    </motion.li>
  );
}

function SideHeader({ side, accent, mirrored }: { side: ShowSide; accent: string; mirrored: boolean }) {
  return (
    <div className={`ls-spot-team ${mirrored ? 'is-mirrored' : ''}`} style={{ '--team-accent': accent } as CSSProperties}>
      <TeamAvatar className="ls-spot-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={accent} />
      <div className="ls-spot-team-text">
        <span className="ls-spot-team-name">{side.teamName}</span>
        <span className="ls-spot-team-meta">
          {side.ownerName} · {side.record}
          {side.liveSeed != null && <span className="ls-seed-chip">#{side.liveSeed}</span>}
        </span>
        <span className="ls-spot-left">
          <span className="ls-left-chip is-live">{side.playersLeft.live} live</span>
          <span className="ls-left-chip">{side.playersLeft.pre} offen</span>
          <span className="ls-left-chip is-done">{side.playersLeft.done} fertig</span>
        </span>
      </div>
    </div>
  );
}

function LeverageStrip({ leverage, accent }: { leverage: ShowLeverage; accent: string }) {
  return (
    <div className="ls-leverage" style={{ '--team-accent': accent } as CSSProperties}>
      <span className="ls-leverage-kicker">Alles hängt an</span>
      <span className="ls-leverage-name">{leverage.name}</span>
      <span className="ls-leverage-split">
        <span className="ls-leverage-high">
          {leverage.threshold}+ Pkt. → {formatPercent(leverage.highPct)}
        </span>
        <span className="ls-leverage-low">sonst {formatPercent(leverage.lowPct)}</span>
      </span>
    </div>
  );
}

export function MatchupSpotlight({
  matchup,
  players,
  showLeverage,
  showRedZone,
}: {
  matchup: ShowMatchup;
  players: ShowPlayersMap;
  showLeverage: boolean;
  showRedZone: boolean;
}) {
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const firstProbability = first.winProbability ?? 0.5;
  const leverageAccent = matchup.leverage?.rosterId === first.rosterId ? firstAccent : secondAccent;

  return (
    <div
      className={`ls-spot ${matchup.finished ? 'is-final' : ''}`}
      style={{ '--accent-a': firstAccent, '--accent-b': secondAccent, '--prob-a': firstProbability } as CSSProperties}
    >
      <div className="ls-spot-head">
        <SideHeader side={first} accent={firstAccent} mirrored={false} />
        <div className="ls-spot-center">
          <div className="ls-spot-scores">
            <AnimatedNumber className={`ls-spot-score ${second && first.points >= second.points ? 'is-leading' : ''}`} value={first.points} />
            <span className="ls-spot-dash">{matchup.finished ? 'Final' : 'vs'}</span>
            {second && (
              <AnimatedNumber className={`ls-spot-score ${second.points > first.points ? 'is-leading' : ''}`} value={second.points} />
            )}
          </div>
          {second && (
            <>
              <div className="ls-spot-proj">
                <span>Proj. {formatProjection(first.projected)}</span>
                <span>Proj. {formatProjection(second.projected)}</span>
              </div>
              <div className="ls-winprob" aria-label={`Siegchance ${formatPercent(firstProbability)}`}>
                <span className="ls-winprob-value">{formatPercent(firstProbability)}</span>
                <span className="ls-winprob-bar">
                  <span className="ls-winprob-fill" />
                </span>
                <span className="ls-winprob-value">{formatPercent(1 - firstProbability)}</span>
              </div>
            </>
          )}
        </div>
        {second ? <SideHeader side={second} accent={secondAccent} mirrored /> : <div className="ls-spot-team ls-spot-bye">Spielfrei</div>}
      </div>

      {showLeverage && matchup.leverage && <LeverageStrip leverage={matchup.leverage} accent={leverageAccent} />}

      <motion.div className="ls-spot-rows" variants={rowListVariants} initial="hidden" animate="show">
        <ol className="ls-rows" style={{ '--row-count': first.starters.length } as CSSProperties}>
          {first.starters.map((player) => (
            <PlayerRow key={player.playerId} player={player} mirrored={false} showRedZone={showRedZone} players={players} />
          ))}
        </ol>
        {second && (
          <ol className="ls-rows is-mirrored" style={{ '--row-count': second.starters.length } as CSSProperties}>
            {second.starters.map((player) => (
              <PlayerRow key={player.playerId} player={player} mirrored showRedZone={showRedZone} players={players} />
            ))}
          </ol>
        )}
      </motion.div>
    </div>
  );
}

/**
 * Bühne für das Spotlight: neuer Inhalt wird mit einer diagonalen Kante aufgedeckt, auf der zwei
 * Streifen in den Teamfarben des neuen Matchups mitlaufen. Der alte Inhalt bleibt darunter liegen,
 * bis er komplett verdeckt ist, damit nie Leere aufblitzt.
 */
export function SpotlightStage({
  slotKey,
  colors,
  transitions,
  children,
}: {
  slotKey: string;
  colors: [string, string];
  transitions: boolean;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotionConfig();
  const layerRef = useRef({ key: slotKey, layer: 1 });
  if (layerRef.current.key !== slotKey) layerRef.current = { key: slotKey, layer: layerRef.current.layer + 1 };
  const wipe = transitions && !reduceMotion;

  return (
    <div className="ls-spot-stage">
      <AnimatePresence initial={false}>
        <motion.div
          key={slotKey}
          className="ls-spot-pane"
          style={{ zIndex: layerRef.current.layer }}
          initial={wipe ? { clipPath: wipePolygon(0) } : { opacity: 0 }}
          // Nach dem Wisch das Clip entfernen, sonst zahlt jede Live-Animation im Pane einen Repaint.
          animate={wipe ? { clipPath: wipePolygon(135), transitionEnd: { clipPath: 'none' } } : { opacity: 1 }}
          exit={{ opacity: 0, transition: { delay: wipe ? WIPE_DURATION : 0.25, duration: 0.01 } }}
          transition={wipe ? { duration: WIPE_DURATION, ease: EASE_IN_OUT } : { duration: 0.35 }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
      {wipe && (
        <AnimatePresence initial={false}>
          <motion.div
            key={slotKey}
            className="ls-wipe"
            style={{ '--wipe-a': colors[0], '--wipe-b': colors[1], zIndex: layerRef.current.layer + 1 } as CSSProperties}
            initial={{ transform: 'translateX(-100%)' }}
            animate={{ transform: 'translateX(35%)', transitionEnd: { opacity: 0 } }}
            exit={{ opacity: 0, transition: { duration: 0 } }}
            transition={{ duration: WIPE_DURATION, ease: EASE_IN_OUT }}
          >
            <span className="ls-wipe-stripe ls-wipe-stripe-a" />
            <span className="ls-wipe-stripe ls-wipe-stripe-b" />
            <span className="ls-wipe-glint" />
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
}
