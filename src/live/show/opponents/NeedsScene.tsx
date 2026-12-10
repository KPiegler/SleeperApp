import { motion } from 'motion/react';
import { formatPoints } from '../format';
import { EASE_OUT } from '../introMotion';
import type { ShowMatchup } from '../model';
import type { NeedCondition, PlayoffNeeds } from './playoffNeeds';
import { Avatar, Condition, type TeamLookup } from './StakesScene';

/** Live-Zusatz am eigenen Ergebnis: „führt 4,20 · noch 2 Spieler“. */
function resultMeta(rosterId: number, matchups: ShowMatchup[]): string | null {
  const matchup = matchups.find((entry) => entry.sides.some((side) => side?.rosterId === rosterId));
  const own = matchup?.sides.find((side) => side?.rosterId === rosterId);
  const other = matchup?.sides.find((side) => side && side.rosterId !== rosterId);
  if (!own || !other) return null;
  const margin = own.points - other.points;
  const left = own.playersLeft.pre + own.playersLeft.live;
  const score = margin >= 0 ? `führt ${formatPoints(margin)}` : `liegt ${formatPoints(-margin)} hinten`;
  return left > 0 ? `${score} · noch ${left} Spieler` : score;
}

function NeedPath({ conditions, owner, team, matchups }: { conditions: NeedCondition[]; owner: number; team: TeamLookup; matchups: ShowMatchup[] }) {
  return (
    <span className="ls-st-path">
      {conditions.map(({ condition, state }, index) => (
        <span key={index} className="ls-st-part">
          {index > 0 && <span className="ls-st-plus">+</span>}
          <Condition condition={condition} team={team} state={state} meta={condition.kind === 'result' ? resultMeta(owner, matchups) : null} />
        </span>
      ))}
    </span>
  );
}

const names = (ids: number[], team: TeamLookup) => ids.map((rosterId) => team(rosterId)?.teamName ?? '').join(' · ');

/**
 * „Was jetzt noch passieren muss“ (sketch-v23 P6, Owner 2026-12-10): Vollbild auf Taste W und automatisch in der
 * langen Pause vor Monday Night. Nur Teams mit offener Frage, je Weg nur die Bedingungen, die noch offen sind,
 * jede mit Live-Zustand; Entschiedenes in einer Zeile unten. Klick oder W schließt.
 */
export function NeedsScene({ needs, week, team, matchups, onClose }: { needs: PlayoffNeeds; week: number; team: TeamLookup; matchups: ShowMatchup[]; onClose(): void }) {
  const openMatchups = matchups.filter((matchup) => matchup.sides[1] && !matchup.finished).length;
  return (
    <motion.div className="ls-st ls-needs" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
      <span className="ls-st-bug">
        Week {week} · {openMatchups === 1 ? '1 Matchup offen' : `${openMatchups} Matchups offen`}
      </span>
      <h1 className="ls-st-title">Was jetzt noch passieren muss</h1>
      <div className="ls-needs-rows">
        {needs.teams.length === 0 && <p className="ls-needs-empty">Alles entschieden.</p>}
        {needs.teams.map((entry, index) => (
          <motion.section
            key={entry.rosterId}
            className="ls-needs-row"
            initial={{ opacity: 0, transform: 'translateY(1em)' }}
            animate={{ opacity: 1, transform: 'translateY(0em)' }}
            transition={{ delay: 0.2 + index * 0.12, duration: 0.5, ease: EASE_OUT }}
          >
            <Avatar rosterId={entry.rosterId} team={team} className="ls-needs-avatar" />
            <span className="ls-needs-name">
              {team(entry.rosterId)?.teamName}
              <small>{entry.goal}</small>
            </span>
            <span className="ls-st-paths">
              {entry.paths.map((conditions, pathIndex) => (
                <span key={pathIndex} className="ls-st-path-row">
                  {pathIndex > 0 && <span className="ls-st-or">oder</span>}
                  <NeedPath conditions={conditions} owner={entry.rosterId} team={team} matchups={matchups} />
                </span>
              ))}
              {entry.more > 0 && <span className="ls-st-more">+{entry.more} {entry.more === 1 ? 'weiterer Weg' : 'weitere Wege'} mit Punkte-Rechnung</span>}
            </span>
          </motion.section>
        ))}
      </div>
      <p className="ls-needs-rest">
        {needs.sure.length > 0 && (
          <span>
            <b>Sicher drin:</b> {names(needs.sure, team)}
          </span>
        )}
        {needs.out.length > 0 && (
          <span>
            <b>Raus:</b> {names(needs.out, team)}
          </span>
        )}
      </p>
    </motion.div>
  );
}
