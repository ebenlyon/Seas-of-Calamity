import { RULES, UNITS } from '../src/engine/data';
import * as R from '../src/engine/rules';
import type { State } from '../src/engine/types';

/** Things that must be true after every single event of a game. */
export function check(s: State): string | null {
  for (const h of s.hexes) {
    let all = 0;
    const mine: Record<number, number> = {};
    for (const u of s.units) if (u.hex === h.id) { all += R.weight(u); mine[u.owner] = (mine[u.owner] ?? 0) + R.weight(u); }
    if (all > RULES.hexCap) return `hex ${h.id} holds ${all} units`;
    if (Object.values(mine).some(n => n > RULES.hexCapPerFaction)) return `hex ${h.id} holds too many of one faction`;
    if (h.anemone && !h.coral) return `anemone without coral on ${h.id}`;
    if (h.coral && (h.ruin || h.tier > 3)) return `coral on a forbidden tile ${h.id}`;
    if (h.building !== null && h.tier > 2) return `building too deep on ${h.id}`;
  }
  for (const u of s.units) {
    const h = s.hexes[u.hex], d = UNITS[u.def];
    if (u.depth < 1 || u.depth > h.tier) return `${u.def} is inside the seafloor`;
    if (u.depth === 5 && d.range < 5) return `${u.def} is in the Abyss`;
    if (u.hp > d.hp) return `${u.def} has too much HP`;
    if (d.faction !== s.players[u.owner].faction) return `${u.def} belongs to the wrong player`;
  }
  for (const p of s.players) {
    for (const [r, n] of Object.entries(p.res)) if (n < 0) return `${p.faction} has ${n} ${r}`;
    for (const u of new Set(s.units.filter(x => x.owner === p.i).map(x => x.def))) if (R.supply(s, p.i, u) < 0) return `too many ${u}`;
    const cards = [...p.deck, ...p.shop, ...p.hand, ...p.upgrades];
    if (new Set(cards).size !== cards.length) return `${p.faction} has a card twice: ${cards}`;
    if (p.commands < 0) return `${p.faction} has ${p.commands} Commands`;
    if (p.relics.length > 12) return `${p.faction} hoards relics`;
  }
  const b = s.battle;
  if (b) for (const side of b.sides) {
    const ids = side.lanes.flatMap(l => l ?? []);
    if (new Set(ids).size !== ids.length) return 'a unit stands in two lanes';
    for (const id of ids) { const u = s.units.find(x => x.id === id); if (u && (u.owner !== side.p || u.hex !== b.at.hex || u.depth !== b.at.depth)) return `${u.def} fights from somewhere else`; }
    if (Object.values(side.pledge).some(n => n < 0)) return 'a pledge was spent twice';
  }
  return null;
}
