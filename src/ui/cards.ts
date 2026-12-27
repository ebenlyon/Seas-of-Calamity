import { CARDS, FACTIONS, RELICS, UNITS, roleOf } from '../engine/data';
import { TIER_SHORT } from '../engine/map';
import type { FactionId } from '../engine/types';
import { art } from './art';
import { h } from './dom';
import { icon, price } from './icons';

const TYPE = { unit: 'Creature', upgrade: 'Upgrade', tactic: 'Tactic' } as const;
const PLAYED = { turn: 'On your turn', battle: 'In a battle', after: 'After a battle you started' } as const;

export const tint = (f: FactionId) => ({ '--c': FACTIONS[f].color, '--a': FACTIONS[f].accent });

/** Printed numbers, or the real ones where a unit stands right now. */
export function stats(id: string, now?: { atk: number; def: number; hp: number }) {
  const d = now ?? UNITS[id];
  return h('span.stats', { role: 'img', 'aria-label': `Attack ${d.atk}, defense ${d.def}, ${d.hp} HP` },
    h('b', { title: 'Attack' }, icon('attack'), d.atk), h('b', { title: 'Defense' }, icon('defense'), d.def), h('b', { title: 'HP' }, icon('hp'), d.hp));
}
/** What a unit does in battle, in a word and a number. */
export const roleTag = (id: string) => { const r = roleOf(id); return h('span.role-tag', { title: r.text }, `${r.name}, speed ${r.speed}`); };
export const rangeText = (id: string) => { const d = UNITS[id]; return d.range === 1 ? 'Shallows only' : `Down to ${TIER_SHORT[d.range]}`; };

/** A faction shop card. */
export function cardView(id: string, o: { have?: Record<string, number>; free?: boolean } = {}) {
  const c = CARDS[id], d = c.type === 'unit' ? UNITS[id] : null;
  return h('div.card', { style: tint(c.faction), class: c.type },
    h('div.card-art', null, art('card', id), o.free ? null : h('div.card-cost', null, price(c.cost, o.have))),
    h('div.card-name', null, c.name),
    h('div.card-type', null, d ? [`${d.creature}, `, roleTag(id)] : TYPE[c.type]),
    h('div.card-text', null, c.text),
    d ? h('div.card-foot', null, stats(id), h('span', null, rangeText(id))) : c.when ? h('div.card-foot', null, h('span', null, PLAYED[c.when])) : null);
}

export function relicView(id: string) {
  const r = RELICS[id];
  return h('div.card.relic', { style: { '--c': '#2f9c95', '--a': '#a8fff0' } },
    h('div.card-art', null, art('relic', id)),
    h('div.card-name', null, r.name),
    h('div.card-type', null, 'Relic'),
    h('div.card-text', null, r.text),
    h('div.card-foot', null, h('span', null, r.when)));
}

/** One of the units a faction unlocks step by step. */
export function unitView(id: string) {
  const d = UNITS[id];
  return h('div.card.unit', { style: tint(d.faction) },
    h('div.card-art', null, art('unit', id)),
    h('div.card-name', null, d.name),
    h('div.card-type', null, `${d.creature}, `, roleTag(id)),
    h('div.card-text', null, d.bonus || (d.step === 0 ? 'Free to recruit.' : ''), d.penalty ? h('div.minus', null, d.penalty) : null),
    h('div.card-foot', null, stats(id), h('span', null, rangeText(id))));
}
