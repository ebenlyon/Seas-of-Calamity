import * as B from '../engine/battle';
import { FACTIONS, PLEDGES, RES, TOKENS, UNITS } from '../engine/data';
import { laneName } from '../engine/standoff';
import type { Battle, State } from '../engine/types';
import { art } from './art';
import { tint } from './cards';
import { h } from './dom';
import { icon } from './icons';

// The lane battle as it looks in the side panel. The board shows the same lanes in 3-D.

type SideNo = 0 | 1;
export interface LaneView {
  /** The side shown at the bottom. */
  me: SideNo;
  /** Lanes that can be tapped. */
  hot?: (side: SideNo, lane: number) => boolean;
  tap?: (side: SideNo, lane: number) => void;
  /** A lane to point out. */
  best?: { side: SideNo; lane: number } | null;
  /** Units to preview in my empty lanes. */
  ghost?: number[];
  /** Damage just dealt, by "side:lane". */
  hits?: Map<string, number>;
}

const title = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Damage the fighter in this lane will take from the one it faces, if nothing else changes. */
export function incoming(s: State, b: Battle, side: SideNo, lane: number): number {
  const foe: SideNo = side ? 0 : 1, me = B.fighter(s, b, side, lane), it = B.fighter(s, b, foe, lane);
  if (!me || !it || !it.strikes) return 0;
  const hit = (n: number, sh: number, nurse: number) => { const x = Math.max(0, n - sh); return x && nurse ? x - 1 : x; };
  const back = me.strikes ? hit(me.atk - it.def, b.sides[foe].shield[lane], b.sides[foe].nurse) : 0;
  // A faster fighter that finishes its enemy is never hit back.
  if (me.speed > it.speed && back >= it.hp) return 0;
  return hit(it.atk - me.def, b.sides[side].shield[lane], b.sides[side].nurse);
}

export function laneBoard(s: State, b: Battle, v: LaneView): HTMLElement {
  const n = b.sides[0].lanes.length, foe: SideNo = v.me ? 0 : 1;
  const head = (side: SideNo) => {
    const x = b.sides[side], f = FACTIONS[s.players[x.p].faction], spare = B.reserve(s, b, side), idle = x.tokens.filter(t => t.lane === null);
    return h('div.lane-head', { style: tint(f.id) }, h('b', null, f.name), h('small', null, side ? 'Defends' : 'Attacks'),
      h('span.grow'),
      b.open ? RES.filter(r => x.pledge[r]).map(r => h('span.pledged', { title: `${PLEDGES[r].name}: ${PLEDGES[r].text}` }, icon(r), x.pledge[r])) : null,
      idle.map(t => h('span.pledged', { title: `${TOKENS[t.id].name}: ${TOKENS[t.id].text} in one lane` }, icon(t.kind === 'atk' ? 'attack' : 'defense'), '+1')),
      spare.length ? h('small', { title: spare.map(u => UNITS[u.def].name).join(', ') }, `${spare.length} in reserve`) : null);
  };
  const cell = (side: SideNo, lane: number) => {
    const hot = !!v.hot?.(side, lane), ghostly = side === v.me && hot && !b.sides[side].lanes[lane] && !!v.ghost?.length;
    let look = b;
    if (ghostly) { look = structuredClone(b); look.sides[side].lanes[lane] = v.ghost!; }
    const f = B.fighter(s, look, side, lane), x = look.sides[side], other: SideNo = side ? 0 : 1, faces = B.fighter(s, look, other, lane), hit = v.hits?.get(`${side}:${lane}`);
    const tags = f ? [...x.tokens.filter(t => t.lane === lane).map(t => TOKENS[t.id].name), x.shield[lane] ? `Shield ${x.shield[lane]}` : null, x.still[lane] ? 'Held still' : null].filter(Boolean) : [];
    const take = f ? incoming(s, look, side, lane) : 0;
    const fate = !f || b.step === 'strike' || b.step === 'done' || b.step === 'leave' ? null
      : faces ? h('span', { class: take ? 'bad' : 'good' }, take >= f.hp ? 'falls' : take ? `takes ${take}` : 'safe')
      : f.strikes ? h('span.good', null, 'flanks') : h('span', null, "can't strike");
    return h(hot ? 'button.lane' : 'div.lane', {
      class: `${f ? '' : 'empty'} ${hot ? 'hot' : ''} ${ghostly ? 'ghost' : ''} ${v.best && v.best.side === side && v.best.lane === lane ? 'best' : ''}`, style: tint(s.players[x.p].faction),
      onclick: hot ? () => v.tap?.(side, lane) : undefined, title: tags.join(', ') || undefined, 'aria-label': `${title(laneName(lane, n))} lane, ${FACTIONS[s.players[x.p].faction].name}`,
    }, f ? [
      h('div.lane-art', null, art('unit', f.units[0].def, 120, 88), f.units.length > 1 ? h('b', null, `×${f.units.length}`) : null),
      h('div.lane-name', null, UNITS[f.units[0].def].name),
      h('span.stats', null, h('b', { title: 'Attack' }, icon('attack'), f.atk), h('b', { title: 'Defense' }, icon('defense'), f.def), h('b', { title: 'HP' }, icon('hp'), f.hp)),
      h('div.lane-fate', null, h('span', { title: 'Speed: 3 strikes first, 1 strikes last' }, icon('speed'), f.speed), fate),
      tags.length ? h('small', null, tags.join(', ')) : null,
    ] : h('small', null, 'Empty'), hit === undefined ? null : h('strong.hit', null, hit ? `-${hit}` : 'blocked'));
  };
  const row = (side: SideNo) => h('div.lane-row', { style: { '--n': n } }, Array.from({ length: n }, (_, i) => cell(side, i)));
  return h('div.lanes', null, head(foe), row(foe),
    h('div.lane-names', { style: { '--n': n } }, Array.from({ length: n }, (_, i) => h('span', null, title(laneName(i, n))))), row(v.me), head(v.me));
}
