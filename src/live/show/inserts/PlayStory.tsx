import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { motion, useReducedMotionConfig } from 'motion/react';
import { espnTeamLogoUrl } from '../../../lib/espnMedia';
import { formatPoints } from '../format';
import { Headshot, TeamAvatar } from '../media';
import type { InsertContent } from './insertContent';
import type { PlayStory as Story, ReturnVariant, RunVariant, StoryPlayer } from './storyContent';
import {
  bezier,
  Choreography,
  confetti,
  createStage,
  EASE,
  flash,
  flightEase,
  flyOrb,
  football,
  pulse,
  ring,
  shake,
  sparks,
  spawn,
  type Point,
  type Stage,
} from './storyMotion';

/**
 * Zweiter Beat im Takeover (Owner 2026-11-28, sketch-v18): nach dem klassischen TD-Aufbau rückt das große Wort
 * hoch und in der Bahn darunter läuft der Spielzug. Chip-Dock (links unten) und Info-Leiste bleiben frei.
 */
export const STORY_BEAT_SEC = 3.2;

const RUN_TAG: Record<RunVariant, string> = { run: 'TD-Lauf', long: 'House Call', goalLine: 'Goal Line', qbRun: 'QB-Lauf · selbst rein' };
const RETURN_TAG: Record<ReturnVariant, string> = { interception: 'Pick Six', fumble: 'Fumble-Return', kick: 'Kick-Return', punt: 'Punt-Return', blocked: 'Blocked Kick' };

/** Feld: 0 = eigene Endzone links, 100 = Endzone rechts, in die gepunktet wird. */
const yardPct = (yard: number) => 9 + (yard / 100) * 82;

function shortName(name: string): string {
  const [first, ...rest] = name.split(' ');
  return rest.length ? `${first.charAt(0)}. ${rest.join(' ')}` : name;
}

function signed(points: number | null): string {
  if (points == null) return '';
  return `${points < 0 ? '−' : '+'}${formatPoints(Math.abs(points))}`;
}

function Tag({ label, value }: { label: string; value?: string }) {
  return (
    <span className="ls-story-tag">
      {label}
      {value != null && (
        <>
          {' · '}
          <b className="ls-story-yd">{value}</b>
        </>
      )}
    </span>
  );
}

function PlayerPhoto({ player, className }: { player: StoryPlayer['person']; className: string }) {
  return (
    <Headshot className={className} url={player.headshotUrl} fallbackUrl={player.headshotFallbackUrl} logo={player.position === 'DEF'} nflTeam={player.nflTeam} name={player.name} />
  );
}

function FantasyPill({ player }: { player: StoryPlayer }) {
  if (!player.fantasy) return null;
  return (
    <span className="ls-story-fan" style={{ '--fan-accent': player.fantasy.accent } as CSSProperties}>
      <TeamAvatar className="ls-story-fan-avatar" name={player.fantasy.teamName} imageUrl={player.fantasy.imageUrl} accent={player.fantasy.accent} />
      {player.fantasy.teamName}
      {player.points != null && <em>{signed(player.points)}</em>}
    </span>
  );
}

function Field({ content }: { content: InsertContent }) {
  const lines = [];
  for (let yard = 10; yard < 100; yard += 10) {
    lines.push(
      <span key={yard} className="ls-story-yl" style={{ left: `${yardPct(yard)}%` }}>
        <span>{yard <= 50 ? yard : 100 - yard}</span>
      </span>,
    );
  }
  return (
    <div className="ls-story-field">
      <div className="ls-story-pitch">
        <span className="ls-story-ez is-left" />
        <span className="ls-story-ez is-score">{content.nflLogoUrl && <img src={content.nflLogoUrl} alt="" draggable={false} />}</span>
        {lines}
      </div>
    </div>
  );
}

function Lane({ story, content, reduce }: { story: Story; content: InsertContent; reduce: boolean }) {
  // Weniger Bewegung: Endstand sofort (volle Yards), sonst zählt die Choreografie hoch.
  const fieldYards = (yards: number) => (reduce ? `${yards} YD` : '0 YD');
  switch (story.kind) {
    case 'pass': {
      const { passer, relation } = story;
      const ring = relation === 'unowned' ? 'rgb(244 246 251 / .35)' : (passer.fantasy?.accent ?? '#f4f6fb');
      const heroOwner = content.fantasy?.ownerName ?? '';
      return (
        <>
          <Tag label="TD-Pass" value={story.yards != null ? `${story.yards} YD` : undefined} />
          <div className={`ls-story-qb is-${relation}`} style={{ '--qb-ring': ring } as CSSProperties}>
            <PlayerPhoto player={passer.person} className="ls-story-qb-photo" />
            <span className="ls-story-text">
              <span className="ls-story-role">
                wirft
                {relation === 'opponent' && <span className="ls-story-badge">Gegner</span>}
              </span>
              <span className="ls-story-name">{shortName(passer.person.name)}</span>
              {(relation === 'opponent' || relation === 'otherTeam') && <FantasyPill player={passer} />}
              {relation === 'sameTeam' && passer.points != null && <span className="ls-story-stack">Stack · {signed(passer.points)}</span>}
            </span>
          </div>
          {relation === 'opponent' && story.heroPoints != null && passer.points != null && (
            <span className="ls-story-net">
              netto <b>{signed(story.heroPoints - passer.points)}</b> für {heroOwner}
            </span>
          )}
        </>
      );
    }
    case 'run':
      return (
        <>
          <Tag label={RUN_TAG[story.variant]} value={fieldYards(story.yards)} />
          <Field content={content} />
        </>
      );
    case 'return':
      return (
        <>
          <Tag label={RETURN_TAG[story.variant]} value={fieldYards(story.yards)} />
          <Field content={content} />
        </>
      );
    case 'double':
      return (
        <>
          <Tag label={`Auch für ${content.fantasy?.teamName ?? 'dasselbe Team'}`} value="zweiter TD" />
          <div className="ls-story-second">
            <PlayerPhoto player={story.second.person} className="ls-story-second-photo" />
            <span className="ls-story-text">
              <span className="ls-story-role">{[story.second.person.position, story.second.person.nflTeam].filter(Boolean).join(' · ')}</span>
              <span className="ls-story-name">{shortName(story.second.person.name)}</span>
              {story.second.points != null && <em className="ls-story-second-points">{signed(story.second.points)}</em>}
            </span>
          </div>
        </>
      );
    case 'interception':
      return (
        <>
          <Tag label={`Abgefangen${story.defense ? ` · ${story.defense.abbr}` : ''}`} />
          {story.target && (
            <div className="ls-story-target">
              <PlayerPhoto player={story.target} className="ls-story-target-photo" />
              <span className="ls-story-text">
                <span className="ls-story-role">Ziel</span>
                <span className="ls-story-name">{shortName(story.target.name)}</span>
              </span>
            </div>
          )}
        </>
      );
    case 'fumble':
      return <Tag label={`Ball verloren${story.defense ? ` · ${story.defense.abbr}` : ''}`} />;
    case 'bench': {
      const max = Math.max(story.bench.points ?? 0, story.starter.points ?? 0, 1);
      const card = (player: StoryPlayer, label: string, cls: string) => (
        <div className={`ls-story-bcard ${cls}`}>
          <span className="ls-story-role">{label}</span>
          <span className="ls-story-brow">
            <PlayerPhoto player={player.person} className="ls-story-bphoto" />
            <span className="ls-story-name">{shortName(player.person.name)}</span>
          </span>
          <span className="ls-story-bpoints">{formatPoints(player.points ?? 0)}</span>
          <span className="ls-story-bbar">
            <span style={{ '--w': `${(((player.points ?? 0) / max) * 100).toFixed(1)}%` } as CSSProperties} />
          </span>
        </div>
      );
      return (
        <>
          {card(story.starter, 'Hat gespielt', 'is-starter')}
          {card(story.bench, 'Saß auf der Bank', 'is-bench')}
          <div className="ls-story-bdiff">
            <b>{formatPoints(story.difference)}</b> Punkte auf der Bank liegen gelassen
          </div>
        </>
      );
    }
  }
}

interface Layers {
  stage: Stage;
  back: HTMLElement;
  front: HTMLElement;
  lane: HTMLElement;
  hero: HTMLElement | null;
}

/** Wurf vom QB-Foto zur Brust des Fängers: Ausholen, Swoosh um den Ring, Spiralball mit Geistern, Fang mit Impact. */
function throwPass(c: Choreography, { stage, back, front, lane, hero }: Layers, story: Extract<Story, { kind: 'pass' }>, content: InsertContent): void {
  const photo = lane.querySelector<HTMLElement>('.ls-story-qb-photo');
  if (!photo || !hero) return;
  const u = stage.u;
  const qb = stage.rect(photo);
  const center = { x: qb.left + qb.width / 2, y: qb.top + qb.height / 2 };
  const radius = qb.width / 2 + 16 * u;
  const release = (-38 * Math.PI) / 180; // oben rechts am Ring, nie über dem Gesicht
  const start = { x: center.x + Math.cos(release) * radius, y: center.y + Math.sin(release) * radius };
  const end = stage.point(hero, 0.4, 0.8);
  const control = { x: start.x + (end.x - start.x) * 0.42, y: Math.min(start.y, end.y) - stage.root.offsetHeight * 0.2 };
  const path = `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`;
  const FLIGHT = 950;
  const WINDUP = 320;
  const LEAD = 200;

  photo.animate(
    [{ transform: 'none' }, { transform: 'rotate(-12deg) translate(-7%, 3%) scale(.97)', offset: 0.55 }, { transform: 'rotate(7deg) translate(5%, -2%) scale(1.04)', offset: 0.8 }, { transform: 'none' }],
    { duration: 560, easing: 'ease-out' },
  );

  c.later(WINDUP, () => {
    // Spur hinter dem Fänger (Ebene unter dem Hero), wächst mit dem Ball, blendet vor ihm aus.
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', 'ls-fx-svg');
    svg.setAttribute('viewBox', `0 0 ${stage.root.offsetWidth} ${stage.root.offsetHeight}`);
    svg.innerHTML = `<defs><linearGradient id="ls-trail-fade" gradientUnits="userSpaceOnUse" x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"><stop offset="0" stop-color="#fff"/><stop offset=".62" stop-color="#fff"/><stop offset=".9" stop-color="#000"/></linearGradient>
      <mask id="ls-trail-mask"><path class="ls-fx-mask" d="${path}" fill="none" stroke="url(#ls-trail-fade)" stroke-width="${30 * u}" stroke-linecap="round"/></mask></defs>
      <path class="ls-fx-trail" d="${path}" stroke-width="${5 * u}" stroke-dasharray="${2 * u} ${18 * u}" mask="url(#ls-trail-mask)"/>`;
    back.appendChild(svg);
    const mask = svg.querySelector<SVGPathElement>('.ls-fx-mask');
    if (mask) {
      const length = mask.getTotalLength();
      mask.style.strokeDasharray = `${length}`;
      mask.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], { duration: FLIGHT, delay: LEAD, fill: 'both', easing: 'cubic-bezier(0.3, 0, 0.4, 1)' });
    }

    // Swoosh außen um den Ring: links → über den Kopf → Abwurfpunkt.
    const from = (200 * Math.PI) / 180;
    const swoosh = document.createElementNS(svgNs, 'svg');
    swoosh.setAttribute('class', 'ls-fx-svg');
    swoosh.setAttribute('viewBox', `0 0 ${stage.root.offsetWidth} ${stage.root.offsetHeight}`);
    swoosh.innerHTML = `<path d="M ${center.x + Math.cos(from) * radius} ${center.y + Math.sin(from) * radius} A ${radius} ${radius} 0 0 1 ${start.x} ${start.y}" fill="none" stroke="#f4f6fb" stroke-width="${9 * u}" stroke-linecap="round"/>`;
    front.appendChild(swoosh);
    const arc = swoosh.querySelector('path');
    if (arc) {
      const length = arc.getTotalLength();
      arc.style.strokeDasharray = `${length * 0.45} ${length}`;
      arc.animate([{ strokeDashoffset: length * 0.45, opacity: 1 }, { strokeDashoffset: -length * 0.55, opacity: 0.2 }], { duration: 300, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' });
    }
    ring(front, start, 90 * u, { delay: 180, duration: 420 });

    const along = bezier(start, control, end);
    const balls = [0, 1, 2, 3].map((index) => ({ index, ...football(front, index > 0) }));
    balls.forEach(({ node, index }) => (node.style.opacity = index ? String(0.34 - index * 0.08) : '1'));
    const launch = performance.now() + LEAD;
    c.tween(
      FLIGHT + LEAD,
      (_eased, _raw, now) => {
        const progress = Math.min(1, Math.max(0, (now - launch) / FLIGHT));
        for (const { node, spin, index } of balls) {
          const t = flightEase(Math.max(0, progress - index * 0.045));
          const point = along(t);
          node.style.visibility = now < launch ? 'hidden' : 'visible';
          node.style.transform = `translate(${point.x}px, ${point.y}px) rotate(${point.angle}deg) scale(${0.75 + 0.55 * Math.sin(Math.PI * t)})`;
          spin.style.transform = `scaleY(${0.6 + 0.4 * Math.abs(Math.cos((now - launch) / 45))})`;
        }
      },
      {
        ease: (t) => t,
        onDone: () => {
          balls.forEach(({ node }) => node.remove());
          ring(front, end, 220 * u);
          ring(front, end, 340 * u, { delay: 110 });
          flash(front, end, 260 * u);
          sparks(front, end, u, content.secondary);
          hero.animate([{ transform: 'none' }, { transform: 'translate(-1.2%, 1%) scale(1.035) rotate(-1deg)', offset: 0.3 }, { transform: 'none' }], { duration: 520, easing: EASE, composite: 'add' });
          const counter = stage.root.querySelector('.ls-to-counter');
          if (counter) pulse(counter);
          if (story.relation === 'opponent') duel(c, stage, front, lane, end, story, content);
        },
      },
    );
  });
}

/** Gegner-QB: Punkte fliegen auseinander (Fänger-Punkte zum Fantasy-Chip, Werfer-Punkte zurück zum Gegner), dann das Netto. */
function duel(c: Choreography, stage: Stage, front: HTMLElement, lane: HTMLElement, from: Point, story: Extract<Story, { kind: 'pass' }>, content: InsertContent): void {
  const pill = stage.root.querySelector('.ls-to-fantasy');
  const fan = lane.querySelector('.ls-story-fan');
  if (pill && story.heroPoints != null) flyOrb(front, signed(story.heroPoints), from, stage.point(pill), { delay: 120, onArrive: () => pulse(pill, content.fantasy?.accent) });
  if (fan && story.passer.points != null)
    flyOrb(front, signed(story.passer.points), from, stage.point(fan), { delay: 260, lift: 0.1, className: 'is-team', color: story.passer.fantasy?.accent, onArrive: () => pulse(fan, story.passer.fantasy?.accent) });
  c.later(1250, () => lane.querySelector('.ls-story-net')?.classList.add('is-shown'));
}

/** Feld-Bühne: Pitch, Läufer-Token und Yards-Anzeige; Zoom nur horizontal (der Streifen ist flach). */
function fieldKit(c: Choreography, layers: Layers, content: InsertContent) {
  const pitch = layers.lane.querySelector<HTMLElement>('.ls-story-pitch');
  const field = layers.lane.querySelector<HTMLElement>('.ls-story-field');
  const yards = layers.lane.querySelector<HTMLElement>('.ls-story-yd');
  if (!pitch || !field) return null;
  let zoom = 1;
  const counterScale = (node: HTMLElement) => (node.style.transform = `scaleX(${1 / zoom})`);
  const setZoom = (value: number, originPct: number) => {
    zoom = value;
    pitch.style.transformOrigin = `${originPct}% 50%`;
    pitch.style.transform = `scaleX(${value})`;
    pitch.querySelectorAll<HTMLElement>('.ls-story-tok, .ls-story-fball, .ls-story-yl span, .ls-story-ez img').forEach(counterScale);
  };
  const token = (cls: string, imageUrl: string | null, yard: number, top = 50) => {
    const node = spawn(pitch, `ls-story-tok ${cls}`, { left: `${yardPct(yard)}%`, top: `${top}%`, ...(imageUrl ? { backgroundImage: `url('${imageUrl}')` } : {}) });
    counterScale(node);
    return node;
  };
  const heroToken = () => token(content.person?.position === 'DEF' ? 'is-logo' : '', content.person?.headshotUrl ?? content.nflLogoUrl, 0);
  const setYards = (value: number) => {
    if (yards) yards.textContent = `${Math.max(0, Math.round(value))} YD`;
  };
  const scored = () => {
    const ez = pitch.querySelector('.ls-story-ez.is-score');
    if (!ez) return;
    ez.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(2.4)', offset: 0.2 }, { filter: 'brightness(1)' }], { duration: 700 });
    confetti(layers.front, layers.stage.point(ez), layers.stage.u, [content.primary, content.secondary, '#f4f6fb']);
    const counter = layers.stage.root.querySelector('.ls-to-counter');
    if (counter) pulse(counter);
  };
  const speedLine = (yard: number) => {
    const node = spawn(pitch, 'ls-story-speed', { left: `${yardPct(yard - 4 - ((yard * 7) % 8))}%`, top: `${20 + ((yard * 13) % 60)}%`, width: `${3 + ((yard * 5) % 5)}%` });
    node.animate([{ opacity: 0.8, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-60%)' }], { duration: 380, fill: 'forwards' }).onfinish = () => node.remove();
  };
  return { pitch, field, token, heroToken, setZoom, setYards, scored, speedLine, zoomOf: () => zoom, counterScale, c };
}

function runStory(c: Choreography, layers: Layers, story: Extract<Story, { kind: 'run' }>, content: InsertContent): void {
  const kit = fieldKit(c, layers, content);
  if (!kit) return;
  const startYard = 100 - story.fromYardsToEndzone;
  const runner = kit.heroToken();
  runner.style.left = `${yardPct(startYard)}%`;

  if (story.variant === 'long') {
    const ghosts = [1, 2, 3, 4].map(() => kit.token('is-ghost', content.person?.headshotUrl ?? null, startYard));
    const history: number[] = [];
    let lastSpeed = startYard;
    c.tween(
      1900,
      (eased, raw) => {
        const yard = startYard + (101 - startYard) * eased;
        history.unshift(yard);
        runner.style.left = `${yardPct(yard)}%`;
        ghosts.forEach((ghost, index) => (ghost.style.left = `${yardPct(history[Math.min(history.length - 1, (index + 1) * 3)])}%`));
        kit.setZoom(2.4 - 1.4 * Math.min(1, raw * 1.6), yardPct(yard));
        kit.setYards(story.yards * eased);
        if (yard - lastSpeed > 3 && raw < 0.9) {
          kit.speedLine(yard);
          lastSpeed = yard;
        }
      },
      {
        ease: (t) => 1 - Math.pow(1 - t, 2.2),
        onDone: () => {
          ghosts.forEach((ghost) => ghost.remove());
          kit.setYards(story.yards);
          kit.scored();
        },
      },
    );
    return;
  }

  if (story.variant === 'goalLine') {
    kit.setZoom(3.4, 100); // rechts verankert: Endzone bleibt im Bild
    runner.style.left = `${yardPct(95.2)}%`;
    const wall = [-1, 0, 1].map((offset) => kit.token('is-wall', null, 99.4, 50 + offset * 30));
    kit.counterScale(runner);
    c.tween(380, (eased) => (runner.style.left = `${yardPct(95.2 - 0.8 * eased)}%`));
    c.later(420, () => {
      c.tween(420, (eased) => {
        runner.style.left = `${yardPct(94.4 + (104.5 - 94.4) * eased)}%`;
        kit.setYards(Math.min(story.yards, eased * story.yards * 1.4));
      }, { ease: (t) => t * t, onDone: () => kit.scored() });
      c.later(300, () => {
        const hit = layers.stage.point(wall[1]);
        ring(layers.front, hit, 300 * layers.stage.u, { duration: 520 });
        shake(layers.stage.root, 12 * layers.stage.u);
        wall.forEach((dot, index) => {
          const direction = index < 1 ? -1 : 1;
          dot.animate(
            [{ transform: `scaleX(${1 / kit.zoomOf()})` }, { transform: `translate(${direction * 18}px, ${(index - 1) * 90 + direction * 40}px) rotate(${direction * 160}deg) scaleX(${1 / kit.zoomOf()})`, opacity: 0 }],
            { duration: 650, easing: 'cubic-bezier(0.2, 0.8, 0.4, 1)', fill: 'forwards' },
          );
        });
      });
    });
    return;
  }

  if (story.variant === 'qbRun') {
    kit.setZoom(1.9, 100);
    const u = layers.stage.u;
    const from = layers.stage.point(runner);
    const ez = layers.stage.point(kit.pitch.querySelector('.ls-story-ez.is-score') ?? runner);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ls-fx-svg');
    svg.setAttribute('viewBox', `0 0 ${layers.stage.root.offsetWidth} ${layers.stage.root.offsetHeight}`);
    svg.innerHTML = `<path d="M ${from.x} ${from.y} Q ${(from.x + ez.x) / 2} ${from.y - 220 * u} ${ez.x} ${ez.y}" fill="none" stroke="#f4f6fb" stroke-width="${6 * u}" stroke-dasharray="${4 * u} ${14 * u}" stroke-linecap="round"/>`;
    layers.front.appendChild(svg);
    const throwArc = svg.querySelector('path');
    throwArc?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
    c.later(520, () => {
      if (!throwArc) return;
      const mid = throwArc.getPointAtLength(throwArc.getTotalLength() * 0.45);
      const cross = spawn(layers.front, 'ls-fx-x', { left: `${mid.x}px`, top: `${mid.y}px`, width: `${110 * u}px`, height: `${110 * u}px` });
      cross.animate([{ transform: 'translate(-50%,-50%) scale(2)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.4 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], {
        duration: 800,
        fill: 'forwards',
      });
    });
    c.later(950, () =>
      c.tween(1200, (eased, raw) => {
        const yard = startYard + (101.5 - startYard) * eased;
        runner.style.left = `${yardPct(yard)}%`;
        runner.style.top = `calc(50% + ${Math.sin(raw * Math.PI * 3) * 22 * (1 - raw)}%)`;
        kit.setYards(Math.min(story.yards, yard - startYard));
      }, { onDone: () => kit.scored() }),
    );
    return;
  }

  c.tween(1100, (eased) => {
    runner.style.left = `${yardPct(startYard + (101 - startYard) * eased)}%`;
    kit.setYards(story.yards * eased);
  }, { onDone: () => kit.scored() });
}

function returnStory(c: Choreography, layers: Layers, story: Extract<Story, { kind: 'return' }>, content: InsertContent): void {
  const kit = fieldKit(c, layers, content);
  if (!kit) return;
  const u = layers.stage.u;
  const catchYard = Math.max(0, 100 - story.yards);
  const returner = kit.token('is-logo', content.nflLogoUrl, catchYard);
  returner.style.opacity = '0';

  const sprint = (fromYard: number) => {
    returner.style.opacity = '1';
    let lastSpeed = fromYard;
    c.tween(
      Math.min(1900, 700 + story.yards * 12),
      (eased, raw) => {
        const yard = fromYard + (101 - fromYard) * eased;
        returner.style.left = `${yardPct(yard)}%`;
        kit.setYards(yard - fromYard);
        if (yard - lastSpeed > 4 && raw < 0.92) {
          kit.speedLine(yard);
          lastSpeed = yard;
        }
      },
      { ease: (t) => t * t * (3 - 2 * t), onDone: () => kit.scored() },
    );
  };

  if (story.variant === 'kick' || story.variant === 'punt') {
    // Kick fliegt hoch von rechts zum Returner, Fang, dann Sprint.
    const field = layers.stage.rect(kit.field);
    const xAt = (yard: number) => field.left + (field.width * yardPct(yard)) / 100;
    const yMid = field.top + field.height / 2;
    const kickFrom = Math.min(95, catchYard + 60);
    const ball = spawn(layers.front, 'ls-story-fball is-air');
    c.tween(
      1100,
      (eased) => {
        const x = xAt(kickFrom + (catchYard - kickFrom) * eased);
        const y = yMid - Math.sin(Math.PI * eased) * 190 * u;
        ball.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%) rotate(${eased * 900}deg) scale(${1 + Math.sin(Math.PI * eased) * 0.8})`;
      },
      {
        ease: (t) => t,
        onDone: () => {
          ball.remove();
          pulse(returner);
          sprint(catchYard);
        },
      },
    );
    return;
  }

  if (story.variant === 'interception') {
    // Gestrichelter Pass der Offense nach links, ✕ = abgefangen, dann Rücklauf nach rechts.
    const dash = spawn(kit.pitch, 'ls-story-dash', { left: `${yardPct(catchYard)}%`, width: `${yardPct(Math.min(100, catchYard + 22)) - yardPct(catchYard)}%` });
    dash.animate([{ transform: 'scaleX(0)', transformOrigin: 'right' }, { transform: 'scaleX(1)', transformOrigin: 'right' }], { duration: 450, easing: EASE, fill: 'both' });
    c.later(450, () => {
      const at = layers.stage.point(returner);
      const cross = spawn(layers.front, 'ls-fx-x', { left: `${at.x}px`, top: `${at.y}px`, width: `${80 * u}px`, height: `${80 * u}px` });
      cross.animate([{ transform: 'translate(-50%,-50%) scale(2)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 700, fill: 'forwards' });
      c.later(250, () => sprint(catchYard));
    });
    return;
  }

  if (story.variant === 'fumble') {
    const carrier = kit.token('is-opp', null, catchYard + 8);
    const ball = spawn(kit.pitch, 'ls-story-fball', { left: `${yardPct(catchYard + 8)}%` });
    kit.counterScale(ball);
    c.tween(500, (eased) => {
      const yard = catchYard + 8 - 8 * eased;
      carrier.style.left = ball.style.left = `${yardPct(yard)}%`;
    }, {
      ease: (t) => t,
      onDone: () => {
        ring(layers.front, layers.stage.point(ball), 160 * u, { duration: 420 });
        carrier.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: 400, fill: 'forwards' });
        const hops: Array<[number, number, number]> = [
          [catchYard, catchYard - 4, -38],
          [catchYard - 4, catchYard - 1.5, -24],
          [catchYard - 1.5, catchYard - 5, -12],
        ];
        let index = 0;
        const hop = () => {
          if (index >= hops.length) {
            ball.remove();
            returner.style.left = `${yardPct(catchYard - 5)}%`;
            shake(kit.field, 8);
            sprint(catchYard - 5);
            return;
          }
          const [from, to, height] = hops[index];
          index += 1;
          c.tween(260, (eased) => {
            ball.style.left = `${yardPct(from + (to - from) * eased)}%`;
            ball.style.top = `calc(50% + ${Math.sin(Math.PI * eased) * height}%)`;
            ball.style.transform = `scaleX(${1 / kit.zoomOf()}) rotate(${eased * 300 * (index % 2 ? 1 : -1)}deg)`;
          }, { ease: (t) => t, onDone: hop });
        };
        hop();
      },
    });
    return;
  }

  // Blocked Kick: Block-Blitz an der Stelle, dann Return.
  flash(layers.front, layers.stage.point(returner), 200 * u);
  c.later(300, () => sprint(catchYard));
}

function doubleStory(c: Choreography, layers: Layers): void {
  const card = layers.lane.querySelector<HTMLElement>('.ls-story-second');
  if (!card) return;
  const u = layers.stage.u;
  card.animate([{ opacity: 0, transform: 'translateX(-40%) scale(1.4)' }, { opacity: 1, transform: 'translateX(4%) scale(.96)', offset: 0.7 }, { opacity: 1, transform: 'none' }], {
    duration: 520,
    easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
    fill: 'both',
  });
  c.later(380, () => {
    shake(layers.stage.root, 12 * u);
    const photo = card.querySelector('.ls-story-second-photo');
    if (photo) ring(layers.front, layers.stage.point(photo), 320 * u);
    const stamp = spawn(card, 'ls-story-stamp');
    stamp.textContent = '×2';
    stamp.animate([{ transform: 'rotate(-10deg) scale(3)', opacity: 0 }, { transform: 'rotate(-10deg) scale(.9)', opacity: 1, offset: 0.7 }, { transform: 'rotate(-10deg) scale(1)', opacity: 1 }], {
      duration: 380,
      delay: 200,
      easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
      fill: 'both',
    });
    card.querySelector('.ls-story-second-points')?.animate([{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], {
      duration: 320,
      delay: 450,
      easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
      fill: 'both',
    });
  });
}

/** Big Play: der Owner verliert Punkte; Owner-Chip und Punktebox zucken, der Hero wird grau. */
function ownerLoses(layers: Layers): void {
  const u = layers.stage.u;
  const pill = layers.stage.root.querySelector('.ls-to-fantasy');
  const counter = layers.stage.root.querySelector('.ls-to-counter');
  if (pill) {
    pulse(pill, '#f87171');
    shake(pill, 8 * u);
  }
  if (counter) {
    pulse(counter, '#f87171');
    shake(counter, 9 * u);
  }
  layers.hero?.animate([{ filter: 'none' }, { filter: 'grayscale(.7) brightness(.8)', offset: 0.3 }, { filter: 'grayscale(.35)' }], { duration: 900, fill: 'forwards' });
}

function defenderNode(layers: Layers, story: Extract<Story, { kind: 'interception' | 'fumble' }>): HTMLSpanElement {
  const node = spawn(layers.front, 'ls-fx-defender', { '--def-color': story.defense?.color ?? '#f4f6fb' });
  const logo = story.defense?.logoUrl ?? (story.defense ? espnTeamLogoUrl(story.defense.abbr) : null);
  if (logo) node.style.backgroundImage = `url('${logo}')`;
  return node;
}

function interceptionStory(c: Choreography, layers: Layers, story: Extract<Story, { kind: 'interception' }>): void {
  const { stage, front, lane, hero } = layers;
  if (!hero) return;
  const u = stage.u;
  const heroBox = stage.rect(hero);
  const start = { x: heroBox.left + heroBox.width * 0.33, y: heroBox.top + heroBox.height * 0.55 };
  const targetPhoto = lane.querySelector('.ls-story-target-photo');
  const laneBox = stage.rect(lane);
  const end = targetPhoto ? stage.point(targetPhoto, 1.05, 0.5) : { x: laneBox.left + laneBox.width * 0.15, y: laneBox.top + laneBox.height * 0.6 };
  const control = { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - stage.root.offsetHeight * 0.2 };
  const along = bezier(start, control, end);
  const CUT = 0.56;
  const FLIGHT = 1000;
  const hit = along(CUT);

  hero.animate([{ transform: 'none' }, { transform: 'rotate(3deg) translateX(2%)', offset: 0.5 }, { transform: 'rotate(-2deg) translateX(-1.5%)', offset: 0.8 }, { transform: 'none' }], { duration: 520, easing: 'ease-out', composite: 'add' });
  const balls = [0, 1, 2].map((index) => ({ index, ...football(front, index > 0) }));
  balls.forEach(({ node, index }) => (node.style.opacity = index ? String(0.3 - index * 0.1) : '1'));
  const defender = defenderNode(layers, story);
  const defenderFrom = { x: hit.x + 160 * u, y: hit.y - 380 * u };
  defender.style.opacity = '0';
  const launch = performance.now() + 280;

  c.tween(FLIGHT * CUT + 280, (_eased, _raw, now) => {
    const progress = Math.max(0, (now - launch) / FLIGHT);
    for (const { node, spin, index } of balls) {
      const t = Math.min(CUT, Math.max(0, progress - index * 0.05));
      const point = along(t);
      node.style.visibility = now < launch ? 'hidden' : 'visible';
      node.style.transform = `translate(${point.x}px, ${point.y}px) rotate(${point.angle}deg) scale(${0.8 + 0.4 * Math.sin(Math.PI * t)})`;
      spin.style.transform = `scaleY(${0.6 + 0.4 * Math.abs(Math.cos(now / 45))})`;
    }
    const dive = Math.min(1, Math.max(0, (progress - 0.3) / (CUT - 0.3)));
    defender.style.opacity = progress > 0.3 ? '1' : '0';
    defender.style.transform = `translate(${defenderFrom.x + (hit.x - defenderFrom.x) * dive * dive}px, ${defenderFrom.y + (hit.y - defenderFrom.y) * dive * dive}px) rotate(${-40 * (1 - dive)}deg) scale(${0.6 + 0.4 * dive})`;
  }, {
    ease: (t) => t,
    onDone: () => {
      balls.slice(1).forEach(({ node }) => node.remove());
      flash(front, hit, 360 * u);
      const cross = spawn(front, 'ls-fx-x', { left: `${hit.x}px`, top: `${hit.y}px`, width: `${200 * u}px`, height: `${200 * u}px` });
      cross.animate(
        [
          { transform: 'translate(-50%,-50%) scale(2.4) rotate(-20deg)', opacity: 0 },
          { transform: 'translate(-50%,-50%) scale(.9) rotate(0deg)', opacity: 1, offset: 0.45 },
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.75 },
          { transform: 'translate(-50%,-50%) scale(1.1)', opacity: 0 },
        ],
        { duration: 900, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' },
      );
      ring(front, hit, 260 * u, { duration: 600 });
      ring(front, hit, 420 * u, { delay: 100, duration: 600 });
      shake(stage.root, 16 * u);
      targetPhoto?.animate([{ filter: 'none', opacity: 1 }, { filter: 'grayscale(1) brightness(.6)', opacity: 0.45 }], { duration: 500, delay: 150, fill: 'forwards' });
      // Die Defense fängt den Ball und hält ihn fest (kein Wegfliegen, Owner-Feedback #19).
      const ball = balls[0].node;
      ball.animate([{ transform: `translate(${hit.x}px, ${hit.y}px)` }, { transform: `translate(${hit.x + 46 * u}px, ${hit.y + 34 * u}px) rotate(-30deg) scale(.9)` }], { duration: 220, easing: EASE, fill: 'forwards' });
      defender.animate(
        [{ transform: `translate(${hit.x}px, ${hit.y}px) scale(1)` }, { transform: `translate(${hit.x}px, ${hit.y}px) scale(1.18)`, offset: 0.35 }, { transform: `translate(${hit.x}px, ${hit.y}px) scale(1.05)` }],
        { duration: 420, easing: EASE, fill: 'forwards' },
      );
      c.later(1600, () => [defender, ball].forEach((node) => node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' })));
      c.later(450, () => ownerLoses(layers));
    },
  });
}

function fumbleStory(c: Choreography, layers: Layers, story: Extract<Story, { kind: 'fumble' }>): void {
  const { stage, front, lane, hero } = layers;
  if (!hero) return;
  const u = stage.u;
  const heroBox = stage.rect(hero);
  const laneBox = stage.rect(lane);
  const start = { x: heroBox.left + heroBox.width * 0.36, y: heroBox.top + heroBox.height * 0.78 };
  hero.animate([{ transform: 'none' }, { transform: 'translate(1%, 1%) rotate(2deg)', offset: 0.3 }, { transform: 'none' }], { duration: 380, composite: 'add' });
  ring(front, start, 200 * u, { duration: 450 });
  const { node: ball, spin } = football(front);
  ball.style.visibility = 'visible';
  spin.style.transform = 'none';
  const ground = laneBox.top + laneBox.height * 0.78;
  const stops: Point[] = [start, ...[0.82, 0.58, 0.44, 0.36].map((fx) => ({ x: laneBox.left + laneBox.width * fx, y: ground }))];
  const heights = [260, 150, 80, 30];
  let index = 0;
  let rotation = 0;
  const hop = () => {
    if (index >= stops.length - 1) {
      pounce(stops[stops.length - 1]);
      return;
    }
    const from = stops[index];
    const to = stops[index + 1];
    const height = heights[index] * u;
    const direction = index % 2 ? -1 : 1;
    index += 1;
    c.tween(index === 1 ? 520 : 300, (eased) => {
      rotation += 14 * direction;
      ball.style.transform = `translate(${from.x + (to.x - from.x) * eased}px, ${from.y + (to.y - from.y) * eased - Math.sin(Math.PI * eased) * height}px) rotate(${rotation}deg)`;
    }, {
      ease: (t) => t,
      onDone: () => {
        const dust = spawn(front, 'ls-fx-ring', { left: `${to.x}px`, top: `${to.y + 10 * u}px`, width: `${90 * u}px`, height: `${90 * u}px` });
        dust.animate([{ transform: 'translate(-50%,-50%) scale(.3, .12)', opacity: 0.8 }, { transform: 'translate(-50%,-50%) scale(1, .35)', opacity: 0 }], { duration: 380, fill: 'forwards' }).onfinish = () => dust.remove();
        hop();
      },
    });
  };
  hop();

  function pounce(spot: Point) {
    const defender = defenderNode(layers, story);
    defender.animate(
      [
        { transform: `translate(${spot.x - 60 * u}px, ${spot.y - 420 * u}px) scale(1.6) rotate(-30deg)`, opacity: 0 },
        { transform: `translate(${spot.x}px, ${spot.y - 30 * u}px) scale(1.15, .8)`, opacity: 1, offset: 0.85 },
        { transform: `translate(${spot.x}px, ${spot.y - 40 * u}px) scale(1)`, opacity: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)', fill: 'forwards' },
    );
    c.later(360, () => {
      ball.remove();
      shake(stage.root, 16 * u);
      ring(front, { x: spot.x, y: spot.y - 30 * u }, 240 * u);
      ring(front, { x: spot.x, y: spot.y - 30 * u }, 380 * u, { delay: 90 });
      c.later(200, () => ownerLoses(layers));
    });
  }
}

function benchStory(c: Choreography, layers: Layers): void {
  c.later(1100, () =>
    layers.lane.querySelectorAll<HTMLElement>('.ls-story-bbar span').forEach((bar, index) =>
      bar.animate([{ width: '0%' }, { width: getComputedStyle(bar).getPropertyValue('--w') }], { duration: 800, delay: index * 250, easing: EASE, fill: 'both' }),
    ),
  );
  c.later(2300, () => {
    const difference = layers.lane.querySelector('.ls-story-bdiff');
    if (!difference) return;
    difference.animate([{ opacity: 0, transform: 'scale(1.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'both' });
    c.later(300, () => shake(difference, 6 * layers.stage.u));
  });
}

/** Wann (nach dem Beat-Start) die Choreografie losgeht; davor fährt die Bahn herein. */
const CHOREO_DELAY_MS: Record<Story['kind'], number> = { pass: 450, run: 650, return: 650, double: 600, interception: 650, fumble: 500, bench: 0 };

export function PlayStory({ story, content, stageRef }: { story: Story; content: InsertContent; stageRef: RefObject<HTMLElement | null> }) {
  const reduce = useReducedMotionConfig() ?? false;
  const laneRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);

  // Einmal pro Moment: die Choreografie liest die Positionen beim Start und läuft dann frei.
  useEffect(() => {
    if (reduce) return;
    const root = stageRef.current;
    const lane = laneRef.current;
    const back = backRef.current;
    const front = frontRef.current;
    if (!root || !lane || !back || !front) return;
    const c = new Choreography();
    c.later(STORY_BEAT_SEC * 1000 + CHOREO_DELAY_MS[story.kind], () => {
      const layers: Layers = { stage: createStage(root), back, front, lane, hero: root.querySelector<HTMLElement>('.ls-to-hero') };
      switch (story.kind) {
        case 'pass':
          return throwPass(c, layers, story, content);
        case 'run':
          return runStory(c, layers, story, content);
        case 'return':
          return returnStory(c, layers, story, content);
        case 'double':
          return doubleStory(c, layers);
        case 'interception':
          return interceptionStory(c, layers, story);
        case 'fumble':
          return fumbleStory(c, layers, story);
        case 'bench':
          return benchStory(c, layers);
      }
    });
    return () => c.dispose();
    // Nur beim Mount: neue Daten (Punkte-Poll) dürfen die laufende Choreografie nicht neu starten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div className="ls-story-fx is-back" ref={backRef} aria-hidden="true" />
      <motion.div
        ref={laneRef}
        className={`ls-story is-${story.kind} ${reduce ? 'is-static' : ''}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: STORY_BEAT_SEC + 0.2, duration: reduce ? 0.3 : 0.35 }}
      >
        <Lane story={story} content={content} reduce={reduce} />
      </motion.div>
      <div className="ls-story-fx is-front" ref={frontRef} aria-hidden="true" />
    </>
  );
}
