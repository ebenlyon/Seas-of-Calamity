import { CACHES, FACTIONS, FACTION_IDS, ORDER_LIMIT, ORDER_NAMES, ORDER_TEXT, RULES, STEPS } from '../engine/data';
import { TIER_NAMES } from '../engine/map';
import type { OrderKind } from '../engine/types';
import { DEPTH_COLORS } from '../view/board';
import { art } from './art';
import { orderView, tint } from './cards';
import { h } from './dom';
import { TIER_RULES } from './hud';
import { icon, price } from './icons';
import { modal, tabs } from './modal';

const p = (...t: any[]) => h('p', null, t);
const li = (name: string, ...t: any[]) => h('li', null, h('b', null, `${name}. `), t);

const start = () => [
  p(`Four drowned powers want the same ocean. The first to reach ${RULES.winAt} Authority at the end of a round wins, and if several do, the highest total takes it.`),
  h('h3', null, 'A round'),
  h('ol.long', null,
    li('Tide', `Loot up to ${RULES.lootBase} tiles you hold, plus 1 for each building after your first, up to ${RULES.lootMax}. If you hold a ruin, mark it to search it.`),
    li('Develop', 'Unlock your next unit, build, trade, and buy from your faction shop.'),
    li('Plan', 'Choose three secret orders, against the clock.'),
    li('Resolve', 'Everyone reveals order 1 and takes it in turn. Then order 2, then order 3.'),
    li('End', 'Open caches, finish searches and score.')),
  h('h3', null, 'The four orders'),
  h('div.list', null, (Object.keys(ORDER_NAMES) as OrderKind[]).map(k => h('div.row', null, orderView(k), h('span.grow', null, ORDER_TEXT[k], h('small', null, `You have ${ORDER_LIMIT[k]} each round.`))))),
  p('If an order turns out to be impossible, your units in one space may swim 1 hex instead.'),
];
const sea = () => [
  p('The seafloor steps down toward the middle, and the water above it is playable. A space is one hex at one depth, so a Twilight hex has four: its floor, and three depths of open water above it.'),
  h('ul.long', null,
    li('On the floor', 'units loot, hold the tile, build and search ruins.'),
    li('In open water', 'units can only move and fight. Colored rings mark units that are hovering.'),
    li('Swimming', 'a Move takes your units in one space 1 hex, rising or sinking 1 level on the way if you like. They can also stay in the hex and change up to 2 levels.'),
    li('Home tier', 'a Move that starts at a unit’s home depth can go 2 hexes. A group goes at the pace of its slowest member.'),
    li('Holding', 'your units are on the floor of a tile and no enemy piece is. Enemies hovering above don’t stop you.'),
    li('Crowding', `a hex holds ${RULES.hexCap} units, ${RULES.hexCapPerFaction} from one faction, counting every depth.`),
    li('Out of Depth', 'a unit pulled below its range can’t attack, loot or hold anything, but it can swim back up.')),
  h('h3', null, 'The five tiers'),
  h('div.list', null, [1, 2, 3, 4, 5].map(d => h('div.row', null, h('span.num', { style: { '--d': DEPTH_COLORS[d] } }, d), h('span.grow', null, h('b', null, TIER_NAMES[d]), h('small', null, TIER_RULES[d]))))),
];
const fight = () => [
  p('Battles happen between units in the same space. You can swim past an enemy at another depth without fighting.'),
  h('ol.long', null,
    li('Roll', 'the attacker adds a three-sided die to its total Attack, and the defender adds one to its total Defense.'),
    li('Compare', 'the higher total wins.'),
    li('Damage', 'the winner deals its strength minus the loser’s Defense, at least 1 and never more than 1 per unit on either side. The loser deals 1 back. A tie is 1 each.')),
  h('div.keys', null, h('span', null, icon('attack'), 'Attack'), h('span', null, icon('defense'), 'Defense'), h('span', null, icon('hp'), 'Hit points')),
  h('h3', null, 'Why fight in the middle?'),
  h('ul.long', null,
    li('Ruins', 'all four are in the Sunlight Zone. Hold a marked one until the round ends, then see 3 random relics and keep 1.'),
    li('Sunken caches', `every Twilight tile hides one: ${CACHES.riches.text}, ${CACHES.card.text}, or ${CACHES.omen.text}.`),
    li('Dominion', `at the end of each round, whoever holds the most Sunlight, ruin and Twilight tiles gains 1 Authority. It takes at least ${RULES.dominionMin}, and a tie gives nothing.`),
    li('Plunder', 'your first win each round at Sunlight or Twilight depth takes 1 resource from the loser.'),
    li('Trophies', 'removing a Twilight unit or shop unit gives 1 Authority, and a step 4 unit gives 2. Clearing an unguarded building gives 1.')),
];
const grow = () => [
  p('You begin with one Starter unit that swims only at Shallows depth. It can cross the whole map at the surface.'),
  h('div.list', null, STEPS.slice(1).map((s, i) => h('div.row', null, h('span.num', { style: { '--d': DEPTH_COLORS[Math.min(5, i + 2)] } }, i + 1), h('span.grow', null, h('b', null, ['Reef unit', 'Sunlight unit', 'Twilight unit', 'Abyss unit'][i]), h('small', null, `Gives ${s.authority} Authority, and the first one arrives free.`)), price(s.cost)))),
  p('You can unlock one step each round. After that, Recruit brings more of any unit you have unlocked. Swarming Tidepool’s last step is The Great Shoal, which costs 3 seaweed, 3 coral and 1 gold.'),
  h('h3', null, 'Your faction shop'),
  p(`Each leader has its own deck of 12 cards. ${RULES.shopSize} are faceup at a time. Buy 1 card a round, or 2 while you hold a reef tile. Pay 1 gold to swap all of them.`),
  h('ul.long', null, li('Creatures', 'arrive at one of your buildings once you have unlocked their step.'), li('Upgrades', 'last for the whole game.'), li('Tactics', `go to your hand. Tuck up to ${RULES.maxTactics} under your orders when you plan.`)),
  p(`At the end of a round you keep at most ${RULES.keepResources} resources and ${RULES.keepRelics} relics.`),
];
const powers = () => FACTION_IDS.map(f => { const d = FACTIONS[f]; return h('section.power', { style: tint(f) }, art('leader', f, 180, 180), h('div', null, h('h3', null, d.name), h('p.sub', null, `${d.leader}, ${d.title}`), p(`${d.style}. Scores mainly by ${d.scoring.toLowerCase()}.`), d.abilities().map(a => p(h('b', null, `${a.name}. `), a.text)))); });

export const openHelp = () => modal('How to play', tabs([['The basics', start], ['The sea', sea], ['Fighting', fight], ['Growing', grow], ['The four powers', powers]]), { wide: true });
