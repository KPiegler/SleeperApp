import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { fantasyAccent, formatProjection } from './format';
import { IDENTITY_EASE, IDENTITY_TRANSITION, layoutIds } from './identity';
import { TeamAvatar } from './media';
import type { ShowStandingRow } from './model';
import { detectSeedChange, formatSeedMove, PLAYOFF_TABLE_HOLD_MS, shouldShowSeedChange, type SeedChange } from './playoffChange';

const GROW_MS = 700;
const REORDER_MS = 1200;
const ROW_STAGGER_SEC = 0.06;

export interface PlayoffMoment {
  change: SeedChange;
  /** grow: Tabelle wächst in alter Reihenfolge in die Mitte; reorder: Zeilen ziehen um und bleiben stehen. */
  stage: 'grow' | 'reorder';
}

/** Löst den großen Tabellen-Moment aus, wenn sich die Live-Tabelle umstellt (siehe playoffChange.ts). */
export function usePlayoffMoment(
  standings: ShowStandingRow[],
  playoffTeams: number,
  enabled: boolean,
  cooldownMs: number,
): PlayoffMoment | null {
  const [moment, setMoment] = useState<PlayoffMoment | null>(null);
  const previousRef = useRef<ShowStandingRow[] | null>(null);
  const lastShownRef = useRef<number | null>(null);

  useEffect(() => {
    const change = detectSeedChange(previousRef.current, standings, playoffTeams);
    previousRef.current = standings;
    if (!enabled || !change || !shouldShowSeedChange(change, lastShownRef.current, Date.now(), cooldownMs)) return;
    lastShownRef.current = Date.now();
    setMoment({ change, stage: 'grow' });
  }, [standings, playoffTeams, enabled, cooldownMs]);

  const change = moment?.change ?? null;
  useEffect(() => {
    if (!change) return;
    const reorder = window.setTimeout(() => setMoment({ change, stage: 'reorder' }), GROW_MS);
    const close = window.setTimeout(() => setMoment(null), GROW_MS + REORDER_MS + PLAYOFF_TABLE_HOLD_MS);
    return () => {
      window.clearTimeout(reorder);
      window.clearTimeout(close);
    };
  }, [change]);

  return moment;
}

function record(row: ShowStandingRow): string {
  return `${row.wins}-${row.losses}${row.ties > 0 ? `-${row.ties}` : ''}`;
}

function SeedRow({ row, seed, out, shared, className, children, delay = 0 }: {
  row: ShowStandingRow;
  seed: number;
  out: boolean;
  shared: boolean;
  className: string;
  children?: ReactNode;
  delay?: number;
}) {
  const layoutId = shared ? layoutIds.seed(row.rosterId) : undefined;
  return (
    <motion.li
      key={`seed-${layoutId ?? 'plain'}`}
      layout={shared ? true : undefined}
      layoutId={layoutId}
      transition={{ layout: { duration: 0.6, ease: IDENTITY_EASE, delay } }}
      className={`${className} ${out ? 'is-out' : ''}`}
    >
      <span className="ls-seed-no">{seed}</span>
      <TeamAvatar className="ls-seed-avatar" name={row.teamName} imageUrl={row.avatarUrl} accent={fantasyAccent(row.rosterId)} />
      <span className="ls-seed-name">{row.teamName}</span>
      <span className="ls-seed-rec">{record(row)}</span>
      {children}
    </motion.li>
  );
}

/** Seitenpanel "Playoff-Rennen · wenn es jetzt endet" (sketch-v7 .panel). */
export function PlayoffPanel({
  standings,
  playoffTeams,
  lent,
  sharedLayout,
}: {
  standings: ShowStandingRow[];
  playoffTeams: number;
  /** Zeilen stecken gerade in der großen Tabelle: Panel hält nur den Platz. */
  lent: boolean;
  sharedLayout: boolean;
}) {
  const rows = standings.slice().sort((left, right) => left.seed - right.seed);
  return (
    // Wächst/schrumpft in der Konferenz mit der Spalte (sketch-v16): Fläche morpht, Inhalt gleitet unverzerrt.
    <motion.section layout transition={IDENTITY_TRANSITION} className="ls-panel ls-playoff">
      <motion.h2 layout="position" transition={IDENTITY_TRANSITION}>
        Playoff-Rennen
      </motion.h2>
      <motion.p layout="position" transition={IDENTITY_TRANSITION} className="ls-panel-sub">
        wenn es jetzt endet
      </motion.p>
      <motion.ol layout="position" transition={IDENTITY_TRANSITION} className={`ls-seeds ${lent ? 'is-lent' : ''}`}>
        {rows.map((row, index) => (
          <Fragment key={row.rosterId}>
            {index === playoffTeams && <li className="ls-seed-cut" aria-label="Playoff-Linie" />}
            <SeedRow row={row} seed={row.seed} out={index >= playoffTeams} shared={sharedLayout && !lent} className="ls-seed">
              <span className={`ls-seed-mv ${row.seedDelta > 0 ? 'is-up' : row.seedDelta < 0 ? 'is-down' : ''}`}>
                {row.seedDelta !== 0 && `${row.seedDelta > 0 ? '▲' : '▼'}${Math.abs(row.seedDelta)}`}
              </span>
            </SeedRow>
          </Fragment>
        ))}
      </motion.ol>
    </motion.section>
  );
}

/** Der große Moment: Panel wächst zur Tabelle in der Mitte, Zeilen ziehen um, Auf-/Absteiger markiert. */
export function PlayoffTable({
  moment,
  standings,
  playoffTeams,
  sharedLayout,
}: {
  moment: PlayoffMoment | null;
  standings: ShowStandingRow[];
  playoffTeams: number;
  /** Übergänge-Feature: aus = Tabelle blendet nur ein, Zeilen fliegen nicht. */
  sharedLayout: boolean;
}) {
  const byId = new Map(standings.map((row) => [row.rosterId, row]));
  const order = moment ? (moment.stage === 'grow' ? moment.change.previousOrder : moment.change.nextOrder) : [];
  const moves = moment?.stage === 'reorder' ? moment.change.moves : {};
  return (
    <AnimatePresence>
      {moment && (
        <motion.div key="playoff-table" className="ls-table-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={IDENTITY_TRANSITION}>
          <section className="ls-table" aria-live="polite">
            <h2>Playoff-Rennen</h2>
            <p className="ls-panel-sub">{moment.change.crossesPlayoffLine ? 'Bewegung an der Playoff-Linie' : 'Die Tabelle stellt sich um'}</p>
            <ol className="ls-seeds">
              {order.map((rosterId, index) => {
                const row = byId.get(rosterId);
                if (!row) return null;
                const move = moves[rosterId] ?? 0;
                return (
                  <Fragment key={rosterId}>
                    {index === playoffTeams && <li className="ls-seed-cut" aria-label="Playoff-Linie" />}
                    <SeedRow
                      row={row}
                      seed={index + 1}
                      out={index >= playoffTeams}
                      shared={sharedLayout}
                      delay={move !== 0 ? index * ROW_STAGGER_SEC : 0}
                      className={`ls-seed ls-table-row ${move > 0 ? 'is-climber' : move < 0 ? 'is-faller' : ''}`}
                    >
                      <span className="ls-seed-pf">{formatProjection(row.pointsFor)}</span>
                      <span className="ls-seed-mv">
                        {move !== 0 && formatSeedMove(move)}
                      </span>
                    </SeedRow>
                  </Fragment>
                );
              })}
            </ol>
          </section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
