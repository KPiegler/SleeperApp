import { useRef, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import { AnimatedNumber } from './AnimatedNumber';
import { formatPercent, formatProjection, matchupAccents } from './format';
import { IDENTITY_TRANSITION, useMatchupLayoutIds, type MatchupLayoutIds } from './identity';
import type { ShowPlayersMap } from './inserts/insertContent';
import { TeamAvatar } from './media';
import type { ShowLeverage, ShowMatchup, ShowSide } from './model';
import { IdleRow, LiveRow, SmallLine, splitStarters } from './players';
import { useHeightInUnits } from './hooks';
import { SPOTLIGHT_LIST_BUDGET, SPOTLIGHT_LIST_OVERHEAD, spotlightDensity } from './showDensity';

function SideHeader({ side, accent, mirrored, ids }: { side: ShowSide; accent: string; mirrored: boolean; ids: MatchupLayoutIds }) {
  const avatarId = ids.avatar(side.rosterId);
  return (
    <div className={`ls-spot-team ${mirrored ? 'is-mirrored' : ''}`}>
      <TeamAvatar
        key={`avatar-${avatarId ?? 'plain'}`}
        className="ls-spot-avatar"
        name={side.teamName}
        imageUrl={side.avatarUrl ?? side.ownerPhotoUrl}
        accent={accent}
        layoutId={avatarId}
      />
      <span className="ls-spot-team-text">
        <span className="ls-spot-team-name">{side.teamName}</span>
        <span className="ls-spot-team-meta">
          {[side.ownerName, side.record, side.liveSeed != null ? `Platz ${side.liveSeed}` : null].filter(Boolean).join(' · ')}
          {side.playersLeft.live > 0 && <b> · {side.playersLeft.live} live</b>}
        </span>
      </span>
    </div>
  );
}

function LeverageLine({ leverage, side }: { leverage: ShowLeverage; side: ShowSide | undefined }) {
  return (
    <p className="ls-leverage">
      Alles hängt an <b>{leverage.name}</b>: mit {leverage.threshold}+ Punkten{' '}
      <span className="ls-leverage-high">{formatPercent(leverage.highPct)}</span> für {side?.ownerName ?? 'sein Team'}, sonst{' '}
      {formatPercent(leverage.lowPct)}
    </p>
  );
}

function PlayerColumn({ side, players, showRedZone }: { side: ShowSide; players: ShowPlayersMap; showRedZone: boolean }) {
  const { live, onField, idle, rest } = splitStarters(side);
  return (
    <section className="ls-spot-list">
      <header className="ls-list-head">
        <span>{side.teamName}</span>
        {live.length > 0 && <span className="ls-list-live">{live.length} live</span>}
      </header>
      <ol className="ls-live-rows">
        {onField.map((player) => (
          <LiveRow key={player.playerId} player={player} players={players} showRedZone={showRedZone} />
        ))}
      </ol>
      {idle.length > 0 && (
        <>
          <span className="ls-idle-label">Live · Gegner hat den Ball</span>
          <ol className="ls-live-rows is-idle">
            {idle.map((player) => (
              <IdleRow key={player.playerId} player={player} players={players} />
            ))}
          </ol>
        </>
      )}
      {rest.length > 0 && (
        <ol className="ls-lines">
          {rest.map((player) => (
            <SmallLine key={player.playerId} player={player} shared />
          ))}
        </ol>
      )}
    </section>
  );
}

/** Spotlight-Panel nach sketch-v7 #spot: Kopf mit Teams, Score, Siegchance, Leverage; darunter beide Aufstellungen. */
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
  const ids = useMatchupLayoutIds(matchup.matchupId, 'spotlight');
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const firstProbability = first.winProbability ?? 0.5;
  const columnsRef = useRef<HTMLDivElement>(null);
  const columnsHeight = useHeightInUnits(columnsRef);
  const density = spotlightDensity(
    matchup.sides.filter((side): side is ShowSide => side != null).map((side) => {
      const { onField, idle, rest } = splitStarters(side);
      return { live: onField.length, idle: idle.length, rest: rest.length };
    }),
    columnsHeight != null ? columnsHeight - SPOTLIGHT_LIST_OVERHEAD : SPOTLIGHT_LIST_BUDGET,
  );
  const firstScoreId = ids.score(first.rosterId);
  const secondScoreId = second ? ids.score(second.rosterId) : undefined;
  const leverageSide = matchup.sides.find((side) => side?.rosterId === matchup.leverage?.rosterId) ?? undefined;

  return (
    <article
      className={`ls-spot is-${density} ${matchup.finished ? 'is-final' : ''}`}
      style={{ '--ca': firstAccent, '--cb': secondAccent, '--p': `${firstProbability * 100}%` } as CSSProperties}
    >
      <motion.div key={`panel-${ids.panel ?? 'plain'}`} className="ls-panel-surface" layoutId={ids.panel} transition={IDENTITY_TRANSITION} />
      <div className="ls-spot-content">
        <header className="ls-spot-head">
          <SideHeader side={first} accent={firstAccent} mirrored={false} ids={ids} />
          <div className="ls-spot-score">
            <div className="ls-spot-numbers">
              <AnimatedNumber
                key={`score-a-${firstScoreId ?? 'plain'}`}
                layoutId={firstScoreId}
                className={`ls-num ${second && second.points > first.points ? 'is-trailing' : ''}`}
                value={first.points}
              />
              <span className="ls-spot-vs">{matchup.finished ? 'Final' : 'vs'}</span>
              {second && (
                <AnimatedNumber
                  key={`score-b-${secondScoreId ?? 'plain'}`}
                  layoutId={secondScoreId}
                  className={`ls-num ${first.points >= second.points ? 'is-trailing' : ''}`}
                  value={second.points}
                />
              )}
            </div>
            {second && (
              <div className="ls-spot-proj">
                <span>Proj. {formatProjection(first.projected)}</span>
                <span>Proj. {formatProjection(second.projected)}</span>
              </div>
            )}
          </div>
          {second ? <SideHeader side={second} accent={secondAccent} mirrored ids={ids} /> : <div className="ls-spot-team is-mirrored">Spielfrei</div>}
        </header>

        {second && (
          <div className="ls-spot-wp" aria-label={`Siegchance ${formatPercent(firstProbability)}`}>
            <span>{formatPercent(firstProbability)}</span>
            <motion.span key={`winbar-${ids.winBar ?? 'plain'}`} className="ls-winbar" layoutId={ids.winBar} transition={IDENTITY_TRANSITION} />
            <span>{formatPercent(1 - firstProbability)}</span>
          </div>
        )}

        {showLeverage && matchup.leverage && <LeverageLine leverage={matchup.leverage} side={leverageSide} />}

        <div className="ls-spot-cols" ref={columnsRef}>
          <PlayerColumn side={first} players={players} showRedZone={showRedZone} />
          {second && <PlayerColumn side={second} players={players} showRedZone={showRedZone} />}
        </div>
      </div>
    </article>
  );
}
