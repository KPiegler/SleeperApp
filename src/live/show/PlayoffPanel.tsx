import { Fragment, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { fantasyAccent } from './format';
import { IDENTITY_EASE, IDENTITY_TRANSITION, layoutIds } from './identity';
import { TeamAvatar } from './media';
import type { ShowStandingRow } from './model';

function record(row: ShowStandingRow): string {
  return `${row.wins}-${row.losses}${row.ties > 0 ? `-${row.ties}` : ''}`;
}

function SeedRow({ row, seed, out, shared, className, children }: {
  row: ShowStandingRow;
  seed: number;
  out: boolean;
  shared: boolean;
  className: string;
  children?: ReactNode;
}) {
  const layoutId = shared ? layoutIds.seed(row.rosterId) : undefined;
  return (
    <motion.li
      key={`seed-${layoutId ?? 'plain'}`}
      layout={shared ? true : undefined}
      layoutId={layoutId}
      transition={{ layout: { duration: 0.6, ease: IDENTITY_EASE } }}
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
  sharedLayout,
}: {
  standings: ShowStandingRow[];
  playoffTeams: number;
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
      <motion.ol layout="position" transition={IDENTITY_TRANSITION} className="ls-seeds">
        {rows.map((row, index) => (
          <Fragment key={row.rosterId}>
            {index === playoffTeams && <li className="ls-seed-cut" aria-label="Playoff-Linie" />}
            <SeedRow row={row} seed={row.seed} out={index >= playoffTeams} shared={sharedLayout} className="ls-seed">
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
