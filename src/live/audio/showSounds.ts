import { getContext, playTouchdownSound } from '../../lib/touchdownSound';
import { getParam, isEnabled } from '../settings/store';
import type { LiveEvent } from '../events/types';

let currentOwnerSound: HTMLAudioElement | null = null;
let ownerSoundTimer: ReturnType<typeof setTimeout> | null = null;

function stopOwnerSound(): void {
  if (ownerSoundTimer) clearTimeout(ownerSoundTimer);
  ownerSoundTimer = null;
  currentOwnerSound?.pause();
  currentOwnerSound = null;
}

/** Kurzer Rausch-Sweep - "Swoosh" für Bauchbinden, prozedural wie das TD-Horn (keine Audiodatei). */
function playSwoosh(volume: number): void {
  const audioCtx = getContext();
  if (!audioCtx || audioCtx.state !== 'running') return;
  const duration = 0.45;
  const now = audioCtx.currentTime;
  const buffer = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * duration), audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(400, now);
  filter.frequency.exponentialRampToValueAtTime(3200, now + duration);
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.25 * volume, now + duration * 0.4);
  gain.gain.linearRampToValueAtTime(0, now + duration);
  noise.connect(filter).connect(gain).connect(audioCtx.destination);
  noise.start(now);
  noise.stop(now + duration);
}

/** Zwei helle Töne - dezenter "Ping" für Eck-Inserts. */
function playPing(volume: number): void {
  const audioCtx = getContext();
  if (!audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  [880, 1318.5].forEach((frequency, index) => {
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const gain = audioCtx.createGain();
    const start = now + index * 0.09;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.18 * volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 0.4);
  });
}

function playOwnerSound(url: string): boolean {
  stopOwnerSound();
  const audio = new Audio(url);
  audio.volume = Math.min(1, getParam<number>('touchdownHorn', 'volume') / 100);
  currentOwnerSound = audio;
  audio.play().catch(() => stopOwnerSound());
  ownerSoundTimer = setTimeout(stopOwnerSound, getParam<number>('walkupSounds', 'maxSec') * 1000);
  return true;
}

/**
 * Spielt den passenden Sound zu einem Insert, je nach Einstellungen: beim Touchdown die
 * hochgeladene Team-Musik des Owners (falls vorhanden), sonst das Horn; Fanfare bei Endstand und
 * Rekord, Swoosh bei Bauchbinden, Ping bei Eck-Inserts.
 */
export function playInsertSound(event: LiveEvent, ownerSoundUrl: string | null): void {
  if (event.type === 'touchdown') {
    if (ownerSoundUrl && isEnabled('walkupSounds') && isEnabled('ownerWalkup') && playOwnerSound(ownerSoundUrl)) return;
    if (isEnabled('touchdownHorn')) playTouchdownSound(getParam<number>('touchdownHorn', 'volume') / 100);
    return;
  }
  if (!isEnabled('alertSounds')) return;
  const volume = getParam<number>('alertSounds', 'volume') / 100;
  if (event.style === 'takeover') playTouchdownSound(volume * 0.8);
  else if (event.style === 'lowerThird') playSwoosh(volume);
  else playPing(volume);
}
