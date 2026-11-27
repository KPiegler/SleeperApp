import type { CSSProperties } from 'react';
import type { DirectorCommand, DirectorState } from '../director/types';
import { AnimatedNumber } from './AnimatedNumber';
import { formatPercent, matchupAccents } from './format';
import { TeamAvatar } from './media';
import type { ShowMatchup, ShowModel, ShowSide } from './model';

function BoxSide({ side, accent, leading, mirrored }: { side: ShowSide; accent: string; leading: boolean; mirrored: boolean }) {
  return (
    <span className={`ls-box-side ${leading ? 'is-leading' : ''} ${mirrored ? 'is-mirrored' : ''}`}>
      <span className="ls-box-owner">
        <TeamAvatar className="ls-box-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={accent} />
        {/* Owner statt Teamname: kurz, und auf der Party kennt jeder die Leute. */}
        <span className="ls-ellipsis" title={side.teamName}>
          {side.ownerName}
        </span>
      </span>
      <AnimatedNumber className="ls-box-score" value={side.points} />
    </span>
  );
}

/**
 * Ergebnis-Box (sketch-v9/v11): Owner A + Score links, Owner B rechts, darunter Siegchance. Kopf der
 * Spotlight-Reihe und jeder Ticker-Karte. Trägt keine Shared-Layout-IDs: Wechsel ins Spotlight ist
 * ein Crossfade (H5).
 */
export function ResultBox({ matchup, selected = false, className }: { matchup: ShowMatchup; selected?: boolean; className?: string }) {
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const probability = first.winProbability ?? 0.5;
  const style = { '--ca': firstAccent, '--cb': secondAccent, '--p': `${probability * 100}%` } as CSSProperties;
  return (
    <div className={`ls-box ${selected ? 'is-on' : ''} ${matchup.finished ? 'is-final' : ''} ${className ?? ''}`} style={style}>
      <span className="ls-box-sides">
        <BoxSide side={first} accent={firstAccent} leading={!second || first.points >= second.points} mirrored={false} />
        {second ? (
          <BoxSide side={second} accent={secondAccent} leading={second.points > first.points} mirrored />
        ) : (
          <span className="ls-box-side is-mirrored">Spielfrei</span>
        )}
      </span>
      {second && (
        <span className="ls-box-wp" role="img" aria-label={`Siegchance ${formatPercent(probability)}`}>
          <span>{matchup.finished ? 'Final' : formatPercent(probability)}</span>
          <span className="ls-winbar ls-box-bar" />
          <span>{matchup.finished ? '' : formatPercent(1 - probability)}</span>
        </span>
      )}
    </div>
  );
}

/** Spotlight: eine Ergebnis-Box je Matchup über dem Hauptbereich; Klick holt das Matchup ins Spotlight. */
export function ResultBoxes({
  model,
  director,
  onDirectorCommand,
}: {
  model: ShowModel;
  director: DirectorState;
  onDirectorCommand(command: DirectorCommand): void;
}) {
  return (
    <nav className="ls-boxes" style={{ '--tiles': model.matchups.length } as CSSProperties} aria-label="Matchups">
      {model.matchups.map((matchup) => (
        <button
          key={matchup.matchupId}
          type="button"
          className="ls-box-button"
          onClick={() => onDirectorCommand({ type: 'focus', matchupId: matchup.matchupId })}
        >
          <ResultBox matchup={matchup} selected={matchup.matchupId === director.matchupId} />
        </button>
      ))}
    </nav>
  );
}
