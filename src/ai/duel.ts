import * as B from '../engine/battle';
import { RULES, UNITS } from '../engine/data';
import * as R from '../engine/rules';
import type { Battle, Space, State, Unit } from '../engine/types';

// A quick rehearsal of lane battles, used by the computer players to judge
// fights. It plays both sides greedily and ignores hidden information.

/** A fighter, boiled down to numbers. `v` is what losing all of it is worth. */
export interface F { a: number; d: number; hp: number; sp: number; g: boolean; s: boolean; v: number; ch: number; sup: boolean; ids: number[] }
export type Lanes = [(F | null)[], (F | null)[]];
export interface Extras { atk: number; def: number; rock: number; coral: number }
export const NONE: Extras = { atk: 0, def: 0, rock: 0, coral: 0 };

export function toF(s: State, units: Unit[], value: (u: Unit) => number, attacking: boolean): F {
  const f = B.fighterOf(s, units, false, attacking), c = B.fighterOf(s, units, true, attacking);
  return {
    a: f.atk, d: f.def, hp: f.hp, sp: f.speed, g: f.guardian, s: f.strikes, v: units.reduce((n, u) => n + value(u), 0), ch: c.atk - f.atk,
    sup: UNITS[units[0].def].role === 'support', ids: units.map(u => u.id),
  };
}
/** Sort a group into lane fighters, packing schools of three. */
export function muster(s: State, units: Unit[], value: (u: Unit) => number, attacking: boolean): F[] {
  const fish = units.filter(B.schools).sort((a, b) => R.unitAttack(s, b) - R.unitAttack(s, a) || b.hp - a.hp), out: F[] = [];
  const lone = units.filter(u => !B.schools(u));
  if (s.players[units[0]?.owner]?.faction === 'tidepool') for (let i = 0; i < fish.length; i += 3) out.push(toF(s, fish.slice(i, i + 3), value, attacking));
  else lone.push(...fish);
  for (const u of lone) out.push(toF(s, [u], value, attacking));
  return out;
}

const loss = (f: F, n: number) => (n <= 0 ? 0 : n >= f.hp ? f.v : f.v * 0.45 * n / f.hp);

/** Strike once in every lane. Changes the fighters in place and returns what each side dealt: value and damage. */
export function clash(l: Lanes): { val: [number, number]; dmg: [number, number] } {
  const val: [number, number] = [0, 0], dmg: [number, number] = [0, 0];
  for (let speed = 3; speed; speed--) {
    const hits: [number, number, number][] = [];
    for (let side = 0; side < 2; side++) for (let i = 0; i < l[side].length; i++) {
      const f = l[side][i];
      if (!f || !f.s || f.sp !== speed) continue;
      const foe = l[1 - side], e = foe[i];
      if (e) { if (f.a > e.d) hits.push([1 - side, i, f.a - e.d]); continue; }
      const shield = foe.some(x => x?.g);
      let best = -1, v = -1;
      foe.forEach((x, k) => { if (x && (!shield || x.g)) { const q = loss(x, 1) + (x.hp === 1 ? 0.1 : 0); if (q > v) { v = q; best = k; } } });
      if (best >= 0) hits.push([1 - side, best, 1]);
    }
    for (const [side, i, n] of hits) {
      const f = l[side][i];
      if (!f) continue;
      const real = Math.min(n, f.hp);
      val[1 - side] += loss(f, n);
      dmg[1 - side] += real;
      f.v -= loss(f, n);
      f.hp -= n;
      if (f.hp <= 0) l[side][i] = null;
    }
  }
  return { val, dmg };
}
const copy = (l: Lanes): Lanes => [l[0].map(f => f && { ...f }), l[1].map(f => f && { ...f })];
/** Value side `me` comes out ahead by if everyone struck now. */
export function outlook(l: Lanes, me: 0 | 1): number { const r = clash(copy(l)); return r.val[me] - r.val[1 - me]; }

/** Best single placement for a side, or null if waiting is better. */
export function bestPlace(l: Lanes, side: 0 | 1, spare: F[], first: boolean): { f: F; lane: number } | null {
  let best: { f: F; lane: number } | null = null, v = -Infinity;
  const base = outlook(l, side), someone = l[side].some(Boolean), helpers = spare.filter(f => f.sup).length;
  for (const f of spare) for (let i = 0; i < l[side].length; i++) {
    if (l[side][i]) continue;
    l[side][i] = first ? { ...f, a: f.a + f.ch } : { ...f };
    let q = outlook(l, side) - base + (l[1 - side][i] ? 0.12 : 0.05);
    l[side][i] = null;
    if (f.sup && helpers === 1) q -= 0.25;
    if (q > v) { v = q; best = { f, lane: i }; }
  }
  return someone && v < -0.12 ? null : best;
}

/** Give a side's flat bonuses and one rock and coral a clash to the lanes where they help most. */
function boost(l: Lanes, side: 0 | 1, x: Extras) {
  const give = (k: 'a' | 'd', n: number) => {
    let best = -1, v = 0.02;
    const base = outlook(l, side);
    l[side].forEach((f, i) => { if (!f) return; f[k] += n; const q = outlook(l, side) - base; f[k] -= n; if (q > v) { v = q; best = i; } });
    if (best >= 0) l[side][best]![k] += n;
    return best >= 0;
  };
  for (let i = 0; i < x.def; i++) give('d', 1);
  for (let i = 0; i < x.atk; i++) give('a', 1);
  if (x.rock > 0 && give('a', 2)) x.rock--;
  if (x.coral > 0 && give('d', 1)) x.coral--;
}

export interface Rehearsal { win: 0 | 1 | null; lost: [number, number]; left: [number, number] }
/** Play a whole battle through. */
export function rehearse(att: F[], def: F[], lanes: number, ext: [Extras, Extras], single: boolean, start?: Lanes, from = 1, max = RULES.clashes): Rehearsal {
  const l: Lanes = start ? copy(start) : [Array(lanes).fill(null), Array(lanes).fill(null)];
  const spare: [F[], F[]] = [att.map(f => ({ ...f })), def.map(f => ({ ...f }))], x: [Extras, Extras] = [{ ...ext[0] }, { ...ext[1] }];
  const lost: [number, number] = [0, 0], dealt = [0, 0], clashes = single ? 1 : max;
  let win: 0 | 1 | null = null;
  for (let c = from; c <= clashes; c++) {
    const done = [false, false];
    for (let side: 0 | 1 = 1; !(done[0] && done[1]); side = side ? 0 : 1) {
      if (done[side]) continue;
      const p = spare[side].length && l[side].some(f => !f) ? bestPlace(l, side, spare[side], c === 1) : null;
      if (!p) { done[side] = true; continue; }
      l[side][p.lane] = c === 1 ? { ...p.f, a: p.f.a + p.f.ch } : { ...p.f };
      spare[side].splice(spare[side].indexOf(p.f), 1);
    }
    const plain: [number, number][][] = [l[0].map(f => [f?.a ?? 0, f?.d ?? 0]), l[1].map(f => [f?.a ?? 0, f?.d ?? 0])];
    boost(l, 1, x[1]);
    boost(l, 0, x[0]);
    const before = l.map(side => side.map(f => f?.ids));
    const r = clash(l);
    lost[0] += r.val[1]; lost[1] += r.val[0]; dealt[0] += r.dmg[0]; dealt[1] += r.dmg[1];
    for (const side of [0, 1] as const) l[side].forEach((f, i) => { if (f && before[side][i] === f.ids) { [f.a, f.d] = plain[side][i]; if (c === 1) f.a -= f.ch; } });
    const alive = [0, 1].map(k => l[k].some(Boolean) || spare[k].length > 0);
    if (!alive[0] || !alive[1]) { win = alive[0] ? 0 : alive[1] ? 1 : null; break; }
    if (c === clashes) win = dealt[0] > dealt[1] ? 0 : 1;
  }
  const left = [0, 1].map(k => [...l[k], ...spare[k]].reduce((n, f) => n + (f?.v ?? 0), 0)) as [number, number];
  return { win, lost, left };
}

/** The current state of a real battle, as numbers. */
export function lanesOf(s: State, b: Battle, value: (u: Unit) => number): Lanes {
  return b.sides.map((side, k) => side.lanes.map((ids, i) => {
    const f = ids && B.fighter(s, b, k as 0 | 1, i);
    if (!f) return null;
    return { a: f.atk, d: f.def, hp: f.hp + side.shield[i], sp: f.speed, g: f.guardian, s: f.strikes, v: f.units.reduce((n, u) => n + value(u), 0), ch: 0, sup: false, ids };
  })) as Lanes;
}
/** Flat bonuses a side will have in a space, before anything is pledged. */
export function flat(s: State, at: Space, p: number, attacking: boolean, group: Unit[]): Extras {
  const h = s.hexes[at.hex], pl = s.players[p], floor = at.depth === h.tier;
  let atk = 0, def = 0;
  if (group.some(u => u.wake === 2) || (!attacking && floor && R.isReefTile(h))) def++;
  if (!attacking && floor && h.anemone && pl.faction === 'reef') def++;
  if (at.depth === 4 && R.has(pl, 'blackwater')) def++;
  if (group.length > B.laneCount(s, at) && group.some(u => UNITS[u.def].role === 'support')) atk++;
  if (floor && h.coral && R.has(pl, 'wakes')) atk++;
  if (attacking && !floor && R.has(pl, 'hunters')) atk++;
  if (group.some(u => u.statue)) atk++;
  return { atk, def, rock: 0, coral: 0 };
}

/** A plain guess at a battle before anything is pledged: who wins, and about how many units each side loses. */
export function forecast(s: State, at: Space, a: Unit[], d: Unit[]): Rehearsal {
  const fa = flat(s, at, a[0].owner, true, a), fd = flat(s, at, d[0].owner, false, d);
  return rehearse(muster(s, a, () => 1, true), muster(s, d, () => 1, false), B.laneCount(s, at), [fa, fd], a.length === 1 || d.length === 1);
}
