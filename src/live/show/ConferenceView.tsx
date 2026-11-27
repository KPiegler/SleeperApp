import type { CSSProperties } from 'react';
import { motion } from 'motion/react';
import { initials } from '../../lib/avatar';
import type { DirectorCommand, DirectorState } from '../director/types';
import { AnimatedNumber } from './AnimatedNumber';
import { formatPercent, formatPoints, matchupAccents } from './format';
import { IDENTITY_TRANSITION, useMatchupLayoutIds, type MatchupLayoutIds } from './identity';
import type { ShowPlayersMap } from './inserts/insertContent';
import { TeamAvatar } from './media';
import type { ShowMatchup, ShowPlayer, ShowSide } from './model';
import { LiveChip, SmallLine, splitStarters } from './players';
import { cardReason } from './cardReason';
import { CARD_DENSITY_METRICS, conferenceCardLayout } from './showDensity';

function CardTeam({ side, accent, leading, ids }: { side: ShowSide; accent: string; leading: boolean; ids: MatchupLayoutIds }) {
  const avatarId = ids.avatar(side.rosterId);
  const scoreId = ids.score(side.rosterId);
  return (
    <div className={`ls-card-team ${leading ? 'is-leading' : ''}`}>
      <TeamAvatar key={`avatar-${avatarId ?? 'plain'}`} className="ls-card-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={accent} layoutId={avatarId} />
      <span className="ls-card-names">
        <span className="ls-card-owner">{side.ownerName}</span>
        <span className="ls-card-teamname">{side.teamName}</span>
      </span>
      <AnimatedNumber key={`score-${scoreId ?? 'plain'}`} layoutId={scoreId} className="ls-card-score" value={side.points} />
    </div>
  );
}

function cardFooter(matchup: ShowMatchup, liveShownAsChip: number): string {
  const sides = matchup.sides.filter((side): side is ShowSide => side != null);
  if (matchup.finished) {
    const best = sides.flatMap((side) => side.starters).sort((left, right) => right.points - left.points)[0];
    return best ? `MVP ${best.shortName} ${formatPoints(best.points)}` : 'Final';
  }
  const done = sides.reduce((sum, side) => sum + side.playersLeft.done, 0);
  const pre = sides.reduce((sum, side) => sum + side.playersLeft.pre, 0);
  const extraLive = matchup.livePlayers - liveShownAsChip;
  return [extraLive > 0 ? `+${extraLive} live` : null, `${done} fertig`, `${pre} offen`].filter(Boolean).join(' · ');
}

function ConferenceCard({
  matchup,
  isNext,
  reason,
  players,
  showRedZone,
  onFocus,
}: {
  matchup: ShowMatchup;
  isNext: boolean;
  reason: string | undefined;
  players: ShowPlayersMap;
  showRedZone: boolean;
  onFocus(matchupId: number): void;
}) {
  const ids = useMatchupLayoutIds(matchup.matchupId, 'card');
  const shared = ids.panel != null;
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const firstProbability = first.winProbability ?? 0.5;

  // Chips: Team A, dann Team B, je in Aufstellungsreihenfolge (stabil über Polls). Kleine Zeilen nach Team gruppiert.
  const sides = matchup.sides.filter((side): side is ShowSide => side != null);
  const split = sides.map((side) => ({ side, ...splitStarters(side) }));
  const live = split.flatMap(({ side, live: livePlayers }) => livePlayers.map((player) => ({ player, side })));
  const restCount = split.reduce((sum, entry) => sum + entry.rest.length, 0);
  const { density, chipCount } = conferenceCardLayout(live.length, restCount);
  const twoColumns = CARD_DENSITY_METRICS[density].twoColumns;
  const chips = live.slice(0, chipCount);
  const overflowLive = new Set(live.slice(chipCount).map(({ player }) => player.playerId));
  // Pro Team ein Block: Live-Spieler ohne Chip-Platz zuerst, dann fertig, dann offen.
  const lineGroups: ShowPlayer[][] = split
    .map(({ side, rest }) => [...side.starters.filter((player) => overflowLive.has(player.playerId)), ...rest])
    .filter((group) => group.length > 0);

  return (
    // Klickfläche für die Maus; per Tastatur fokussieren die Rail-Tiles dasselbe Matchup.
    <motion.article
      className={`ls-card is-${density} ${isNext ? 'is-next' : ''} ${matchup.finished ? 'is-final' : ''}`}
      style={{ '--ca': firstAccent, '--cb': secondAccent, '--p': `${firstProbability * 100}%` } as CSSProperties}
      onClick={() => onFocus(matchup.matchupId)}
    >
      <motion.span key={`panel-${ids.panel ?? 'plain'}`} className="ls-panel-surface" layoutId={ids.panel} transition={IDENTITY_TRANSITION} />
      <span className="ls-card-why">
        {reason && !matchup.finished && <span className="ls-dot" />}
        <span className="ls-ellipsis">{cardReason(matchup, reason)}</span>
      </span>
      <CardTeam side={first} accent={firstAccent} leading={!second || first.points >= second.points} ids={ids} />
      {second && <CardTeam side={second} accent={secondAccent} leading={second.points > first.points} ids={ids} />}
      {second && (
        <>
          <motion.span key={`winbar-${ids.winBar ?? 'plain'}`} className="ls-winbar ls-card-bar" layoutId={ids.winBar} transition={IDENTITY_TRANSITION} />
          <span className="ls-card-pct">
            <span>{formatPercent(firstProbability)}</span>
            <span>{formatPercent(1 - firstProbability)}</span>
          </span>
        </>
      )}
      {chips.length > 0 && (
        <>
          <span className="ls-card-live">Live</span>
          <ol className="ls-chips">
            {chips.map(({ player, side }) => (
              <LiveChip
                key={player.playerId}
                player={player}
                players={players}
                teamTag={initials(side.teamName)}
                shared={shared}
                showRedZone={showRedZone}
              />
            ))}
          </ol>
        </>
      )}
      {lineGroups.map((group) => (
        <ol key={group[0].playerId} className={`ls-lines ls-card-lines ${twoColumns ? 'is-two-col' : ''}`}>
          {group.map((player) => (
            <SmallLine key={player.playerId} player={player} shared={shared} short={twoColumns} />
          ))}
        </ol>
      ))}
      <span className="ls-card-foot">{cardFooter(matchup, chipCount)}</span>
    </motion.article>
  );
}

function shortMatchupLabel(matchup: ShowMatchup): string {
  const [first, second] = matchup.sides;
  return second ? `${first.ownerName} vs ${second.ownerName}` : first.ownerName;
}

/** Konferenz-Ansicht (sketch-v7 #conf): "gleich im Spotlight"-Zeile und eine Karte je Matchup. */
export function ConferenceView({
  matchups,
  director,
  players,
  showRedZone,
  onDirectorCommand,
}: {
  matchups: ShowMatchup[];
  director: DirectorState;
  players: ShowPlayersMap;
  showRedZone: boolean;
  onDirectorCommand(command: DirectorCommand): void;
}) {
  const onFocus = (matchupId: number) => onDirectorCommand({ type: 'focus', matchupId });
  return (
    <section className="ls-conf" style={{ '--cards': matchups.length } as CSSProperties}>
      {matchups.map((matchup) => (
        <ConferenceCard
          key={matchup.matchupId}
          matchup={matchup}
          isNext={matchup.matchupId === director.matchupId}
          reason={director.reasonByMatchup[matchup.matchupId]}
          players={players}
          showRedZone={showRedZone}
          onFocus={onFocus}
        />
      ))}
    </section>
  );
}

/** "Konferenz · gleich im Spotlight: …" über den Karten. */
export function OnAirLine({ matchups, upNext }: { matchups: ShowMatchup[]; upNext: number[] }) {
  const queue = upNext
    .map((matchupId) => matchups.find((matchup) => matchup.matchupId === matchupId))
    .filter((matchup): matchup is ShowMatchup => matchup != null);
  return (
    <motion.div className="ls-onair" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={IDENTITY_TRANSITION}>
      Konferenz{queue.length > 0 && ' · gleich im Spotlight:'}
      <ol className="ls-onair-queue">
        {queue.map((matchup, index) => (
          <li key={matchup.matchupId} className={index === 0 ? 'is-now' : undefined}>
            {shortMatchupLabel(matchup)}
          </li>
        ))}
      </ol>
    </motion.div>
  );
}
