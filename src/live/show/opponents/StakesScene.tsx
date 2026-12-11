import { AnimatePresence, motion } from 'motion/react';
import { fantasyAccent, formatPoints } from '../format';
import { EASE_OUT } from '../introMotion';
import { ShowIcon } from '../icons';
import { TeamAvatar } from '../media';
import type { ShowStandingRow } from '../model';
import type { LiveConditionState } from '../../playoffs/playoffLive';
import type { Scenario, ScenarioCondition } from '../../playoffs/playoffStakes';
import type { StakesIntro, StakesRace } from './stakesIntro';

export type TeamLookup = (rosterId: number) => Pick<ShowStandingRow, 'rosterId' | 'teamName' | 'avatarUrl'> | undefined;

/** Zeilenmaße der Tabelle in em (sketch-v23: 64 px Zeile, 8 Abstand, 26 je Linie bei 1080). */
const ROW_EM = 3.05;
const GAP_EM = 0.38;
const LINE_EM = 1.24;

function rowTop(index: number, byes: number, spots: number): number {
  return index * (ROW_EM + GAP_EM) + (byes > 0 && index >= byes ? LINE_EM : 0) + (index >= spots ? LINE_EM : 0);
}

export function Avatar({ rosterId, team, className }: { rosterId: number; team: TeamLookup; className: string }) {
  const row = team(rosterId);
  return <TeamAvatar className={className} name={row?.teamName ?? ''} imageUrl={row?.avatarUrl ?? null} accent={fantasyAccent(rosterId)} />;
}

const STATE_ICON: Record<LiveConditionState, 'target' | 'alert' | 'check' | 'cross'> = { onCourse: 'target', shaky: 'alert', met: 'check', failed: 'cross' };

function StateIcon({ state }: { state: LiveConditionState | undefined }) {
  return state ? <ShowIcon name={STATE_ICON[state]} className={`ls-st-state is-${state}`} /> : null;
}

/**
 * Eine Bedingung als Baustein: eigenes Ergebnis weiß, fremde Niederlage grau, Punkte-Bedingung umrandet.
 * Mit `state` (Szene „Was jetzt noch passieren muss“) davor das Live-Icon: ◉ auf Kurs, ! wackelt.
 */
export function Condition({ condition, team, state, meta }: { condition: ScenarioCondition; team: TeamLookup; state?: LiveConditionState; meta?: string | null }) {
  if (condition.kind === 'result') {
    const extra =
      condition.winByMoreThan != null
        ? `mit ${formatPoints(condition.winByMoreThan + 0.01)}+`
        : condition.loseByLessThan != null
          ? `um weniger als ${formatPoints(condition.loseByLessThan)}`
          : null;
    return (
      <span className={`ls-st-chip is-own ${state ? `is-${state}` : ''}`}>
        <StateIcon state={state} />
        {condition.won ? 'Sieg' : 'Niederlage'}
        {extra && <em>{extra}</em>}
        {meta && <small>{meta}</small>}
      </span>
    );
  }
  const name = team(condition.rosterId)?.teamName ?? '';
  if (condition.kind === 'loss') {
    return (
      <span className={`ls-st-chip is-loss ${state ? `is-${state}` : ''}`}>
        <StateIcon state={state} />
        <Avatar rosterId={condition.rosterId} team={team} className="ls-st-chip-avatar" />
        <span>
          <b>{name}</b> verliert
        </span>
      </span>
    );
  }
  const ahead = condition.lead > 0;
  return (
    <span className={`ls-st-chip is-points ${state ? `is-${state}` : ''}`}>
      <StateIcon state={state} />
      <Avatar rosterId={condition.rosterId} team={team} className="ls-st-chip-avatar" />
      <span className="ls-st-chip-label">{ahead ? `Punkte vor ${name} bleiben` : `${name} übertreffen um`}</span>
      <span className="ls-st-chip-num">{ahead ? `+${formatPoints(condition.lead)}` : `${formatPoints(-condition.lead + 0.01)}+`}</span>
    </span>
  );
}

function Path({ scenario, team }: { scenario: Scenario; team: TeamLookup }) {
  return (
    <span className="ls-st-path">
      {scenario.conditions.map((condition, index) => (
        <span key={index} className="ls-st-part">
          {index > 0 && <span className="ls-st-plus">+</span>}
          <Condition condition={condition} team={team} />
        </span>
      ))}
    </span>
  );
}

function RaceCards({ race, team }: { race: StakesRace; team: TeamLookup }) {
  return (
    <div className="ls-st-cards">
      {race.teams.map((entry, index) => (
        <motion.section
          key={entry.rosterId}
          className="ls-st-card"
          initial={{ opacity: 0, transform: 'translateX(-4em) scale(0.96)' }}
          animate={{ opacity: 1, transform: 'translateX(0em) scale(1)' }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          transition={{ delay: 0.18 + index * 0.14, duration: 0.6, ease: EASE_OUT }}
        >
          <header className="ls-st-card-head">
            <Avatar rosterId={entry.rosterId} team={team} className="ls-st-card-avatar" />
            <span className="ls-st-card-name">{team(entry.rosterId)?.teamName}</span>
            <span className="ls-st-card-goal">{race.goal}, wenn …</span>
          </header>
          <div className="ls-st-paths">
            {entry.paths.map((scenario, pathIndex) => (
              <motion.div
                key={pathIndex}
                className="ls-st-path-row"
                initial={{ opacity: 0, transform: 'translateY(0.5em)' }}
                animate={{ opacity: 1, transform: 'translateY(0em)' }}
                transition={{ delay: 0.3 + index * 0.14 + pathIndex * 0.09, duration: 0.42, ease: EASE_OUT }}
              >
                {pathIndex > 0 && <span className="ls-st-or">oder</span>}
                <Path scenario={scenario} team={team} />
              </motion.div>
            ))}
            {entry.more > 0 && <span className="ls-st-more">+{entry.more} {entry.more === 1 ? 'weiterer Weg' : 'weitere Wege'} mit Punkte-Rechnung</span>}
          </div>
        </motion.section>
      ))}
    </div>
  );
}

/**
 * Intro-Szene „Was auf dem Spiel steht“ (sketch-v23, Owner 2026-12-10): Schritt 0 = Tabelle mit Freilos- und
 * Playoff-Linie und einem Status je Team; danach je Rennen ein Zoom: Tabelle rückt nach links, die Teams des
 * Rennens bleiben hell, ihre Wege kommen als Bausteine (eigenes Ergebnis, fremde Niederlage, Punkte).
 */
export function StakesScene({ intro, step, week, team, reduce }: { intro: StakesIntro; step: number; week: number; team: TeamLookup; reduce: boolean }) {
  const race = step > 0 ? intro.races[step - 1] : undefined;
  const focus = new Set(race?.teams.map((entry) => entry.rosterId));
  const title = race?.title ?? 'Was auf dem Spiel steht';
  const lines = [
    ...(intro.byeSpots > 0 ? [{ after: intro.byeSpots, label: 'Freilos', kind: 'bye' }] : []),
    { after: intro.playoffSpots, label: 'Playoffs', kind: 'playoffs' },
  ];
  return (
    <motion.div className={`ls-st ${race ? 'is-zoom' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
      <span className="ls-st-bug">Week {week} · Letzter Spieltag</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.h1
          key={title}
          className="ls-st-title"
          initial={{ opacity: 0, transform: 'translateY(0.3em)' }}
          animate={{ opacity: 1, transform: 'translateY(0em)' }}
          exit={{ opacity: 0, transform: 'translateY(-0.2em)' }}
          transition={{ duration: 0.35, ease: EASE_OUT }}
        >
          {title}
        </motion.h1>
      </AnimatePresence>

      <div className="ls-st-ladder">
        {intro.table.map((row, index) => (
          <motion.div
            key={row.rosterId}
            className={`ls-st-row ${race ? (focus.has(row.rosterId) ? 'is-focus' : 'is-dim') : ''}`}
            style={{ top: `${rowTop(index, intro.byeSpots, intro.playoffSpots)}em` }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(-3em)' }}
            animate={{ opacity: 1, transform: 'translateX(0em)' }}
            transition={{ delay: 0.2 + index * 0.055, duration: 0.5, ease: EASE_OUT }}
          >
            <span className="ls-st-seed">{row.seed}</span>
            <Avatar rosterId={row.rosterId} team={team} className="ls-st-avatar" />
            <span className="ls-st-name">{team(row.rosterId)?.teamName}</span>
            <span className="ls-st-rec">{row.record}</span>
            {/* Status stempelt erst, wenn die Linien liegen: erst „wo“, dann „was das heißt“. */}
            <motion.span
              className={`ls-st-badge is-${row.tone}`}
              initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(1.25)' }}
              animate={{ opacity: 1, transform: 'scale(1)' }}
              transition={{ delay: 1.5 + index * 0.09, duration: 0.42, ease: [0.3, 1.6, 0.5, 1] }}
            >
              {row.label}
            </motion.span>
          </motion.div>
        ))}
        {lines.map((line, index) => (
          <motion.div
            key={line.kind}
            className={`ls-st-cut is-${line.kind}`}
            style={{ top: `${rowTop(line.after - 1, intro.byeSpots, intro.playoffSpots) + ROW_EM + (LINE_EM + GAP_EM) / 2 - 0.1}em` }}
            initial={reduce ? { opacity: 0 } : { transform: 'scaleX(0)' }}
            animate={reduce ? { opacity: 1 } : { transform: 'scaleX(1)' }}
            transition={{ delay: 0.9 + index * 0.18, duration: 0.6, ease: EASE_OUT }}
          >
            <span>{line.label} ↑</span>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {!race && intro.decider && (
          <motion.aside
            key="decider"
            className="ls-st-decider"
            initial={{ opacity: 0, transform: 'translateY(1em)' }}
            animate={{ opacity: 1, transform: 'translateY(0em)' }}
            exit={{ opacity: 0 }}
            transition={{ delay: 2.6, duration: 0.5, ease: EASE_OUT }}
          >
            <small>Endspiel diese Woche</small>
            {intro.decider.map((rosterId) => (
              <strong key={rosterId}>
                <Avatar rosterId={rosterId} team={team} className="ls-st-decider-avatar" />
                {team(rosterId)?.teamName}
              </strong>
            ))}
            <span>Wer gewinnt, ist drin.</span>
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">{race && <RaceCards key={race.title} race={race} team={team} />}</AnimatePresence>
    </motion.div>
  );
}
