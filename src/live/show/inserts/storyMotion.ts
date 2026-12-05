/**
 * Kurzlebige Effekte für den zweiten Beat im Takeover (sketch-v18): Ball, Ringe, Funken, Punkte-Kugeln.
 * Sie leben in eigenen Effekt-Ebenen, deren Kinder React nicht verwaltet, und laufen per Web Animations
 * bzw. requestAnimationFrame: Bewegung pro Frame gehört nicht in React-State. Alle Koordinaten sind in
 * Bühnen-Pixeln (die Vorschau skaliert die Bühne per transform), Größen in Show-Einheiten (`u` = Höhe/1080).
 */

export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export interface Point {
  x: number;
  y: number;
}

/** Bühne: misst Elemente relativ zur Insert-Fläche, unabhängig von der Vorschau-Skalierung. */
export interface Stage {
  root: HTMLElement;
  /** Show-Einheit in Bühnen-Pixeln (Höhe / 1080). */
  u: number;
  point(element: Element, fx?: number, fy?: number): Point;
  rect(element: Element): { left: number; top: number; width: number; height: number };
}

export function createStage(root: HTMLElement): Stage {
  const scaleOf = () => {
    const rect = root.getBoundingClientRect();
    return root.offsetWidth > 0 ? rect.width / root.offsetWidth : 1;
  };
  const rect = (element: Element) => {
    const outer = root.getBoundingClientRect();
    const inner = element.getBoundingClientRect();
    const scale = scaleOf();
    return { left: (inner.left - outer.left) / scale, top: (inner.top - outer.top) / scale, width: inner.width / scale, height: inner.height / scale };
  };
  return {
    root,
    u: root.offsetHeight / 1080,
    rect,
    point(element, fx = 0.5, fy = 0.5) {
      const box = rect(element);
      return { x: box.left + box.width * fx, y: box.top + box.height * fy };
    },
  };
}

/** Zeitplan einer Choreografie; `dispose` stoppt alle offenen Timer und Frame-Schleifen (Unmount). */
export class Choreography {
  private timers: number[] = [];
  private disposed = false;

  later(ms: number, run: () => void): void {
    this.timers.push(window.setTimeout(() => !this.disposed && run(), ms));
  }

  /** Frame-Schleife über `duration` ms; `onFrame(eased, raw, now)`. */
  tween(duration: number, onFrame: (eased: number, raw: number, now: number) => void, options: { delay?: number; ease?: (t: number) => number; onDone?: () => void } = {}): void {
    const ease = options.ease ?? ((t: number) => 1 - Math.pow(1 - t, 3));
    const start = performance.now() + (options.delay ?? 0);
    const step = (now: number) => {
      if (this.disposed) return;
      const raw = Math.min(1, Math.max(0, (now - start) / duration));
      onFrame(ease(raw), raw, now);
      if (raw < 1) requestAnimationFrame(step);
      else options.onDone?.();
    };
    requestAnimationFrame(step);
  }

  dispose(): void {
    this.disposed = true;
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers = [];
  }
}

export function spawn(parent: HTMLElement, className: string, style: Record<string, string> = {}): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = className;
  for (const [key, value] of Object.entries(style)) {
    if (key.startsWith('--')) node.style.setProperty(key, value);
    else node.style.setProperty(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), value);
  }
  parent.appendChild(node);
  return node;
}

const centered = (x: number, y: number) => ({ left: `${x}px`, top: `${y}px` });

/** Schockwelle: Ring wächst und blendet aus. */
export function ring(layer: HTMLElement, at: Point, size: number, options: { delay?: number; duration?: number } = {}): void {
  const node = spawn(layer, 'ls-fx-ring', { ...centered(at.x, at.y), width: `${size}px`, height: `${size}px` });
  node.animate([{ transform: 'translate(-50%,-50%) scale(.15)', opacity: 0.95 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], {
    duration: options.duration ?? 560,
    delay: options.delay ?? 0,
    easing: EASE,
    fill: 'both',
  }).onfinish = () => node.remove();
}

export function flash(layer: HTMLElement, at: Point, size: number): void {
  const node = spawn(layer, 'ls-fx-flash', { ...centered(at.x, at.y), width: `${size}px`, height: `${size}px` });
  node.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.1)', opacity: 0 }], { duration: 400, easing: EASE, fill: 'forwards' }).onfinish = () =>
    node.remove();
}

/** Funken strahlenförmig, abwechselnd Teamfarbe und Weiß. */
export function sparks(layer: HTMLElement, at: Point, u: number, color: string, count = 10): void {
  for (let index = 0; index < count; index += 1) {
    const angle = (index * 360) / count + 10;
    const node = spawn(layer, 'ls-fx-spark', { ...centered(at.x, at.y), width: `${(index % 2 ? 60 : 90) * u}px`, background: index % 2 ? '#f4f6fb' : color });
    node.animate(
      [
        { transform: `translateY(-50%) rotate(${angle}deg) translateX(${30 * u}px) scaleX(.2)`, opacity: 1 },
        { transform: `translateY(-50%) rotate(${angle}deg) translateX(${170 * u}px) scaleX(1)`, opacity: 0 },
      ],
      { duration: 560, easing: EASE, fill: 'forwards' },
    ).onfinish = () => node.remove();
  }
}

export function shake(element: Element, amount: number): void {
  element.animate(
    [0, 1, 2, 3, 4, 5].map((step) => ({
      transform: step === 5 ? 'none' : `translate(${(step % 2 ? -1 : 1) * amount * (1 - step / 5)}px, ${(step % 2 ? 1 : -1) * amount * 0.6 * (1 - step / 5)}px)`,
    })),
    { duration: 320, easing: 'linear', composite: 'add' },
  );
}

export function pulse(element: Element, glow = '#f4f6fb'): void {
  element.animate(
    [
      { filter: 'brightness(1)' },
      { filter: `brightness(1.6) drop-shadow(0 0 18px ${glow})`, offset: 0.3 },
      { filter: 'brightness(1)' },
    ],
    { duration: 560, easing: EASE },
  );
}

/** Punkte-Kugel fliegt im Bogen von A nach B; `onArrive` lässt das Ziel reagieren. */
export function flyOrb(layer: HTMLElement, text: string, from: Point, to: Point, options: { className?: string; color?: string; delay?: number; lift?: number; onArrive?: () => void } = {}): void {
  const node = spawn(layer, `ls-fx-orb ${options.className ?? ''}`, options.color ? { '--orb-color': options.color } : {});
  node.textContent = text;
  const height = layer.offsetHeight || 1080;
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - height * (options.lift ?? 0.16) };
  const at = (point: Point, scale: number) => `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) scale(${scale})`;
  const animation = node.animate(
    [
      { transform: at(from, 0.3), opacity: 0 },
      { transform: at(from, 1.15), opacity: 1, offset: 0.12 },
      { transform: at(mid, 1.05), offset: 0.55 },
      { transform: at(to, 0.7), opacity: 1, offset: 0.95 },
      { transform: at(to, 0.2), opacity: 0 },
    ],
    { duration: 900, delay: options.delay ?? 0, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'both' },
  );
  animation.onfinish = () => {
    node.remove();
    options.onArrive?.();
  };
}

export function confetti(layer: HTMLElement, at: Point, u: number, colors: string[], count = 26): void {
  for (let index = 0; index < count; index += 1) {
    const node = spawn(layer, 'ls-fx-confetti', { ...centered(at.x, at.y), background: colors[index % colors.length] });
    // Deterministisch gestreut (kein Math.random: gleiche Choreo bei jedem Lauf, testbar im Screenshot).
    const angle = ((-160 + ((index * 53) % 140)) * Math.PI) / 180;
    const distance = (180 + ((index * 97) % 260)) * u;
    node.animate(
      [
        { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance + 160 * u}px) rotate(${((index * 137) % 720) - 360}deg)`, opacity: 0 },
      ],
      { duration: 1100 + ((index * 61) % 500), easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'forwards' },
    ).onfinish = () => node.remove();
  }
}

/** Football: Spiral (Breite pulsiert), Geister-Kopien mit `ghost` für die Bewegungsunschärfe. */
export function football(layer: HTMLElement, ghost = false): { node: HTMLSpanElement; spin: HTMLSpanElement } {
  const node = spawn(layer, `ls-fx-ball${ghost ? ' is-ghost' : ''}`);
  const spin = spawn(node, 'ls-fx-ball-spin');
  node.style.visibility = 'hidden';
  return { node, spin };
}

/** Quadratische Bézier mit Tangente (Ball zeigt in Flugrichtung). */
export function bezier(start: Point, control: Point, end: Point) {
  return (t: number) => {
    const k = 1 - t;
    return {
      x: k * k * start.x + 2 * k * t * control.x + t * t * end.x,
      y: k * k * start.y + 2 * k * t * control.y + t * t * end.y,
      angle: (Math.atan2(2 * k * (control.y - start.y) + 2 * t * (end.y - control.y), 2 * k * (control.x - start.x) + 2 * t * (end.x - control.x)) * 180) / Math.PI,
    };
  };
}

/** Schneller Abwurf, weiches Ankommen. */
export const flightEase = (t: number) => {
  const k = 1 - t;
  return 1 - k * k * (1 - 0.35 * t);
};

