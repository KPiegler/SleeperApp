import { createContext, useContext, useMemo } from 'react';
import { fantasyAccent } from './format';
import { TeamAvatar } from './media';
import type { ShowMatchup, ShowStandingRow } from './model';
import { rootingInterests } from '../playoffs/playoffLive';
import type { TeamScenarios } from '../playoffs/playoffStakes';

interface PlayoffContextValue {
  /** Wege am letzten Spieltag (stabile Referenz bis ein Matchup endet); null = kein letzter Spieltag. */
  scenarios: ReadonlyMap<number, TeamScenarios> | null;
  standings: ShowStandingRow[];
}

const PlayoffContext = createContext<PlayoffContextValue>({ scenarios: null, standings: [] });

export const PlayoffOutlookProvider = PlayoffContext.Provider;

type Fan = Pick<ShowStandingRow, 'rosterId' | 'teamName' | 'avatarUrl'>;

/** Wer drückt welcher Seite die Daumen (letzter Spieltag, aus den Playoff-Wegen); null = nichts zu zeigen. */
function useRooting(matchup: ShowMatchup): [Fan[], Fan[]] | null {
  const { scenarios, standings } = useContext(PlayoffContext);
  const [first, second] = matchup.sides;
  return useMemo(() => {
    if (!scenarios || !second || matchup.finished) return null;
    const sides = rootingInterests(scenarios, [first.rosterId, second.rosterId]);
    if (sides.first.length === 0 && sides.second.length === 0) return null;
    const team = (rosterId: number) => standings.find((row) => row.rosterId === rosterId);
    const fans = (ids: number[]) => ids.map(team).filter((row): row is ShowStandingRow => row != null);
    return [fans(sides.first), fans(sides.second)];
  }, [scenarios, standings, first.rosterId, second, matchup.finished]);
}

function Heart() {
  return (
    <svg className="ls-root-heart" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z" />
    </svg>
  );
}

function Stack({ fans }: { fans: Fan[] }) {
  return (
    <span className="ls-root-stack">
      {fans.map((fan) => (
        <TeamAvatar key={fan.rosterId} className="ls-root-avatar" name={fan.teamName} imageUrl={fan.avatarUrl} accent={fantasyAccent(fan.rosterId)} />
      ))}
    </span>
  );
}

/**
 * Konferenz-Widget: rechts in der Grund-Zeile („♥ für Lisa" + Logos), damit die Spielerlisten keinen Platz verlieren
 * (alle Starter bleiben sichtbar; sketch-v23 hatte eine eigene Zeile).
 */
export function WidgetRootingLine({ matchup }: { matchup: ShowMatchup }) {
  const rooting = useRooting(matchup);
  if (!rooting) return null;
  return (
    <span className="ls-root-line" aria-label="Daumen drücken">
      <Heart />
      {rooting.map((fans, index) =>
        fans.length === 0 ? null : (
          <span key={index} className="ls-root-side">
            <span>für {matchup.sides[index]?.ownerName}</span>
            <Stack fans={fans} />
          </span>
        ),
      )}
    </span>
  );
}

/** Spotlight (sketch-v23): eine Zeile unter der Leverage-Zeile, Namen ausgeschrieben. */
export function SpotlightRootingLine({ matchup }: { matchup: ShowMatchup }) {
  const rooting = useRooting(matchup);
  if (!rooting) return null;
  const clauses = rooting
    .map((fans, index) => ({ fans, owner: matchup.sides[index]?.ownerName ?? '' }))
    .filter(({ fans }) => fans.length > 0);
  return (
    <p className="ls-root-spot">
      <Heart />
      {clauses.map(({ fans, owner }, index) => (
        <span key={owner} className="ls-root-clause">
          {index > 0 && <span className="ls-root-sep">·</span>}
          <Stack fans={fans} />
          <span>
            <b>{fans.map((fan) => fan.teamName).join(', ')}</b> {fans.length === 1 ? 'drückt' : 'drücken'} {owner} die Daumen
          </span>
        </span>
      ))}
    </p>
  );
}
