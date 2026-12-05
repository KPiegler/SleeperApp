import type { DirectorState, ShowMode } from '../director/types';
import { formatClock } from './format';
import { TeamAvatar } from './media';
import type { ShowModel } from './model';

const MODE_LABEL: Record<ShowMode, string> = { auto: 'Auto', spotlight: 'Spotlight', conference: 'Konferenz', ticker: 'Ticker' };
const MODES: ShowMode[] = ['auto', 'spotlight', 'conference', 'ticker'];

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
      <path d="M12 16v5" />
    </svg>
  );
}

/** Welche Regie läuft, warum (Auto, klein), ist ein Matchup angepinnt - rechts in der Kopfzeile. */
function ModeIndicator({ director }: { director: DirectorState }) {
  return (
    <span className="ls-mode" role="group" aria-label={`Regie: ${MODE_LABEL[director.mode]}`}>
      {director.viewReason && (
        <span className="ls-mode-why" title="Warum die Auto-Regie das gerade zeigt">
          <span className="ls-dot" />
          <span className="ls-ellipsis">{director.viewReason}</span>
        </span>
      )}
      {director.pinnedUntil != null && (
        <span className="ls-mode-pin" title={`Angepinnt bis ${formatClock(director.pinnedUntil)}`}>
          <PinIcon />
          bis {formatClock(director.pinnedUntil)}
        </span>
      )}
      {MODES.map((mode) => (
        <span key={mode} className={mode === director.mode ? 'is-on' : undefined}>
          {MODE_LABEL[mode]}
        </span>
      ))}
    </span>
  );
}

/** Einzeilige Kopfzeile (sketch-v9/v11): Liga · Week · Quelle + Stand · Live-Spieler, rechts der Modus. */
export function TopBar({ model, director }: { model: ShowModel; director: DirectorState }) {
  const livePlayers = model.matchups.reduce((sum, matchup) => sum + matchup.livePlayers, 0);
  return (
    <header className="ls-topbar">
      <TeamAvatar className="ls-topbar-logo" name={model.leagueName} imageUrl={model.leagueAvatarUrl} accent="#6366f1" />
      <b>{model.leagueName}</b>
      <span className="ls-topbar-sep">·</span>
      <span>Week {model.week}</span>
      <span className="ls-topbar-sep">·</span>
      {model.dayFinished ? (
        <span>Final</span>
      ) : (
        <>
          <span>
            {model.status.source === 'sim' ? 'Simulation' : 'Live'}
            {model.status.lastUpdated != null && ` · Stand ${formatClock(model.status.lastUpdated)}`}
          </span>
          {livePlayers > 0 && (
            <>
              <span className="ls-topbar-sep">·</span>
              <span className="ls-live">
                <span className="ls-dot" />
                {livePlayers} Spieler live
              </span>
            </>
          )}
        </>
      )}
      <ModeIndicator director={director} />
    </header>
  );
}
