import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { matchupAccents, readableTextOn } from './format';
import { TeamAvatar } from './media';
import type { ShowMatchup } from './model';
import { TRANSITION_TIMING, type TransitionRun } from './useShowTransition';

const VIEW_LABEL = { spotlight: 'Spotlight', conference: 'Konferenz', ticker: 'Ticker' } as const;
/** Liga-Farben für Ansichtswechsel (kein Team betroffen). */
const LEAGUE_COLORS: [string, string] = ['#6366f1', '#e6ebf5'];
const SLAM: [number, number, number, number] = [0.7, 0, 0.84, 0];
const IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];

interface Side {
  key: string;
  label: string;
  color: string;
  avatar?: { name: string; imageUrl: string | null };
}

function sidesFor(run: TransitionRun, matchups: ShowMatchup[]): { left: Side; right: Side; versus: boolean } {
  const matchup = run.target.view === 'spotlight' ? matchups.find((candidate) => candidate.matchupId === run.target.matchupId) : undefined;
  if (matchup && matchup.sides[1]) {
    const [first, second] = matchup.sides;
    const [firstColor, secondColor] = matchupAccents(first.rosterId, second.rosterId);
    return {
      left: { key: `l-${first.rosterId}`, label: first.ownerName, color: firstColor, avatar: { name: first.teamName, imageUrl: first.avatarUrl ?? first.ownerPhotoUrl } },
      right: { key: `r-${second.rosterId}`, label: second.ownerName, color: secondColor, avatar: { name: second.teamName, imageUrl: second.avatarUrl ?? second.ownerPhotoUrl } },
      versus: true,
    };
  }
  return {
    left: { key: 'l-view', label: VIEW_LABEL[run.target.view], color: LEAGUE_COLORS[0] },
    right: { key: 'r-view', label: '', color: LEAGUE_COLORS[1] },
    versus: false,
  };
}

function DoorLabel({ side, mirrored }: { side: Side; mirrored: boolean }) {
  return (
    <span className={`ls-tr-label ${mirrored ? 'is-mirrored' : ''}`} style={{ color: readableTextOn(side.color) }}>
      {side.avatar && <TeamAvatar className="ls-tr-avatar" name={side.avatar.name} imageUrl={side.avatar.imageUrl} accent={side.color} />}
      {side.label}
    </span>
  );
}

/** B: zwei schräge Tore schlagen zu, Namen und "vs" stehen kurz, die Tore gehen wieder auf. */
function Stinger({ run, left, right, versus }: { run: TransitionRun } & ReturnType<typeof sidesFor>) {
  const total = TRANSITION_TIMING.stinger.totalMs / 1000;
  const close = TRANSITION_TIMING.stinger.coverMs / 1000;
  const open = 0.42;
  const times = [0, close / total, (total - open) / total, 1];
  const door = (from: string) => ({ transform: [`translateX(${from}) skewX(-14deg)`, 'translateX(0%) skewX(-14deg)', 'translateX(0%) skewX(-14deg)', `translateX(${from}) skewX(-14deg)`] });
  const transition = { duration: total, times, ease: [SLAM, 'linear', IN_OUT] as never };
  const labelFade = { opacity: [0, 0, 1, 1, 0], transition: { duration: total, times: [0, times[1], times[1] + 0.12, times[2] - 0.05, times[2]] } };
  return (
    <div className="ls-tr ls-tr-stinger" key={run.id}>
      <motion.div className="ls-tr-door is-left" style={{ background: left.color }} animate={door('-108%')} transition={transition}>
        <motion.span animate={labelFade} className="ls-tr-door-content"><DoorLabel side={left} mirrored={false} /></motion.span>
      </motion.div>
      <motion.div className="ls-tr-door is-right" style={{ background: right.color }} animate={door('108%')} transition={transition}>
        <motion.span animate={labelFade} className="ls-tr-door-content"><DoorLabel side={right} mirrored /></motion.span>
      </motion.div>
      <motion.span className="ls-tr-seam" animate={labelFade} />
      {versus && (
        <motion.span className="ls-tr-vs" animate={labelFade}>
          vs
        </motion.span>
      )}
    </div>
  );
}

/** A: zwei Teamfarben-Streifen mit Lichtkante wischen von links nach rechts über den Screen. */
function Wipe({ run, left, right }: { run: TransitionRun } & ReturnType<typeof sidesFor>) {
  return (
    <motion.div
      className="ls-tr ls-tr-wipe"
      key={run.id}
      initial={{ transform: 'translateX(-130%) skewX(-12deg)' }}
      animate={{ transform: 'translateX(130%) skewX(-12deg)' }}
      transition={{ duration: TRANSITION_TIMING.wipe.totalMs / 1000, ease: IN_OUT }}
      style={{ '--tr-a': left.color, '--tr-b': right.color } as CSSProperties}
    >
      <span className="ls-tr-wipe-a" />
      <span className="ls-tr-glint" />
      <span className="ls-tr-wipe-b" />
    </motion.div>
  );
}

/** C: ein Teamfarben-Band mit Lichtkante fegt durch, die neue Ansicht steht danach. */
function Sweep({ run, left, right }: { run: TransitionRun } & ReturnType<typeof sidesFor>) {
  return (
    <motion.div
      className="ls-tr ls-tr-sweep"
      key={run.id}
      initial={{ transform: 'translateX(-125%) skewX(-18deg)', opacity: 1 }}
      animate={{ transform: 'translateX(125%) skewX(-18deg)', opacity: 1 }}
      transition={{ duration: TRANSITION_TIMING.sweep.totalMs / 1000, ease: IN_OUT }}
      style={{ '--tr-a': left.color, '--tr-b': right.color } as CSSProperties}
    >
      <span className="ls-tr-wipe-a" />
      <span className="ls-tr-glint" />
      <span className="ls-tr-wipe-b" />
    </motion.div>
  );
}

/** Überlagerung für den laufenden Übergang; Farben = Teams des Ziel-Matchups bzw. Liga-Farben. */
export function ShowTransition({ run, matchups }: { run: TransitionRun | null; matchups: ShowMatchup[] }) {
  const sides = run ? sidesFor(run, matchups) : null;
  return (
    <div className="ls-tr-layer" aria-hidden="true">
      <AnimatePresence>
        {run && sides && run.style === 'stinger' && <Stinger key={run.id} run={run} {...sides} />}
        {run && sides && run.style === 'wipe' && <Wipe key={run.id} run={run} {...sides} />}
        {run && sides && run.style === 'sweep' && <Sweep key={run.id} run={run} {...sides} />}
      </AnimatePresence>
    </div>
  );
}
