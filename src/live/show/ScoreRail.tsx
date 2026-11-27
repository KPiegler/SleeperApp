import type { CSSProperties } from 'react';
import { AnimatedNumber } from './AnimatedNumber';
import { matchupAccents } from './format';
import { TeamAvatar } from './media';
import type { ShowMatchup, ShowSide } from './model';

function RailSide({ side, accent, leading }: { side: ShowSide; accent: string; leading: boolean }) {
  const scoring = side.starters.some((player) => player.justScored);
  return (
    <div className={`ls-rail-side ${leading ? 'is-leading' : ''} ${scoring ? 'is-scoring' : ''}`}>
      <TeamAvatar className="ls-rail-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={accent} />
      {/* Owner-Namen statt Teamnamen: kurz, und auf der Party kennt jeder die Leute. */}
      <span className="ls-rail-name" title={side.teamName}>
        {side.ownerName}
      </span>
      <AnimatedNumber className="ls-rail-score" value={side.points} />
    </div>
  );
}

function RailTile({
  matchup,
  active,
  onSelect,
}: {
  matchup: ShowMatchup;
  active: boolean;
  onSelect: (matchupId: number) => void;
}) {
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const firstProbability = first.winProbability ?? 0.5;
  const livePlayers = matchup.livePlayers;
  const playersLeft = first.playersLeft.pre + (second?.playersLeft.pre ?? 0);
  const style = {
    '--accent-a': firstAccent,
    '--accent-b': secondAccent,
    '--prob-a': firstProbability,
  } as CSSProperties;

  return (
    <button
      type="button"
      className={`ls-rail-tile ${active ? 'is-active' : ''} ${matchup.finished ? 'is-final' : ''}`}
      style={style}
      onClick={() => onSelect(matchup.matchupId)}
    >
      <RailSide side={first} accent={firstAccent} leading={!!second && first.points > second.points} />
      {second ? (
        <RailSide side={second} accent={secondAccent} leading={second.points > first.points} />
      ) : (
        <div className="ls-rail-side ls-rail-bye">Spielfrei</div>
      )}
      <div className="ls-rail-meta">
        <span className="ls-rail-prob" aria-hidden="true">
          <span className="ls-rail-prob-fill" />
        </span>
        {matchup.finished ? (
          <span className="ls-rail-status ls-rail-final">Final</span>
        ) : (
          <span className="ls-rail-status">
            {livePlayers > 0 && (
              <>
                <span className="ls-live-dot" />
                {livePlayers} live
              </>
            )}
            {livePlayers > 0 && playersLeft > 0 && ' · '}
            {playersLeft > 0 && `${playersLeft} offen`}
          </span>
        )}
      </div>
    </button>
  );
}

export function ScoreRail({
  matchups,
  activeMatchupId,
  onSelect,
}: {
  matchups: ShowMatchup[];
  activeMatchupId: number | null;
  onSelect: (matchupId: number) => void;
}) {
  return (
    <div className="ls-rail">
      {matchups.map((matchup) => (
        <RailTile key={matchup.matchupId} matchup={matchup} active={matchup.matchupId === activeMatchupId} onSelect={onSelect} />
      ))}
    </div>
  );
}
