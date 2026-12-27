import { CARDS, RELICS, RES, RES_NAMES, RULES, UNITS } from './data';
import * as B from './battle';
import type { Game } from './game';
import { TIER_SHORT } from './map';
import * as R from './rules';
import type { Battle, Cost, HelpOption, PickOption, PlaceAnswer, Res, ResId, Side, Space, SpendOption, Unit } from './types';

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const other = (side: 0 | 1): 0 | 1 => (side ? 0 : 1);

/** Phases 3 and 4: what happens where two armies meet. */
export class Standoff {
  constructor(private g: Game) {}
  private get s() { return this.g.s; }

  /** Settle one shared space: attack or hold, withdraw, reinforce, pledge, then fight. */
  async settle(at: Space) {
    const s = this.s, g = this.g;
    s.standoff = at;
    await g.emit({ t: 'standoff', at });
    // The last side to enter decides first.
    const last = (p: number) => Math.max(...R.unitsAt(s, at, p).map(u => u.came));
    const sides = [...new Set(R.unitsAt(s, at).map(u => u.owner))].sort((a, b) => last(b) - last(a));
    let att = -1, def = -1;
    for (const p of sides) {
      if (!R.canFight(s, at, p)) continue;
      const foes = sides.filter(o => o !== p);
      const a = await g.ask<number | null>(p, { kind: 'attack', at, foes });
      if (a !== null && foes.includes(a)) { att = p; def = a; break; }
    }
    if (att < 0) g.log(null, `Nobody attacks in ${g.where(at)}, so nobody holds it.`);
    else {
      g.log(att, `${g.name(att)} attacks ${g.name(def)} in ${g.where(at)}.`);
      if (!(await this.withdraw(at, att, def)) && await this.slip(at, att, def)) await this.fight(at, att, def);
    }
    s.battle = null;
    s.standoff = null;
  }

  /** A defender that is still able to can leave without a fight. */
  private async withdraw(at: Space, att: number, def: number): Promise<boolean> {
    const s = this.s, g = this.g;
    if (!R.canWithdraw(s, at, def)) return false;
    const bite = g.pl(att).faction === 'current';
    const o = await g.pick(def, 'withdraw', `${g.name(att)} attacks. Withdraw?`, g.spaceOptions(R.retreatDests(s, at, def)), true,
      bite ? 'Leaving The Current costs 1 damage. It gives up the space without a battle.' : 'Leaving costs nothing, but gives up the space.');
    if (!o) return false;
    g.log(def, `${g.name(def)} withdraws.`);
    if (bite) { g.pl(att).round.wonStarted = true; await this.partingHit(at, def, att); }
    await this.leave(at, def, o.value);
    return true;
  }

  /** Velvet Shade may slip away. Returns false if nobody is left to fight. */
  private async slip(at: Space, att: number, def: number): Promise<boolean> {
    const s = this.s, g = this.g, foe = g.pl(def), velvet = R.unitsAt(s, at, def).find(u => u.def === 'velvet');
    if (velvet && !R.isUsed(foe, 'velvet')) {
      const dests = R.moveTargets(s, [velvet.id], 'drift').filter(t => t.steps === 1 && !R.enemiesAt(s, t, def).length);
      const o = await g.pick(def, 'slip', `${g.name(att)} attacks. Slip Velvet Shade away?`, g.spaceOptions(dests).map(d => ({ ...d, unit: velvet.id })), true);
      if (o) { foe.round.used.velvet = true; await g.relocate(def, [velvet.id], { hex: o.value.hex, depth: o.value.depth }, 'slip'); }
    }
    return R.unitsAt(s, at, def).length > 0 && R.canFight(s, at, att);
  }

  private async leave(at: Space, p: number, to: Space) {
    const units = R.unitsAt(this.s, at, p);
    for (const u of units) { u.wake = 1; u.statue = 0; }
    await this.g.relocate(p, units.map(u => u.id), { hex: to.hex, depth: to.depth }, 'retreat');
  }
  private async partingHit(at: Space, p: number, by: number) {
    const us = R.unitsAt(this.s, at, p);
    if (!us.length) return;
    const o = await this.g.pick(p, 'parting', 'Parting hit: which unit takes 1 damage?', this.g.kinds(us), false);
    await this.g.hurt(B.unitOf(this.s, o!.value)!, by);
  }

  // ---------------------------------------------------------- preparation

  private async fight(at: Space, att: number, def: number) {
    const s = this.s, g = this.g, n = B.laneCount(s, at);
    const b: Battle = s.battle = {
      at, sides: [B.newSide(att, n, 0), B.newSide(def, n, 0)], clash: 0, clashes: RULES.clashes, step: 'reinforce', turn: 0, open: false, winner: null,
    };
    await g.emit({ t: 'battle', what: 'start', side: null });
    for (const side of [0, 1] as const) await this.reinforce(b, side);
    if (!R.canFight(s, at, att) || !R.unitsAt(s, at, def).length) return;
    await this.pledge(b);
    for (const side of b.sides) side.nurse = R.unitsAt(s, at, side.p).some(u => u.def === 'slugnurse') ? 1 : 0;
    if (b.sides.some(x => R.unitsAt(s, at, x.p).length === 1)) b.clashes = 1;
    await this.clashes(b);
    await this.settleUp(b);
  }

  private async reinforce(b: Battle, side: 0 | 1) {
    const s = this.s, g = this.g, p = b.sides[side].p, pl = g.pl(p);
    b.turn = side;
    for (let guard = 0; guard < 8; guard++) {
      const paid = pl.commands > 0 ? R.helpOptions(s, b.at, p) : [];
      // Needle Volley joins fights just above or below it for free.
      const needles = R.helpOptions(s, b.at, p, true).filter(o => !paid.some(x => R.sameSpace(x.from, o.from)));
      const options: HelpOption[] = [...paid, ...needles];
      if (!options.length) return;
      const a = await g.ask<{ units: number[] } | null>(p, { kind: 'reinforce', at: b.at, options });
      const o = a && options.find(x => a.units?.every(id => x.units.includes(id)));
      if (!a || !o || !R.helpOk(s, o, a.units)) return;
      const lone = a.units.length === 1 && B.unitOf(s, a.units[0])!.def === 'needle' && o.from.hex === b.at.hex;
      if (!lone) pl.commands--;
      for (const id of a.units) B.unitOf(s, id)!.wake = 1;
      g.log(p, `${g.name(p)} brings reinforcements.`);
      await g.relocate(p, a.units, b.at, 'reinforce');
      await g.emit({ t: 'battle', what: 'reinforce', side });
    }
  }

  private async pledge(b: Battle) {
    const s = this.s, g = this.g;
    b.step = 'pledge';
    const peeks = (side: 0 | 1) => {
      const pl = g.pl(b.sides[side].p);
      return pl.faction === 'lantern' && !R.isUsed(pl, 'cuttle') && s.units.some(u => u.def === 'cuttle' && u.owner === pl.i && !R.outOfDepth(s, u) && R.onFloor(s, u) && R.isReefTile(s.hexes[u.hex]));
    };
    const order: (0 | 1)[] = peeks(0) ? [1, 0] : [0, 1], got: Res[] = [];
    for (const side of order) {
      const p = b.sides[side].p, pl = g.pl(p), max = Math.min(B.pledgeMax(s, b.at, p), R.total(pl.res)), out: Res = { seaweed: 0, coral: 0, rock: 0, gold: 0 };
      b.turn = side;
      const seen = got[other(side)] && peeks(side) ? got[other(side)] : null;
      if (seen) { pl.round.used.cuttle = true; g.log(p, `Veiled Cuttle looks at ${g.name(b.sides[other(side)].p)}'s pledge.`); }
      if (max > 0) {
        const a = await g.ask<Cost | null>(p, { kind: 'pledge', at: b.at, max, seen });
        let left = max;
        for (const r of RES) { const n = Math.max(0, Math.min(left, pl.res[r], Math.floor(Number(a?.[r]) || 0))); out[r] = n; left -= n; }
      }
      got[side] = out;
    }
    for (const side of [0, 1] as const) {
      b.sides[side].pledge = got[side];
      g.pay(b.sides[side].p, got[side]);
      const list = RES.filter(r => got[side][r]).map(r => `${got[side][r]} ${RES_NAMES[r]}`).join(', ');
      g.log(b.sides[side].p, `${g.name(b.sides[side].p)} pledged ${list || 'nothing'}.`);
    }
    b.open = true;
    await g.emit({ t: 'battle', what: 'pledge', side: null });
  }

  // -------------------------------------------------------------- clashes

  private async clashes(b: Battle) {
    const s = this.s, g = this.g;
    while (b.winner === null && b.clash < b.clashes) {
      b.clash++;
      for (const x of b.sides) {
        const n = x.lanes.length;
        Object.assign(x, { atk: Array(n).fill(0), def: Array(n).fill(0), shield: Array(n).fill(0), still: Array(n).fill(false), tokens: [], placed: false });
      }
      await g.emit({ t: 'battle', what: 'clash', side: null });
      await this.place(b);
      for (const side of [0, 1] as const) b.sides[side].tokens = B.tokensFor(s, b, side);
      await this.spend(b);
      await this.strike(b);
      const left = b.sides.map(x => R.unitsAt(s, b.at, x.p).length);
      if (!left[0] || !left[1]) { b.winner = left[0] ? 0 : left[1] ? 1 : null; b.step = 'done'; return; }
      if (b.clash >= b.clashes) break;
      b.step = 'leave';
      for (const side of [1, 0] as const) {
        const p = b.sides[side].p, dests = R.retreatDests(s, b.at, p);
        b.turn = side;
        if (!dests.length) continue;
        if (await g.ask<boolean>(p, { kind: 'leave', dests })) {
          g.log(p, `${g.name(p)} breaks off.`);
          b.winner = other(side);
          break;
        }
      }
    }
    if (b.winner === null) b.winner = b.sides[0].dealt > b.sides[1].dealt ? 0 : 1;
    b.step = 'done';
  }

  /** Take turns filling empty lanes, defender first. A side may stop once it has somebody in a lane. */
  private async place(b: Battle) {
    const s = this.s, g = this.g;
    b.step = 'place';
    let side: 0 | 1 = 1;
    while (b.sides.some(x => !x.placed)) {
      const me: Side = b.sides[side], spare = B.reserve(s, b, side), empty = me.lanes.map((l, i) => (l ? -1 : i)).filter(i => i >= 0);
      b.turn = side;
      if (!me.placed && (!spare.length || !empty.length)) me.placed = true;
      if (!me.placed) {
        const optional = me.lanes.some(l => l);
        let a = await g.ask<PlaceAnswer | null>(me.p, { kind: 'place', optional });
        const us = (a?.units ?? []).map(id => spare.find(u => u.id === id)!);
        const ok = a && empty.includes(a.lane) && us.length > 0 && us.every(Boolean) && new Set(a.units).size === us.length &&
          (us.length === 1 || (us.length <= 3 && us.every(B.schools)));
        if (!ok) a = optional ? null : { lane: empty[0], units: [spare[0].id] };
        if (!a) me.placed = true;
        else { me.lanes[a.lane] = a.units; await g.emit({ t: 'battle', what: 'place', side }); }
      }
      side = other(side);
    }
    // False light: Midnight Lantern swaps two enemy lanes, once per battle.
    for (const k of [0, 1] as const) {
      const me = b.sides[k], foe = b.sides[other(k)];
      if (g.pl(me.p).faction !== 'lantern' || me.falseLight) continue;
      const opts: PickOption[] = [];
      for (let i = 0; i < foe.lanes.length; i++) for (let j = i + 1; j < foe.lanes.length; j++) if (foe.lanes[i] || foe.lanes[j]) opts.push({ label: `Swap ${laneName(i, foe.lanes.length)} and ${laneName(j, foe.lanes.length)}`, value: [i, j] });
      if (opts.length && b.clashes > 0 && foe.lanes.filter(Boolean).length + me.lanes.filter(Boolean).length > 2) {
        b.turn = k;
        const o = await g.pick(me.p, 'falselight', 'False light: swap two enemy lanes?', opts, true, 'Once per battle.');
        if (o) {
          me.falseLight = true;
          const [i, j] = o.value;
          [foe.lanes[i], foe.lanes[j]] = [foe.lanes[j], foe.lanes[i]];
          g.log(me.p, 'False light: two enemy lanes swap places.');
          await g.emit({ t: 'battle', what: 'swap', side: other(k) });
        }
      }
    }
  }

  /** Take turns using one thing or passing, defender first, until both pass. */
  private async spend(b: Battle) {
    const g = this.g;
    b.step = 'spend';
    const done = [false, false];
    let side: 0 | 1 = 1;
    for (let guard = 0; guard < 60 && !(done[0] && done[1]); guard++, side = other(side)) {
      if (done[side]) continue;
      const options = B.spendOptions(this.s, b, side);
      if (!options.length) { done[side] = true; continue; }
      b.turn = side;
      const i = await g.ask<number | null>(b.sides[side].p, { kind: 'spend', options });
      if (i === null || !options[i]) { done[side] = true; continue; }
      await this.use(b, side, options[i]);
      // A new play gives the other side a chance to answer.
      done[other(side)] = false;
    }
  }

  private async use(b: Battle, side: 0 | 1, o: SpendOption) {
    const g = this.g, me = b.sides[side], foe = b.sides[other(side)], pl = g.pl(me.p), at = laneName(o.lane, me.lanes.length);
    const say = (t: string) => g.log(me.p, `${g.name(me.p)}: ${t}`);
    const token = me.tokens.find(t => t.id === o.id && t.lane === null);
    let swapped = false;
    if (token) token.lane = o.lane;
    else if (o.id === 'rock') { me.pledge.rock--; me.atk[o.lane] += 2; say(`volcanic rock, +2 Attack in the ${at} lane.`); }
    else if (o.id === 'coral') { me.pledge.coral--; me.def[o.lane]++; say(`coral, +1 Defense in the ${at} lane.`); }
    else if (o.id === 'gold') {
      const [i, j] = [o.lane, o.lane2!];
      me.pledge.gold--;
      [me.lanes[i], me.lanes[j]] = [me.lanes[j], me.lanes[i]];
      say(`gold, swapping the ${laneName(i, me.lanes.length)} and ${laneName(j, me.lanes.length)} lanes.`);
      swapped = true;
    } else if (o.id.startsWith('relic:')) {
      const relic = o.id.slice(6);
      await g.spend(me.p, relic);
      if (relic === 'shield') me.shield[o.lane] += 2;
      else {
        const n = Math.ceil(g.die(6) / 2);
        me[relic === 'halberd' ? 'atk' : 'def'][o.lane] += n;
        say(`${RELICS[relic].name}, +${n} ${relic === 'halberd' ? 'Attack' : 'Defense'} in the ${at} lane.`);
      }
    } else if (o.id.startsWith('card:')) {
      const card = o.id.slice(5);
      pl.hand.splice(pl.hand.indexOf(card), 1);
      pl.deck.push(card);
      pl.round.tactics++;
      say(`${CARDS[card].name}.`);
      if (card === 'lunge') me.atk[o.lane] += 2;
      if (card === 'undertow') foe.still[o.lane] = true;
      if (card === 'baitball') me.def = me.def.map(n => n + 1);
      if (card === 'dim') {
        const x = await g.pick(me.p, 'dim', 'Dim the Light: put out which resource?', RES.filter(r => foe.pledge[r]).map(r => ({ label: cap(RES_NAMES[r]), value: r })), false);
        foe.pledge[x!.value as ResId]--;
      }
      await g.emit({ t: 'card', p: me.p, card });
    }
    await g.emit({ t: 'battle', what: swapped ? 'swap' : 'spend', side });
  }

  /** Speed 3, then 2, then 1. Equal speeds strike together. */
  private async strike(b: Battle) {
    const s = this.s, g = this.g;
    b.step = 'strike';
    for (const speed of [3, 2, 1]) {
      const hits: { side: 0 | 1; lane: number; to: number; n: number; units: number[] }[] = [];
      for (const side of [1, 0] as const) for (let lane = 0; lane < b.sides[side].lanes.length; lane++) {
        const f = B.fighter(s, b, side, lane);
        if (!f || !f.strikes || f.speed !== speed) continue;
        const foe = other(side), facing = B.fighter(s, b, foe, lane), units = f.units.map(u => u.id);
        if (facing) { hits.push({ side, lane, to: lane, n: Math.max(0, f.atk - facing.def), units }); continue; }
        const targets = B.flankTargets(s, b, foe);
        if (!targets.length) continue;
        b.turn = side;
        const o = await g.pick(b.sides[side].p, 'flank', `${UNITS[f.units[0].def].name} flanks. Hit which lane?`, targets.map(i => {
          const x = B.fighter(s, b, foe, i)!;
          return { label: `${cap(laneName(i, b.sides[foe].lanes.length))}: ${UNITS[x.units[0].def].name}`, desc: `${x.hp} HP left`, value: i };
        }), false, 'Flanking deals 1 damage and ignores Defense.');
        hits.push({ side, lane, to: o!.value, n: 1, units });
      }
      if (!hits.length) continue;
      await g.emit({ t: 'strike', speed, hits: hits.map(x => ({ from: x.side, to: x.to, units: x.units, target: b.sides[other(x.side)].lanes[x.to]![0], n: x.n })) });
      // Everyone at this speed strikes at once, so add up first and remove units after.
      for (const side of [0, 1] as const) for (let lane = 0; lane < b.sides[side].lanes.length; lane++) {
        let n = hits.filter(x => x.side !== side && x.to === lane).reduce((t, x) => t + x.n, 0);
        const me = b.sides[side];
        if (!n) continue;
        const soak = Math.min(n, me.shield[lane]);
        me.shield[lane] -= soak;
        n -= soak;
        if (n && me.nurse) { me.nurse--; n--; }
        await this.damage(b, side, lane, n);
      }
    }
  }

  private async damage(b: Battle, side: 0 | 1, lane: number, n: number) {
    const s = this.s, g = this.g, me = b.sides[side], foe = b.sides[other(side)], pl = g.pl(me.p);
    for (; n > 0 && me.lanes[lane]; n--) {
      const us = me.lanes[lane]!.map(id => B.unitOf(s, id)!), u = g.softest(us);
      if (u.def === 'reaver' && u.depth === 4 && !R.isUsed(pl, 'reaver')) { pl.round.used.reaver = true; g.log(me.p, 'Goblin Reaver shrugs off the hit.'); continue; }
      foe.dealt++;
      await g.hurt(u, foe.p);
      const left = me.lanes[lane]!.filter(id => B.unitOf(s, id));
      me.lanes[lane] = left.length ? left : null;
    }
  }

  // ----------------------------------------------------------- aftermath

  private async settleUp(b: Battle) {
    const s = this.s, g = this.g;
    for (const x of b.sides) for (const u of R.unitsAt(s, b.at, x.p)) { u.statue = 0; if (!u.wake) u.wake = 1; }
    b.sides.forEach(x => { x.lanes = x.lanes.map(() => null); });
    await g.emit({ t: 'battle', what: 'end', side: b.winner as 0 | 1 | null });
    if (b.winner === null) { g.log(null, 'Nobody is left standing.'); return; }
    const w = b.sides[b.winner], l = b.sides[1 - b.winner], pl = g.pl(w.p);
    g.log(w.p, `${g.name(w.p)} wins the battle.`);
    const winners = R.unitsAt(s, b.at, w.p).map(u => u.id), losers = R.unitsAt(s, b.at, l.p).map(u => u.id);
    if (losers.length) await this.flee(b.at, l, w.p);
    await this.spoils(b.at, w.p, l.p, winners, losers);
    if (b.winner !== 0) return;
    pl.round.wonStarted = true;
    if (pl.faction === 'current' && !pl.redWater[b.at.depth]) {
      pl.redWater[b.at.depth] = true;
      await g.score(w.p, RULES.redWater, 'Red Water');
    }
    g.lastFight = { units: winners, owner: w.p };
    if (pl.hand.includes('cutrun') && pl.round.tactics < RULES.maxTactics) {
      const ids = winners.filter(id => B.unitOf(s, id));
      if (ids.length && R.moveTargets(s, ids, 'dash').length) {
        const o = await g.pick(w.p, 'cutrun', 'Play Cut and Run?', [{ label: 'Play Cut and Run', desc: CARDS.cutrun.text, value: true, card: 'cutrun' }], true);
        if (o) { pl.round.tactics++; pl.hand.splice(pl.hand.indexOf('cutrun'), 1); await g.playTactic(w.p, 'cutrun'); }
      }
    }
    if (R.has(pl, 'secondbite') && !R.isUsed(pl, 'secondbite')) {
      const ids = winners.filter(id => B.unitOf(s, id));
      if (ids.length && await g.orderMove(w.p, 'drift', 'Second Bite: swim 1 hex, even into another fight', { from: ids })) pl.round.used.secondbite = true;
    }
  }

  /** The beaten side takes a parting hit and flees, or is trapped. */
  private async flee(at: Space, l: Side, by: number) {
    const s = this.s, g = this.g, p = l.p, dests = R.retreatDests(s, at, p);
    if (!dests.length) {
      g.log(p, `${g.name(p)} is trapped.`);
      for (const u of R.unitsAt(s, at, p)) await g.hurt(u, by);
      for (const u of R.unitsAt(s, at, p)) { u.wake = 1; await g.relocate(p, [u.id], R.washUp(s, u), 'retreat'); }
      return;
    }
    if (l.pledge.seaweed) g.log(p, 'Kelp cover hides the retreat.');
    else await this.partingHit(at, p, by);
    if (!R.unitsAt(s, at, p).length) return;
    const again = R.retreatDests(s, at, p);
    const o = await g.pick(p, 'retreat', 'Where do your units flee to?', g.spaceOptions(again.length ? again : dests), false);
    await this.leave(at, p, o!.value);
  }

  private async spoils(at: Space, w: number, l: number, winners: number[], losers: number[]) {
    const s = this.s, g = this.g, pl = g.pl(w), won = winners.map(id => B.unitOf(s, id)).filter(Boolean) as Unit[];
    if ((at.depth === 3 || at.depth === 4) && !pl.round.plunder && R.total(g.pl(l).res)) { pl.round.plunder = true; await g.steal(w, l, 'Plunder'); }
    if (won.some(u => u.def === 'hammerhead') && !R.isUsed(pl, 'hammerhead') && R.total(g.pl(l).res)) { pl.round.used.hammerhead = true; await g.steal(w, l, 'Hammerhead Raider'); }
    if (!won.some(u => u.def === 'kraken')) return;
    const alive = losers.map(id => B.unitOf(s, id)).filter(Boolean) as Unit[], from = alive[0];
    if (!from || !alive.every(u => R.sameSpace(u, from))) return;
    const to = { hex: from.hex, depth: from.depth }, tier = s.hexes[to.hex].tier, opts: PickOption[] = [];
    if (to.depth > 1) opts.push({ label: 'Drag them up', desc: `To ${TIER_SHORT[to.depth - 1]} depth`, value: to.depth - 1, hex: to.hex, depth: to.depth - 1 });
    if (to.depth < tier && (to.depth + 1 < 5 || alive.every(u => R.rangeOf(s, u) >= 5))) opts.push({ label: 'Drag them down', desc: `To ${TIER_SHORT[to.depth + 1]} depth`, value: to.depth + 1, hex: to.hex, depth: to.depth + 1 });
    const d = await g.pick(w, 'drag', 'Kraken-Breaker drags the losers', opts, true);
    if (d) await g.relocate(l, alive.map(u => u.id), { hex: to.hex, depth: d.value }, 'drag');
  }
}

export const laneName = (i: number, n: number) => (n === 2 ? ['left', 'right'] : ['left', 'middle', 'right'])[i];
