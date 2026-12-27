import { CACHES, COMMANDS, FACTIONS, FACTION_IDS, PLEDGES, RES, RES_NAMES, ROLES, RULES, STEPS } from '../engine/data';
import { TIER_NAMES } from '../engine/map';
import type { Role } from '../engine/types';
import { DEPTH_COLORS } from '../view/board';
import { art } from './art';
import { tint } from './cards';
import { h } from './dom';
import { TIER_RULES } from './hud';
import { icon, price } from './icons';
import { modal, tabs } from './modal';

const p = (...t: any[]) => h('p', null, t);
const li = (name: string, ...t: any[]) => h('li', null, h('b', null, `${name}. `), t.map((x, i) => (i || typeof x !== 'string' ? x : x[0].toUpperCase() + x.slice(1))));

const start = () => [
  p(`Four drowned powers want the same ocean. The first to reach ${RULES.winAt} Authority at the end of a round wins, and if several do, the highest total takes it.`),
  h('h3', null, 'A round'),
  h('ol.long', null,
    li('Tide', `Loot up to ${RULES.lootBase} tiles you hold, plus 1 for each building after your first, up to ${RULES.lootMax}. If you hold a ruin, mark it to search it.`),
    li('Develop', 'Recruit once for free, unlock your next unit, build, trade, and buy from your faction shop.'),
    li('Maneuver', `Everyone has ${RULES.commands} Commands. In turn, each player gives one, in full view, until all have passed or run out.`),
    li('Standoff', 'Spaces shared by two or more powers are settled one at a time, with a battle or a withdrawal.'),
    li('End', 'Open caches, finish searches and score.')),
  h('h3', null, 'Commands'),
  h('div.list', null, (['move', 'brace', 'clear', 'pass'] as const).map(k => h('div.row', null, icon(k === 'pass' ? 'tide' : k), h('span.grow', null, h('b', null, COMMANDS[k].name), h('small', null, COMMANDS[k].text))))),
  h('ul.long', null,
    li('Fresh and spent', 'each group can act once a round. Units that join a spent group are spent too. Everyone is fresh again next round.'),
    li('Free abilities', 'relics, Tactics, the Current slide and your faction powers don’t use a Command. Use as many as you like before giving one.'),
    li('One more', 'once a round, when you have none left, 1 gold buys another Command.'),
    li('Tide marker', 'the first player to pass or run out takes it, and chooses the order battles are settled in.')),
];
const sea = () => [
  p('The seafloor steps down toward the middle, and the water above it is playable. A space is one hex at one depth, so a Twilight hex has four: its floor, and three depths of open water above it.'),
  h('ul.long', null,
    li('On the floor', 'units loot, hold the tile, build and search ruins.'),
    li('In open water', 'units can only move and fight. Colored rings mark units that are hovering.'),
    li('Swimming', `a Move takes a group up to ${RULES.pace} hexes, rising or sinking up to 1 level with each one. They can also stay in the hex and change up to 2 levels.`),
    li('Home depth', `a Move that starts at a unit’s home depth can go ${RULES.homePace} hexes. A group goes at the pace of its slowest member.`),
    li('Interception', 'a group that swims into enemies has to stop there. Only groups made up of Scouts can swim on.'),
    li('Holding', 'your units are on the floor of a tile and no enemy unit or building is. Enemies hovering above don’t stop you.'),
    li('Crowding', `a hex holds ${RULES.hexCap} units, ${RULES.hexCapPerFaction} from one faction, counting every depth.`),
    li('Out of Depth', 'a unit pulled below its range can’t attack, loot or hold anything, but it can swim back up.')),
  h('h3', null, 'The five tiers'),
  h('div.list', null, [1, 2, 3, 4, 5].map(d => h('div.row', null, h('span.num', { style: { '--d': DEPTH_COLORS[d] } }, d), h('span.grow', null, h('b', null, TIER_NAMES[d]), h('small', null, TIER_RULES[d]))))),
];
const fight = () => [
  p('In the Standoff phase, wherever enemies share a space, the last side to arrive chooses first whether to attack. You can hover over or under an enemy without fighting.'),
  h('ol.long', null,
    li('Withdraw', 'a defender that is still fresh can leave for free: 1 hex toward home, to a hex without enemies.'),
    li('Reinforce', `each Command you kept brings up to ${RULES.helpers} fresh units from right next to the battle.`),
    li('Pledge', `both sides secretly choose up to ${RULES.pledge} resources to spend on the battle, then reveal them together.`),
    li('Fight', `up to ${RULES.clashes} clashes. If a side has only one unit, there is just one.`)),
  h('h3', null, 'A clash'),
  h('ol.long', null,
    li('Place', `take turns putting one fighter in an empty lane, defender first. There are ${RULES.lanes} lanes, or ${RULES.crampedLanes} on a Shallows tile. The rest wait in reserve.`),
    li('Spend', 'take turns using pledges, bonuses, relics and Tactics on your lanes.'),
    li('Strike', 'speed 3 strikes first, then 2, then 1. Each fighter deals its Attack minus the Defense of the one it faces. No dice.'),
    li('Flank', 'a fighter with nobody in front of it hits any lane for 1 damage and ignores Defense. Guardians must be hit first.'),
    li('Stay or go', 'either side can break off. After the last clash, whoever dealt more damage wins, and the defender wins ties.')),
  p('The loser retreats and takes 1 parting hit. With nowhere to go, every unit takes 1 damage, and whoever is left washes up at home.'),
  h('div.keys', null, h('span', null, icon('attack'), 'Attack'), h('span', null, icon('defense'), 'Defense'), h('span', null, icon('hp'), 'Hit points'), h('span', null, icon('speed'), 'Speed')),
  h('h3', null, 'What a pledge does'),
  h('div.list', null, RES.map(r => h('div.row', null, icon(r), h('span.grow', null, h('b', null, `${PLEDGES[r].name}, 1 ${RES_NAMES[r]}`), h('small', null, PLEDGES[r].text))))),
  h('h3', null, 'Unit roles'),
  h('div.list', null, (Object.keys(ROLES) as Role[]).map(k => h('div.row', null, h('span.role-tag', null, icon('speed'), ROLES[k].speed), h('span.grow', null, h('b', null, ROLES[k].name), h('small', null, ROLES[k].text))))),
  h('h3', null, 'Why fight in the middle?'),
  h('ul.long', null,
    li('Ruins', 'all four are in the Sunlight Zone. Hold a marked one until the round ends, then see 3 random relics and keep 1.'),
    li('Sunken caches', `every Twilight tile hides one: ${CACHES.riches.text}, ${CACHES.card.text}, or ${CACHES.omen.text}.`),
    li('Dominion', `at the end of each round, whoever holds the most Sunlight, ruin and Twilight tiles gains 1 Authority. Twilight tiles count ${RULES.dominionTwilight}. It takes at least ${RULES.dominionMin}, and a tie gives nothing.`),
    li('Plunder', 'your first win each round at Sunlight or Twilight depth takes 1 resource from the loser.'),
    li('Trophies', 'removing a Twilight unit or shop unit gives 1 Authority, and a step 4 unit gives 2. Clearing an unguarded enemy piece gives 1.')),
];
const grow = () => [
  p('You begin with one Starter unit that swims only at Shallows depth. It can cross the whole map at the surface.'),
  h('div.list', null, STEPS.slice(1).map((s, i) => h('div.row', null, h('span.num', { style: { '--d': DEPTH_COLORS[Math.min(5, i + 2)] } }, i + 1), h('span.grow', null, h('b', null, ['Reef unit', 'Sunlight unit', 'Twilight unit', 'Abyss unit'][i]), h('small', null, `Gives ${s.authority} Authority, and the first one arrives free.`)), price(s.cost)))),
  p('You can unlock one step each round. Recruit brings 1 unit you have unlocked to each of your buildings. The first Recruit each round is free, and a second costs 2 seaweed. Swarming Tidepool’s last step is The Great Shoal, which costs 3 seaweed, 3 coral and 1 gold.'),
  h('h3', null, 'Your faction shop'),
  p(`Each leader has its own deck of 12 cards. ${RULES.shopSize} are faceup at a time. Buy 1 card a round, or 2 while you hold a reef tile. Pay 1 gold to swap all of them.`),
  h('ul.long', null, li('Creatures', 'arrive at one of your buildings once you have unlocked their step.'), li('Upgrades', 'last for the whole game.'), li('Tactics', `go to your hand. Play up to ${RULES.maxTactics} a round, on your turn or in a battle, as the card says.`)),
  p(`At the end of a round you keep at most ${RULES.keepResources} resources and ${RULES.keepRelics} relics.`),
];
const powers = () => FACTION_IDS.map(f => { const d = FACTIONS[f]; return h('section.power', { style: tint(f) }, art('leader', f, 180, 180), h('div', null, h('h3', null, d.name), h('p.sub', null, `${d.leader}, ${d.title}`), p(`${d.style}. Scores mainly by ${d.scoring.toLowerCase()}.`), d.abilities().map(a => p(h('b', null, `${a.name}. `), a.text)))); });

export const openHelp = () => modal('How to play', tabs([['The basics', start], ['The sea', sea], ['Fighting', fight], ['Growing', grow], ['The four powers', powers]]), { wide: true });
