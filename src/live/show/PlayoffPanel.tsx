import { Fragment, useMemo, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { fantasyAccent } from './format';
import { ShowIcon } from './icons';
import { IDENTITY_EASE, IDENTITY_TRANSITION, layoutIds } from './identity';
import { TeamAvatar } from './media';
import type { ShowStandingRow } from './model';
import { playoffByeCount, type PlayoffStake, type TeamScenarios } from '../playoffs/playoffStakes';
import { useDeltaTracker } from './pointsDelta';

function record(row: ShowStandingRow): string {
  return `${row.wins}-${row.losses}${row.ties > 0 ? `-${row.ties}` : ''}`;
}

/** Status je Team am letzten Spieltag (sketch-v27 Variante E): exakt aus den Wegen, keine Prozente. */
const STATUS: Record<PlayoffStake, { icon: 'lock' | 'target' | 'alert' | null; label: string }> = {
  clinched: { icon: 'lock', label: 'drin' },
  winAndIn: { icon: 'target', label: 'Sieg reicht' },
  needsHelp: { icon: 'alert', label: 'braucht Hilfe' },
  eliminated: { icon: null, label: 'raus' },
};

function PlayoffStatus({ stake }: { stake: PlayoffStake }) {
  const status = STATUS[stake];
  return (
    <span className="ls-seed-status-slot">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={stake}
          className={`ls-seed-status is-${stake}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.4, ease: IDENTITY_EASE }}
        >
          {status.icon && <ShowIcon name={status.icon} className="ls-seed-status-icon" />}
          {status.label}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Platzwechsel ▲/▼ für ein paar Sekunden neben der Platznummer (wie die Punkteänderung). */
function SeedDelta({ delta }: { delta: number | undefined }) {
  return (
    <AnimatePresence>
      {delta != null && delta !== 0 && (
        <motion.span
          key="delta"
          className="ls-pdelta-anchor"
          aria-hidden="true"
          initial={{ opacity: 0, y: delta > 0 ? 8 : -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4, ease: IDENTITY_EASE }}
        >
          <span className={`ls-pdelta ${delta > 0 ? 'is-up' : 'is-down'}`}>
            {delta > 0 ? '▲' : '▼'}
            {Math.abs(delta)}
          </span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function SeedRow({ row, out, shared, delta, children }: {
  row: ShowStandingRow;
  out: boolean;
  shared: boolean;
  delta: number | undefined;
  children?: ReactNode;
}) {
  const layoutId = shared ? layoutIds.seed(row.rosterId) : undefined;
  return (
    <motion.li
      key={`seed-${layoutId ?? 'plain'}`}
      layout={shared ? true : 'position'}
      layoutId={layoutId}
      transition={{ layout: { duration: 0.6, ease: IDENTITY_EASE } }}
      className={`ls-seed ${out ? 'is-out' : ''}`}
    >
      <span className="ls-seed-no">
        <SeedDelta delta={delta} />
        {row.seed}
      </span>
      <TeamAvatar className="ls-seed-avatar" name={row.teamName} imageUrl={row.avatarUrl} accent={fantasyAccent(row.rosterId)} />
      <span className="ls-seed-name">{row.teamName}</span>
      <span className="ls-seed-rec">{record(row)}</span>
      {children}
    </motion.li>
  );
}

function CutLine({ label, kind }: { label: string; kind: 'bye' | 'playoffs' }) {
  return (
    <motion.li layout="position" transition={IDENTITY_TRANSITION} className={`ls-seed-cut is-${kind}`} aria-label={`${label}-Linie`}>
      <span>{label}</span>
    </motion.li>
  );
}

/** Seitenpanel "Playoff-Rennen · wenn es jetzt endet" mit Freilos- und Playoff-Linie; am letzten Spieltag mit Status. */
export function PlayoffPanel({
  standings,
  playoffTeams,
  sharedLayout,
  scenarios,
}: {
  standings: ShowStandingRow[];
  playoffTeams: number;
  sharedLayout: boolean;
  /** Letzter Spieltag: Wege je Team (Status-Spalte); sonst null. */
  scenarios: ReadonlyMap<number, TeamScenarios> | null;
}) {
  const rows = standings.slice().sort((left, right) => left.seed - right.seed);
  const byes = playoffByeCount(playoffTeams);
  // Wert = −Platz: aufsteigen ergibt ein positives Delta.
  const seedDeltas = useDeltaTracker(useMemo(() => standings.map((row) => ({ key: String(row.rosterId), value: -row.seed })), [standings]));
  return (
    // Wächst/schrumpft in der Konferenz mit der Spalte (sketch-v16): Fläche morpht, Inhalt gleitet unverzerrt.
    <motion.section layout transition={IDENTITY_TRANSITION} className="ls-panel ls-playoff">
      <motion.h2 layout="position" transition={IDENTITY_TRANSITION}>
        Playoff-Rennen
      </motion.h2>
      <motion.p layout="position" transition={IDENTITY_TRANSITION} className="ls-panel-sub">
        wenn es jetzt endet
      </motion.p>
      <motion.ol layout="position" transition={IDENTITY_TRANSITION} className="ls-seeds">
        {rows.map((row, index) => {
          const stake = scenarios?.get(row.rosterId)?.playoffs.stake;
          return (
            <Fragment key={row.rosterId}>
              {byes > 0 && index === byes && <CutLine label="Freilos" kind="bye" />}
              {index === playoffTeams && <CutLine label="Playoffs" kind="playoffs" />}
              <SeedRow
                row={row}
                out={stake ? stake === 'eliminated' : index >= playoffTeams}
                shared={sharedLayout}
                delta={seedDeltas.get(String(row.rosterId))}
              >
                {stake && <PlayoffStatus stake={stake} />}
              </SeedRow>
            </Fragment>
          );
        })}
      </motion.ol>
    </motion.section>
  );
}
