import { WidgetRootingLine } from './RootingLine';
import { Fragment, useRef, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { DirectorCommand, DirectorState } from '../director/types';
import { AnimatedNumber } from './AnimatedNumber';
import { cardReason } from './cardReason';
import { conferenceColumns, type ConferenceSlot } from './conferenceLayout';
import { formatPercent, matchupAccents } from './format';
import { useHeightInUnits } from './hooks';
import { IDENTITY_TRANSITION, useMatchupLayoutIds, type MatchupLayoutIds } from './identity';
import type { ShowPlayersMap } from './inserts/insertContent';
import { TeamAvatar } from './media';
import type { ShowMatchup, ShowSide } from './model';
import { SmallLine, splitStarters, WidgetRow } from './players';
import { grownSideLayout, WIDGET_SIDE_BUDGET, widgetSideLayout } from './showDensity';

type WidgetSize = Extract<ConferenceSlot, { kind: 'matchup' }>['size'];

function WidgetOwner({ side, accent, mirrored, ids }: { side: ShowSide; accent: string; mirrored: boolean; ids: MatchupLayoutIds }) {
  const avatarId = ids.avatar(side.rosterId);
  return (
    <span className={`ls-wowner ${mirrored ? 'is-mirrored' : ''}`}>
      <TeamAvatar key={`avatar-${avatarId ?? 'plain'}`} className="ls-wowner-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={accent} layoutId={avatarId} />
      <span className="ls-ellipsis" title={side.teamName}>
        {side.ownerName}
      </span>
    </span>
  );
}

/**
 * Eine Team-Spalte: Foto-Reihen für Spieler auf dem Feld, dann Zeilen (Seitenlinie, fertig, offen).
 * Gewachsen (sketch-v16): Reihen zweizeilig mit Statlinie, Seitenlinie ebenfalls als Reihen, soweit Platz.
 */
function WidgetSide({
  side,
  budget,
  players,
  shared,
  showRedZone,
  grown,
}: {
  side: ShowSide;
  budget: number;
  players: ShowPlayersMap;
  shared: boolean;
  showRedZone: boolean;
  grown: boolean;
}) {
  const { onField, idle, rest } = splitStarters(side);
  const grownLayout = grown ? grownSideLayout(onField.length, idle.length, rest.length, budget) : null;
  const rowCount = grownLayout ? grownLayout.detailedCount : widgetSideLayout(onField.length, idle.length + rest.length, budget).rowCount;
  const idleRowCount = grownLayout?.idleRowCount ?? 0;
  const rows = onField.slice(0, rowCount);
  const idleRows = idle.slice(0, idleRowCount);
  // Nur im Notfall (fast alle live): Spieler auf dem Feld ohne Platz für eine Reihe stehen bei der Seitenlinie.
  const liveLines = [...onField.slice(rowCount), ...idle.slice(idleRowCount)];
  return (
    <section className="ls-wlist">
      {rows.length + idleRows.length > 0 && (
        <ol className="ls-wrows">
          {rows.map((player) => (
            <WidgetRow key={player.playerId} player={player} players={players} shared={shared} showRedZone={showRedZone} variant={grown ? 'detailed' : 'plain'} />
          ))}
          {idleRows.map((player) => (
            <WidgetRow key={player.playerId} player={player} players={players} shared={shared} showRedZone={showRedZone} variant="idle" />
          ))}
        </ol>
      )}
      {[liveLines, rest]
        .filter((group) => group.length > 0)
        .map((group) => (
          <ol key={group[0].playerId} className="ls-lines">
            {group.map((player) => (
              <SmallLine key={player.playerId} player={player} shared={shared} compact />
            ))}
          </ol>
        ))}
    </section>
  );
}

function ConferenceWidget({
  matchup,
  isNext,
  reason,
  inactive,
  size,
  players,
  showRedZone,
  onFocus,
}: {
  matchup: ShowMatchup;
  isNext: boolean;
  reason: string | undefined;
  /** Niemand kann gerade punkten: Grund mit grauem Punkt. */
  inactive: boolean;
  size: WidgetSize;
  players: ShowPlayersMap;
  showRedZone: boolean;
  onFocus(matchupId: number): void;
}) {
  const ids = useMatchupLayoutIds(matchup.matchupId, 'card');
  const shared = ids.panel != null;
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const firstProbability = first.winProbability ?? 0.5;
  const columnsRef = useRef<HTMLDivElement>(null);
  const budget = useHeightInUnits(columnsRef) ?? WIDGET_SIDE_BUDGET;
  const firstScoreId = ids.score(first.rosterId);
  const secondScoreId = second ? ids.score(second.rosterId) : undefined;

  return (
    // Klickfläche für die Maus; per Tastatur wählen 1–5 dasselbe Matchup.
    // Größenwechsel (einklappen/wachsen, sketch-v16): Fläche morpht, Inhalt gleitet ohne Verzerrung, Listen blenden.
    <motion.article
      className={`ls-widget is-${size} ${isNext ? 'is-next' : ''} ${matchup.finished ? 'is-final' : ''} ${inactive ? 'is-inactive' : ''}`}
      style={{ '--ca': firstAccent, '--cb': secondAccent, '--p': `${firstProbability * 100}%` } as CSSProperties}
      role="button"
      tabIndex={0}
      aria-label={`${first.ownerName}${second ? ` gegen ${second.ownerName}` : ''} im Spotlight zeigen`}
      onClick={() => onFocus(matchup.matchupId)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onFocus(matchup.matchupId);
      }}
    >
      <motion.span key={`panel-${ids.panel ?? 'plain'}`} className="ls-panel-surface" layout layoutId={ids.panel} transition={IDENTITY_TRANSITION} />
      <motion.span layout="position" transition={IDENTITY_TRANSITION} className="ls-widget-why">
        {reason && !matchup.finished && <span className="ls-dot" />}
        <span className="ls-ellipsis">{cardReason(matchup, reason)}</span>
        <WidgetRootingLine matchup={matchup} />
      </motion.span>
      <motion.header layout="position" transition={IDENTITY_TRANSITION} className="ls-widget-head">
        <WidgetOwner side={first} accent={firstAccent} mirrored={false} ids={ids} />
        <AnimatedNumber
          key={`score-a-${firstScoreId ?? 'plain'}`}
          layoutId={firstScoreId}
          className={`ls-widget-score ${second && second.points > first.points ? 'is-trailing' : ''}`}
          value={first.points}
        />
        {second && (
          <AnimatedNumber
            key={`score-b-${secondScoreId ?? 'plain'}`}
            layoutId={secondScoreId}
            className={`ls-widget-score ${first.points >= second.points ? 'is-trailing' : ''}`}
            value={second.points}
          />
        )}
        {second ? <WidgetOwner side={second} accent={secondAccent} mirrored ids={ids} /> : <span className="ls-wowner is-mirrored">Spielfrei</span>}
      </motion.header>
      {second && (
        <motion.span
          key={`winbar-${ids.winBar ?? 'plain'}`}
          className="ls-winbar ls-widget-bar"
          layout
          layoutId={ids.winBar}
          transition={IDENTITY_TRANSITION}
          role="img"
          aria-label={`Siegchance ${formatPercent(firstProbability)}`}
        />
      )}
      <AnimatePresence initial={false}>
        {size !== 'collapsed' && (
          <motion.div
            key="lists"
            className="ls-wcols"
            ref={columnsRef}
            layout="position"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={IDENTITY_TRANSITION}
          >
            <WidgetSide side={first} budget={budget} players={players} shared={shared} showRedZone={showRedZone} grown={size === 'grown'} />
            {second && <WidgetSide side={second} budget={budget} players={players} shared={shared} showRedZone={showRedZone} grown={size === 'grown'} />}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

/**
 * Konferenz (sketch-v11): 3 × 2 Widgets - je Matchup ein kleines Spotlight, dazu als sechstes Widget
 * das Playoff-Rennen (`extra`). Kein Verlauf, keine Ergebnis-Boxen (Owner 2026-11-27). Inaktive
 * Matchups klappen auf ihren Kopf ein, das aktive Widget derselben Spalte wächst (sketch-v16, Owner 2026-11-28).
 */
export function ConferenceView({
  matchups,
  director,
  players,
  showRedZone,
  onDirectorCommand,
  extra,
}: {
  matchups: ShowMatchup[];
  director: DirectorState;
  players: ShowPlayersMap;
  showRedZone: boolean;
  onDirectorCommand(command: DirectorCommand): void;
  extra?: ReactNode;
}) {
  const onFocus = (matchupId: number) => onDirectorCommand({ type: 'focus', matchupId });
  const byId = new Map(matchups.map((matchup) => [matchup.matchupId, matchup]));
  const columns = conferenceColumns(
    matchups.map((matchup) => matchup.matchupId),
    director.inactive,
    extra != null,
  );
  return (
    <section className="ls-conf">
      {columns.map((column, index) => (
        <div key={index} className="ls-conf-col">
          {column.map((slot) => {
            if (slot.kind === 'extra') return <Fragment key="extra">{extra}</Fragment>;
            const matchup = byId.get(slot.matchupId);
            if (!matchup) return null;
            return (
              <ConferenceWidget
                key={matchup.matchupId}
                matchup={matchup}
                isNext={matchup.matchupId === director.matchupId}
                reason={director.reasonByMatchup[matchup.matchupId]}
                inactive={director.inactive.includes(matchup.matchupId)}
                size={slot.size}
                players={players}
                showRedZone={showRedZone}
                onFocus={onFocus}
              />
            );
          })}
        </div>
      ))}
    </section>
  );
}
