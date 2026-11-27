import type { CSSProperties } from 'react';
import { motion } from 'motion/react';
import type { DirectorCommand, DirectorState, ShowMode } from '../director/types';
import { AnimatedNumber } from './AnimatedNumber';
import { formatClock, matchupAccents } from './format';
import { IDENTITY_TRANSITION, useMatchupLayoutIds, type MatchupLayoutIds } from './identity';
import { TeamAvatar } from './media';
import type { ShowMatchup, ShowModel, ShowSide } from './model';

const MODE_LABEL: Record<ShowMode, string> = { auto: 'Auto', spotlight: 'Spotlight', conference: 'Konferenz' };
const MODES: ShowMode[] = ['auto', 'spotlight', 'conference'];

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
      <path d="M12 16v5" />
    </svg>
  );
}

/** Ruhige Anzeige im Brand-Feld: welche Regie läuft, ist ein Matchup angepinnt. */
function ModeIndicator({ director }: { director: DirectorState }) {
  return (
    <span className="ls-mode" aria-label={`Regie: ${MODE_LABEL[director.mode]}`}>
      {MODES.map((mode) => (
        <span key={mode} className={mode === director.mode ? 'is-on' : undefined}>
          {MODE_LABEL[mode]}
        </span>
      ))}
      {director.pinnedUntil != null && (
        <span className="ls-mode-pin" title={`Angepinnt bis ${formatClock(director.pinnedUntil)}`}>
          <PinIcon />
          bis {formatClock(director.pinnedUntil)}
        </span>
      )}
    </span>
  );
}

function Brand({ model, director }: { model: ShowModel; director: DirectorState }) {
  return (
    <div className="ls-brand">
      <TeamAvatar className="ls-brand-logo" name={model.leagueName} imageUrl={model.leagueAvatarUrl} accent="#6366f1" />
      <span className="ls-brand-text">
        <span className="ls-brand-league">{model.leagueName}</span>
        <span className="ls-brand-week">Week {model.week}</span>
        <span className="ls-brand-status">
          {model.dayFinished ? (
            'Final'
          ) : (
            <span className="ls-live">
              <span className="ls-dot" />
              {model.status.source === 'sim' ? 'Simulation' : 'Live'}
              {model.status.lastUpdated != null && ` · Stand ${formatClock(model.status.lastUpdated)}`}
            </span>
          )}
        </span>
        <ModeIndicator director={director} />
      </span>
    </div>
  );
}

function TileRow({ side, accent, leading, ids }: { side: ShowSide; accent: string; leading: boolean; ids: MatchupLayoutIds }) {
  const avatarId = ids.avatar(side.rosterId);
  const scoreId = ids.score(side.rosterId);
  return (
    <span className={`ls-tile-row ${leading ? 'is-leading' : ''}`}>
      <TeamAvatar key={`avatar-${avatarId ?? 'plain'}`} className="ls-tile-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={accent} layoutId={avatarId} />
      {/* Owner statt Teamname: kurz, und auf der Party kennt jeder die Leute. */}
      <span className="ls-tile-owner" title={side.teamName}>
        {side.ownerName}
      </span>
      <AnimatedNumber key={`score-${scoreId ?? 'plain'}`} layoutId={scoreId} className="ls-tile-score" value={side.points} />
    </span>
  );
}

function RailTile({
  matchup,
  active,
  reason,
  onFocus,
}: {
  matchup: ShowMatchup;
  active: boolean;
  reason: string | undefined;
  onFocus(matchupId: number): void;
}) {
  const ids = useMatchupLayoutIds(matchup.matchupId, 'rail');
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const style = { '--ca': firstAccent, '--cb': secondAccent, '--p': `${(first.winProbability ?? 0.5) * 100}%` } as CSSProperties;

  return (
    <button
      type="button"
      className={`ls-tile ${active ? 'is-on' : ''} ${matchup.finished ? 'is-final' : ''}`}
      style={style}
      onClick={() => onFocus(matchup.matchupId)}
    >
      <TileRow side={first} accent={firstAccent} leading={!second || first.points >= second.points} ids={ids} />
      {second ? (
        <TileRow side={second} accent={secondAccent} leading={second.points > first.points} ids={ids} />
      ) : (
        <span className="ls-tile-row">Spielfrei</span>
      )}
      <motion.span key={`winbar-${ids.winBar ?? 'plain'}`} className="ls-winbar ls-tile-bar" layoutId={ids.winBar} transition={IDENTITY_TRANSITION} />
      <span className="ls-tile-status">
        {matchup.finished ? (
          'Final'
        ) : reason ? (
          <span className="ls-reason">
            <span className="ls-dot" />
            <span className="ls-ellipsis">{reason}</span>
          </span>
        ) : matchup.livePlayers > 0 ? (
          <>
            <span className="ls-dot" />
            {matchup.livePlayers} live
          </>
        ) : (
          `${first.playersLeft.pre + (second?.playersLeft.pre ?? 0)} offen`
        )}
      </span>
    </button>
  );
}

/** Oberste Zeile in beiden Ansichten: Liga + Regie-Modus, dann ein Tile je Matchup. */
export function ScoreRail({
  model,
  director,
  onDirectorCommand,
}: {
  model: ShowModel;
  director: DirectorState;
  onDirectorCommand(command: DirectorCommand): void;
}) {
  const activeId = director.view === 'spotlight' ? director.matchupId : null;
  return (
    <nav className="ls-rail" style={{ '--tiles': model.matchups.length } as CSSProperties} aria-label="Matchups">
      <Brand model={model} director={director} />
      {model.matchups.map((matchup) => (
        <RailTile
          key={matchup.matchupId}
          matchup={matchup}
          active={matchup.matchupId === activeId}
          reason={director.reasonByMatchup[matchup.matchupId]}
          onFocus={(matchupId) => onDirectorCommand({ type: 'focus', matchupId })}
        />
      ))}
    </nav>
  );
}
