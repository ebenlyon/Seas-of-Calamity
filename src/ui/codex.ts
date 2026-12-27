import { FACTIONS, FACTION_IDS, RELICS, RULES, STEPS, cardsOf, roleOf, stepUnit, unitsOf, unlockCost } from '../engine/data';
import { TIER_NAMES } from '../engine/map';
import * as R from '../engine/rules';
import type { FactionId, State } from '../engine/types';
import { CREATURES } from '../view/creatures';
import { Turntable } from '../view/portrait';
import { BUILDINGS, LEADERS } from '../view/props';
import { art } from './art';
import { cardView, rangeText, relicView, roleTag, stats, tint, unitView } from './cards';
import { fill, h } from './dom';
import { price } from './icons';
import { modal, tabs } from './modal';
import { play } from './sound';

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** The gallery: every model on a turntable, every card and every relic. */
export function openCodex(first: FactionId = 'tidepool') {
  let table: Turntable | null = null;
  const stop = () => { table?.stop(); table = null; };
  const faction = (f: FactionId) => () => {
    stop();
    const d = FACTIONS[f], canvas = h('canvas.stage'), text = h('div.about');
    const items = [
      { id: f, name: d.leader, pic: () => art('leader', f, 120, 88), make: LEADERS[f], about: () => [h('h3', null, d.leader), h('p.sub', null, cap(d.title)), h('p', null, d.lore), h('p', null, `Leads the ${d.name.replace(/^The /, '')} from off the board. ${d.style}.`), d.abilities().map(a => h('p', null, h('b', null, `${a.name}. `), a.text))] },
      ...unitsOf(f).map(u => ({ id: u.id, name: u.name, pic: () => art('unit', u.id, 120, 88), make: CREATURES[u.id].make, about: () => [
        h('h3', null, u.name), h('p.sub', null, cap(u.creature)), h('div.statline', null, stats(u.id), h('span', null, rangeText(u.id))), h('p', null, roleTag(u.id), '. ', roleOf(u.id).text),
        u.bonus ? h('p', null, u.bonus) : null, u.penalty ? h('p.minus', null, u.penalty) : null,
        h('p', null, `Home tier: ${TIER_NAMES[u.home]}.${u.native ? ' Native to Twilight, so it ignores the Darkness.' : ''}`),
        u.shop ? h('p.dim', null, 'Bought from the faction shop. Only one can be on the board.') : h('p.dim', null, u.step ? `Unlocked at step ${u.step}. Up to ${u.cap} on the board.` : `Your starting unit. Up to ${u.cap} on the board, free to recruit.`)] })),
      { id: 'building', name: d.building, pic: () => art('building', f, 120, 88), make: BUILDINGS[f], about: () => [h('h3', null, d.building), h('p.sub', null, `Building of the ${d.name.replace(/^The /, '')}`), h('p', null, `Recruits arrive here. Each one after the first lets you loot one more tile, up to ${RULES.lootMax}.`)] },
    ];
    const strip = h('div.strip');
    const show = (i: number) => {
      [...strip.children].forEach((b, k) => b.classList.toggle('on', k === i));
      if (!table) table = new Turntable(canvas);
      table.show(items[i].make());
      fill(text, items[i].about());
    };
    items.forEach((it, i) => strip.append(h('button', { title: it.name, 'aria-label': it.name, onclick: () => { play.tap(); show(i); } }, it.pic())));
    requestAnimationFrame(() => show(0));
    return h('div.gallery', { style: tint(f) }, h('div.viewer', null, canvas, h('small', null, 'Drag to turn')), text, strip,
      h('div.shelf', null, h('h3', null, `The ${d.name.replace(/^The /, '')} shop deck`), h('div.cards', null, cardsOf(f).map(c => cardView(c.id)))));
  };
  const relics = () => { stop(); return h('div.shelf', null, h('p', null, `The relic deck holds ${RULES.relicCopies} copies of each of these ${Object.keys(RELICS).length}. They only come out of ruins, and each works once.`), h('div.cards', null, Object.keys(RELICS).map(relicView))); };
  modal('Creatures and cards', tabs([...FACTION_IDS.map(f => [FACTIONS[f].name, faction(f)] as [string, () => any]), ['Sea Relics', relics]], FACTION_IDS.indexOf(first)), { wide: true, onClose: stop });
}

/** Everything a rival could see on your side of the table, plus your own hand when it is yours. */
export function openPlayer(s: State, p: number, viewer: number | null) {
  const pl = s.players[p], f = FACTIONS[pl.faction];
  const shelf = (title: string, list: any[], none: string) => [h('h3', null, title), list.length ? h('div.cards', null, list) : h('p.dim', null, none)];
  const held = R.heldBy(s, p), bloom = pl.faction === 'reef' ? R.bestBloom(s, p) : null;
  modal(f.name, h('div.sheet', { style: tint(pl.faction) },
    h('div.sheet-head', null, art('leader', pl.faction, 240, 240), h('div', null, h('h3', null, `${f.leader}, ${f.title}`), h('p', null, f.lore),
      h('p', null, `${pl.authority} of ${RULES.winAt} Authority. Holds ${held.length} tile${held.length === 1 ? '' : 's'}, ${R.dominionTiles(s, p)} of them toward Dominion. ${R.buildingsOf(s, p).length} building${R.buildingsOf(s, p).length === 1 ? '' : 's'}.${bloom ? ` Largest connected reef: ${bloom.size}.` : ''}`),
      f.abilities().map(a => h('p', null, h('b', null, `${a.name}. `), a.text)))),
    h('h3', null, 'Units'),
    h('div.steps', null, [0, 1, 2, 3, 4].map(i => { const d = stepUnit(pl.faction, i); return h('div', { class: i > pl.step ? 'locked' : '' }, unitView(d.id), h('small', null, i > pl.step ? h('span', null, 'Unlock: ', price(unlockCost(pl.faction, i)), ` +${STEPS[i].authority}`) : `${R.count(s, p, d.id)} of ${d.cap} on the board`)); })),
    shelf('Upgrades in play', pl.upgrades.map(c => cardView(c)), 'None yet.'),
    viewer === p ? shelf('Your Tactics', pl.hand.map(c => cardView(c, { free: true })), 'None in hand. Buy them from your shop.') : shelf('Tactics in hand', [], pl.hand.length ? `${pl.hand.length}, hidden.` : 'None.'),
    viewer === p ? shelf('Your relics', pl.relics.map(relicView), 'None. Search a ruin to find one.') : shelf('Relics', [], pl.relics.length ? `${pl.relics.length}, hidden.` : 'None.'),
    shelf('Shop', pl.shop.map(c => cardView(c)), 'Empty.')), { wide: true });
}
