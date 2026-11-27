import { Fragment, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import { fantasyAccent, formatProjection } from './format';
import { TeamAvatar } from './media';
import type { ShowStandingRow } from './model';

function SeedDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="ls-seed-delta is-flat">–</span>;
  const rising = delta > 0;
  return (
    <span className={`ls-seed-delta ${rising ? 'is-up' : 'is-down'}`}>
      <svg viewBox="0 0 10 10" aria-hidden="true">
        <path d={rising ? 'M5 1.5 9 8H1z' : 'M5 8.5 1 2h8z'} fill="currentColor" />
      </svg>
      {Math.abs(delta)}
    </span>
  );
}

/**
 * Live-Tabelle "wenn es jetzt endet". Zeilen tauschen per Layout-Animation die Plätze,
 * die Playoff-Linie sitzt fest nach Platz `playoffTeams`.
 */
export function PlayoffRace({
  standings,
  playoffTeams,
  variant,
  showLiveStatus = true,
}: {
  standings: ShowStandingRow[];
  playoffTeams: number;
  variant: 'panel' | 'spotlight';
  /** "führt"/"hinten" nur während der Spiele; im Recap ist der Tag vorbei. */
  showLiveStatus?: boolean;
}) {
  const rows = standings.slice().sort((left, right) => left.seed - right.seed);
  return (
    <section className={`ls-race is-${variant}`}>
      <header className="ls-race-head">
        <span className="ls-kicker">Wenn es jetzt endet</span>
        <h2 className="ls-race-title">Playoff-Rennen</h2>
      </header>
      <ol className="ls-race-rows">
        {rows.map((row) => (
          <Fragment key={row.rosterId}>
            <motion.li
              layout="position"
              transition={{ type: 'spring', duration: 0.7, bounce: 0.15 }}
              className={`ls-race-row ${row.inPlayoffs ? 'is-in' : ''}`}
              style={{ '--team-accent': fantasyAccent(row.rosterId) } as CSSProperties}
            >
              <span className="ls-race-seed">{row.seed}</span>
              <TeamAvatar className="ls-race-avatar" name={row.teamName} imageUrl={row.avatarUrl} accent={fantasyAccent(row.rosterId)} />
              <span className="ls-race-name">{row.teamName}</span>
              {showLiveStatus && row.winningNow != null ? (
                <span className={`ls-race-now ${row.winningNow ? 'is-winning' : 'is-trailing'}`}>{row.winningNow ? 'führt' : 'hinten'}</span>
              ) : (
                <span />
              )}
              <span className="ls-race-record">
                {row.wins}-{row.losses}
                {row.ties > 0 ? `-${row.ties}` : ''}
              </span>
              <span className="ls-race-pf">{formatProjection(row.pointsFor)}</span>
              <SeedDelta delta={row.seedDelta} />
            </motion.li>
            {row.seed === playoffTeams && (
              <motion.li layout="position" className="ls-race-line" aria-label="Playoff-Linie">
                <span>Playoff-Linie</span>
              </motion.li>
            )}
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
