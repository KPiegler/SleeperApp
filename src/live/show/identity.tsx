import { createContext, useContext } from 'react';
import type { DirectorView } from '../director/types';

/**
 * "Matched identity": dasselbe Element (Score, Avatar, Siegchance-Balken, Spielerfoto) existiert an
 * mehreren Orten der Show. Motion morpht zwischen zwei Elementen mit gleicher `layoutId`, solange zu
 * jedem Zeitpunkt genau eines davon die ID trägt. Diese Datei entscheidet, wer sie gerade trägt.
 */

export const IDENTITY_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const IDENTITY_TRANSITION = { duration: 0.5, ease: IDENTITY_EASE } as const;

export const layoutIds = {
  score: (matchupId: number, rosterId: number) => `matchup-${matchupId}-score-${rosterId}`,
  winBar: (matchupId: number) => `matchup-${matchupId}-winbar`,
  panel: (matchupId: number) => `matchup-${matchupId}-panel`,
  avatar: (rosterId: number) => `team-${rosterId}-avatar`,
  player: (playerId: string) => `player-${playerId}`,
  playerPhoto: (playerId: string) => `player-${playerId}-photo`,
  playerNumber: (playerId: string) => `player-${playerId}-number`,
  seed: (rosterId: number) => `seed-${rosterId}`,
};

/** Wo die Identität eines Matchups (Scores, Avatare, Balken) gerade sitzt. */
export type IdentityHost = 'spotlight' | 'card';

/**
 * In der Konferenz trägt jede Karte die Identität ihres Matchups (jede Karte morpht per Klick ins
 * Spotlight). Im Spotlight trägt der Kopf das fokussierte Matchup. Ergebnis-Boxen und Ticker tragen
 * nichts: Wechsel von dort sind ein Crossfade (Owner-Feedback H5, Morph aus der Rail wirkte kaputt).
 */
export function identityHost(matchupId: number, view: DirectorView, focusedMatchupId: number | null): IdentityHost | null {
  if (view === 'conference') return 'card';
  if (view === 'spotlight' && matchupId === focusedMatchupId) return 'spotlight';
  return null;
}

export interface IdentityState {
  /** Shared-Layout an (Übergänge-Feature); aus = jedes Element bleibt an seinem Platz. */
  enabled: boolean;
  view: DirectorView;
  focusedMatchupId: number | null;
  /** Foto + Nummer dieses Spielers stecken gerade im Touchdown-Hero. */
  heroPlayerId: string | null;
  /** Scores dieses Matchups stecken gerade im FINAL-Takeover. */
  finalMatchupId: number | null;
}

const IdentityContext = createContext<IdentityState>({
  enabled: false,
  view: 'spotlight',
  focusedMatchupId: null,
  heroPlayerId: null,
  finalMatchupId: null,
});

export const IdentityProvider = IdentityContext.Provider;

export function useIdentity(): IdentityState {
  return useContext(IdentityContext);
}

export interface MatchupLayoutIds {
  score(rosterId: number): string | undefined;
  avatar(rosterId: number): string | undefined;
  winBar: string | undefined;
  panel: string | undefined;
}

/** layoutIds eines Matchups für `host`; undefined, wenn gerade ein anderer Ort sie trägt. */
export function useMatchupLayoutIds(matchupId: number, host: IdentityHost): MatchupLayoutIds {
  const identity = useIdentity();
  const owns = identity.enabled && identityHost(matchupId, identity.view, identity.focusedMatchupId) === host;
  // Während des FINAL-Takeovers stecken die Scores dort; Avatare und Balken bleiben.
  const scoresLent = host === 'spotlight' && identity.finalMatchupId === matchupId;
  return {
    score: (rosterId) => (owns && !scoresLent ? layoutIds.score(matchupId, rosterId) : undefined),
    avatar: (rosterId) => (owns ? layoutIds.avatar(rosterId) : undefined),
    winBar: owns ? layoutIds.winBar(matchupId) : undefined,
    panel: owns ? layoutIds.panel(matchupId) : undefined,
  };
}

/** layoutIds eines Spielers; Foto + Nummer gehen während seines Touchdowns an den Hero. */
export function usePlayerLayoutIds(playerId: string, shared: boolean) {
  const identity = useIdentity();
  const on = identity.enabled && shared;
  const lent = identity.heroPlayerId === playerId;
  return {
    row: on ? layoutIds.player(playerId) : undefined,
    photo: on && !lent ? layoutIds.playerPhoto(playerId) : undefined,
    number: on && !lent ? layoutIds.playerNumber(playerId) : undefined,
  };
}
