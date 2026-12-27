import { CARDS, FACTIONS, UNITS } from '../engine/data';
import type { FactionId } from '../engine/types';
import { CREATURES } from '../view/creatures';
import { snap } from '../view/portrait';
import { ANGLES, BUILDINGS, CARD_ART, LEADERS, RELIC_ART } from '../view/props';
import type { Sculpt } from '../view/sculpt';

// Pictures are rendered from the 3D figures the first time they're needed,
// a few per frame, and then kept.

export type ArtKind = 'unit' | 'card' | 'leader' | 'building' | 'relic';
const done = new Map<string, HTMLCanvasElement>();
const queue: { key: string; draw: () => HTMLCanvasElement }[] = [];
const waiting = new Map<string, HTMLCanvasElement[]>();
let busy = false;

const WATER: Record<string, [string, string]> = {
  tidepool: ['#3a9cb4', '#0c3550'], reef: ['#3f87a8', '#2a2350'], current: ['#4a6f9c', '#3a1230'], lantern: ['#3b3f93', '#0d0b2a'], relic: ['#2c8a8f', '#0b2a3c'],
};

function plan(kind: ArtKind, id: string): { make: () => Sculpt; bg: [string, string]; at?: [number, number] } {
  switch (kind) {
    case 'unit': return { make: CREATURES[id].make, bg: WATER[UNITS[id].faction], at: ANGLES[id] };
    case 'card': return { make: CARD_ART[id], bg: WATER[CARDS[id].faction], at: ANGLES[id] };
    case 'leader': return { make: LEADERS[id], bg: WATER[id], at: ANGLES[id] };
    case 'building': return { make: BUILDINGS[id], bg: WATER[id] };
    case 'relic': return { make: RELIC_ART[id], bg: WATER.relic, at: ANGLES[id] };
  }
}

/** Sharper pictures for printing; 1 is right for the screen. */
let sharp = 1;
export const setSharpness = (n: number) => { sharp = n; };

/** A canvas that fills itself in as soon as the picture is ready. */
export function art(kind: ArtKind, id: string, w = 240, h = 176, clear = false): HTMLCanvasElement {
  w *= sharp; h *= sharp;
  const key = `${kind}:${id}:${w}x${h}${clear ? ':clear' : ''}`, c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.className = 'art';
  const ready = done.get(key);
  if (ready) { c.getContext('2d')!.drawImage(ready, 0, 0); return c; }
  if (!waiting.has(key)) {
    waiting.set(key, []);
    const p = plan(kind, id);
    queue.push({ key, draw: () => snap(p.make(), { w, h, yaw: p.at?.[0], pitch: p.at?.[1], zoom: 1.08, bg: clear ? null : p.bg }) });
  }
  waiting.get(key)!.push(c);
  if (!busy) { busy = true; requestAnimationFrame(work); }
  return c;
}
function work() {
  const t = performance.now();
  while (queue.length && performance.now() - t < 10) {
    const q = queue.shift()!, img = q.draw();
    done.set(q.key, img);
    for (const c of waiting.get(q.key) ?? []) c.getContext('2d')!.drawImage(img, 0, 0);
    waiting.delete(q.key);
  }
  if (queue.length) requestAnimationFrame(work); else busy = false;
}
export const pending = () => queue.length;
export const factionColor = (f: FactionId) => FACTIONS[f].color;
