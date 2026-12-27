import {
  CACHES, CARDS, FACTIONS, ORDER_LIMIT, ORDER_NAMES, RELICS, RES, RES_NAMES, RULES, UNITS,
  cardsOf, starterOf, stepUnit, unlockCost,
} from './data';
import { buildMap, TIER_NAMES, TIER_SHORT } from './map';
import * as R from './rules';
import type {
  Agent, BattleOption, BattleReport, CacheKind, Cost, DevAction, FactionId, GameEvent, MoveAnswer, MoveMode,
  OrderKind, Phase, PickOption, PlanAnswer, Player, RecruitAnswer, Request, ResId, RoundFlags, Space, State, Unit,
} from './types';

export interface Seat { faction: FactionId; name: string }

const freshRound = (): RoundFlags => ({
  used: {}, wonStarted: false, plunder: false, lunge: false, undertow: false, regrow: 0, bought: 0,
});
const costText = (c: Cost) => RES.filter(r => c[r]).map(r => `${c[r]} ${RES_NAMES[r]}`).join(', ');
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Thrown to unwind a game that the interface has abandoned. */
export class GameStopped extends Error {}

export function newState(seats: Seat[], seed: number): State {
  const corners = seats.length === 2 ? [0, 2] : [0, 1, 2, 3].slice(0, seats.length);
  const s: State = {
    seed, rng: seed >>> 0, round: 0, phase: 'setup', slot: 0, initiative: 0,
    hexes: buildMap(), units: [], relicDeck: [], ambushes: [], nextUnit: 1, nextGroup: 1, winners: null, log: [],
    players: seats.map((seat, i): Player => ({
      i, faction: seat.faction, name: seat.name, corner: corners[i],
      res: { seaweed: 0, coral: 0, rock: 0, gold: 0 }, authority: 0, step: 0,
      relics: [], hand: [], upgrades: [], deck: [], shop: [], glow: 0,
      redWater: [false, false, false, false, false, false], growth: [false, false, false, false],
      breath: true, orders: [], round: freshRound(), tally: {},
    })),
  };
  return s;
}

export class Game {
  s: State;
  agents: Agent[];
  /** The interface awaits this to pace its animations. */
  onEvent: (e: GameEvent, s: State) => void | Promise<void> = () => {};
  /** Every answer, in order. Seed + answers rebuilds the whole game. */
  answers: any[] = [];
  onAnswer: () => void = () => {};
  private replay: any[] = [];
  private lastFight: { units: number[]; owner: number } | null = null;
  stopped = false;

  constructor(seats: Seat[], agents: Agent[], seed: number, replay: any[] = []) {
    this.s = newState(seats, seed);
    this.agents = agents;
    this.replay = replay;
  }

  // ------------------------------------------------------------- plumbing

  get replaying() { return this.replay.length > this.answers.length; }

  private async ask<T>(p: number, req: Request): Promise<T> {
    if (this.stopped) throw new GameStopped();
    let a: any;
    if (this.answers.length < this.replay.length) a = this.replay[this.answers.length];
    else {
      a = await this.agents[p].decide(req, this.s, p);
      if (this.stopped) throw new GameStopped();
      a = a === undefined ? null : JSON.parse(JSON.stringify(a));
    }
    this.answers.push(a);
    if (!this.replaying) this.onAnswer();
    return a as T;
  }

  private async pick(p: number, tag: string, title: string, options: PickOption[], optional: boolean, note?: string): Promise<PickOption | null> {
    if (!options.length) return null;
    if (options.length === 1 && !optional) return options[0];
    const i = await this.ask<number | null>(p, { kind: 'pick', tag, title, note, options, optional });
    if (i === null || !options[i]) return optional ? null : options[0];
    return options[i];
  }

  private async emit(e: GameEvent) {
    if (this.stopped) throw new GameStopped();
    if (!this.replaying) await this.onEvent(e, this.s);
  }

  private rand(): number {
    // mulberry32
    let t = (this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private die(n: number) { return 1 + Math.floor(this.rand() * n); }
  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  private log(p: number | null, text: string) { this.s.log.push({ round: this.s.round, p, text }); }
  private pl(p: number) { return this.s.players[p]; }
  private name(p: number) { return FACTIONS[this.pl(p).faction].name; }
  private unit(id: number) { return this.s.units.find(u => u.id === id); }
  private where(sp: Space) {
    const t = this.s.hexes[sp.hex].tier;
    return sp.depth === t ? `${this.s.hexes[sp.hex].ruin ? 'a ruin' : TIER_NAMES[t]}` : `open water at ${TIER_SHORT[sp.depth]} depth`;
  }

  private async score(p: number, n: number, why: string) {
    if (!n) return;
    const pl = this.pl(p);
    pl.authority = Math.max(0, pl.authority + n);
    pl.tally[why] = (pl.tally[why] ?? 0) + n;
    this.log(p, `${this.name(p)} gains ${n} Authority: ${why}.`);
    await this.emit({ t: 'score', p, n, why });
  }
  private async gain(p: number, res: Cost, why: string, hex?: number) {
    for (const r of RES) this.pl(p).res[r] += res[r] ?? 0;
    if (R.total(res)) { this.log(p, `${this.name(p)} gains ${costText(res)} (${why}).`); await this.emit({ t: 'gain', p, res, hex, why }); }
  }
  private pay(p: number, c: Cost) { for (const r of RES) this.pl(p).res[r] -= c[r] ?? 0; }

  // ------------------------------------------------------- pieces on board

  private async spawn(p: number, unitDef: string, sp: Space, quiet = false): Promise<Unit | null> {
    const s = this.s, d = UNITS[unitDef];
    if (R.supply(s, p, unitDef) < 1 || !R.roomFor(s, sp.hex, p, d.weight ?? 1)) return null;
    const u: Unit = { id: s.nextUnit++, owner: p, def: unitDef, hex: sp.hex, depth: sp.depth, hp: d.hp, stuck: 0, bell: 0, statue: 0, bait: 0 };
    s.units.push(u);
    await this.emit({ t: 'spawn', unit: u.id });
    if (!quiet) await this.entered(p, [u.id], sp);
    return this.unit(u.id) ? u : null;
  }
  /** New units appear on the building's tile, or in the water above if they can't go that deep. */
  private spawnSpace(p: number, unitDef: string, hex: number): Space {
    let r = UNITS[unitDef].range;
    if (unitDef === 'brood' && R.has(this.pl(p), 'lungs')) r = 3;
    return { hex, depth: Math.min(r, this.s.hexes[hex].tier) };
  }
  private async spawnAt(p: number, unitDef: string, hex: number) { return this.spawn(p, unitDef, this.spawnSpace(p, unitDef, hex)); }

  private async remove(u: Unit, by: number | null) {
    const s = this.s, d = UNITS[u.def], owner = this.pl(u.owner);
    s.units = s.units.filter(x => x.id !== u.id);
    this.log(u.owner, `${this.name(u.owner)} loses ${d.name}.`);
    await this.emit({ t: 'remove', unit: u.id, def: u.def, owner: u.owner, at: { hex: u.hex, depth: u.depth } });
    if (d.shop) {
      if (u.def === 'fallenstar' && !R.isUsed(owner, 'regrow')) { owner.round.used.regrow = true; owner.round.regrow = 1; }
      else owner.deck.push(u.def);
    }
    if (by !== null && by !== u.owner) {
      if (d.step === 4) await this.score(by, 2, 'breaking a leviathan');
      else if (d.step === 3 || d.shop) await this.score(by, 1, 'removing a rare unit');
    }
  }

  private async hurt(u: Unit, by: number | null) {
    u.hp--;
    await this.emit({ t: 'damage', unit: u.id, at: { hex: u.hex, depth: u.depth }, owner: u.owner });
    if (u.hp <= 0) await this.remove(u, by);
  }

  /** The unit a player would rather lose HP from: tough ones first, then cheap ones. */
  private softest(group: Unit[]): Unit {
    const cost = (u: Unit) => (u.hp > 1 ? 0 : 10) + UNITS[u.def].step * 2 + (UNITS[u.def].shop ? 3 : 0) - (u.hp > 1 ? u.hp : 0);
    return [...group].sort((a, b) => cost(a) - cost(b))[0];
  }

  private async relocate(p: number, ids: number[], to: Space, cause: string) {
    const units = ids.map(id => this.unit(id)!).filter(Boolean);
    if (!units.length) return;
    const from = { hex: units[0].hex, depth: units[0].depth };
    for (const u of units) { u.hex = to.hex; u.depth = to.depth; }
    await this.emit({ t: 'move', units: units.map(u => u.id), from, to, cause });
    await this.entered(p, ids, to);
  }

  /** Anemones sting and Ambushes spring when units of p arrive somewhere. */
  private async entered(p: number, ids: number[], sp: Space) {
    const s = this.s, h = s.hexes[sp.hex], reef = R.reefPlayer(s);
    if (h.anemone && sp.depth === h.tier && reef >= 0 && p !== reef) {
      const limit = R.has(this.pl(reef), 'stinging') ? 2 : 1;
      const fresh = ids.map(id => this.unit(id)!).filter(Boolean);
      while (h.stung < limit && fresh.length) {
        const u = this.softest(fresh);
        fresh.splice(fresh.indexOf(u), 1);
        h.stung++;
        this.log(reef, `An anemone stings ${UNITS[u.def].name}.`);
        await this.hurt(u, null);
      }
    }
    if (!ids.some(id => this.unit(id))) return;
    const i = s.ambushes.findIndex(a => a.owner !== p && a.hex === sp.hex && a.depth === sp.depth);
    if (i < 0) return;
    const [a] = s.ambushes.splice(i, 1);
    if (R.unitsAt(s, sp, a.owner).some(u => !R.outOfDepth(s, u))) {
      this.log(a.owner, `${this.name(a.owner)} springs an Ambush.`);
      await this.battle(a.owner, { from: sp, at: sp, kind: 'fight', target: p }, true);
    }
  }

  // -------------------------------------------------------------- the game

  async run(): Promise<State> {
    await this.setup();
    while (!this.s.winners) await this.playRound();
    return this.s;
  }

  private async setup() {
    const s = this.s;
    s.initiative = Math.floor(this.rand() * s.players.length);
    s.relicDeck = this.shuffle(Object.keys(RELICS).flatMap(r => Array<string>(RULES.relicCopies).fill(r)));
    const caches = this.shuffle((Object.keys(RULES.caches) as CacheKind[]).flatMap(k => Array<CacheKind>(RULES.caches[k]).fill(k)));
    s.hexes.filter(h => h.tier === 4).forEach((h, i) => { h.cache = caches[i] ?? null; });
    for (const pl of s.players) {
      pl.deck = this.shuffle(cardsOf(pl.faction).map(c => c.id));
      this.refill(pl);
      const h = s.hexes.find(x => x.start === pl.corner)!;
      h.building = pl.i;
      for (let i = 0; i < RULES.startUnits; i++) await this.spawn(pl.i, starterOf(pl.faction).id, { hex: h.id, depth: h.tier }, true);
    }
    this.log(null, 'The tide goes out, and four voices rise from below.'.replace('four', ['', 'one', 'two', 'three', 'four'][s.players.length]));
  }

  private refill(pl: Player) { while (pl.shop.length < RULES.shopSize && pl.deck.length) pl.shop.push(pl.deck.shift()!); }

  private async phase(p: Phase) { this.s.phase = p; await this.emit({ t: 'phase', phase: p }); }

  private async playRound() {
    const s = this.s;
    s.round++;
    s.ambushes = [];
    for (const h of s.hexes) { h.mark = null; h.stung = 0; }
    for (const pl of s.players) { pl.round = freshRound(); pl.orders = []; }
    this.log(null, `Round ${s.round}`);
    await this.tide();
    await this.develop();
    await this.plan();
    await this.resolve();
    await this.end();
  }

  // ---- Tide

  private async tide() {
    const s = this.s;
    await this.phase('tide');
    for (const pl of s.players) {
      if (!s.units.some(u => u.owner === pl.i)) await this.comeback(pl);
    }
    for (const pl of s.players) {
      const p = pl.i, held = R.heldBy(s, p), limit = R.lootLimit(s, p);
      // The Drifting Giant's tile is looted on top of the limit.
      const free = held.filter(h => s.units.some(u => u.def === 'giant' && u.owner === p && u.hex === h.id && R.onFloor(s, u)));
      const rest = held.filter(h => !free.includes(h));
      let take = rest.map(h => h.id);
      if (rest.length > limit) {
        const a = await this.ask<number[]>(p, { kind: 'loot', hexes: take, count: limit });
        const ok = [...new Set(Array.isArray(a) ? a : [])].filter(id => take.includes(id)).slice(0, limit);
        for (const id of take) if (ok.length < limit && !ok.includes(id)) ok.push(id);
        take = ok;
      }
      for (const id of [...free.map(h => h.id), ...take]) {
        const row = R.lootRow(s.hexes[id]);
        const r: ResId = row ? row[this.die(10) - 1] : 'coral';
        await this.gain(p, { [r]: 1 }, `looting ${s.hexes[id].ruin ? 'a ruin' : TIER_NAMES[s.hexes[id].tier]}`, id);
      }
      if (R.has(pl, 'polyps') && s.hexes.some(h => h.coral && R.coralGroup(s, h.id).length >= 3)) await this.gain(p, { coral: 1 }, 'Rich Polyps');
      if (s.relicDeck.length) {
        const ruins = held.filter(h => h.ruin);
        const mark = await this.pick(p, 'mark', 'Mark a ruin to Quarry', ruins.map(h => ({ label: 'Quarry this ruin', value: h.id, hex: h.id, depth: h.tier })), ruins.length > 1,
          'If you still hold it at the end of the round, you search for a relic.');
        if (mark) { s.hexes[mark.value].mark = p; this.log(p, `${this.name(p)} marks a ruin to Quarry.`); }
      }
    }
  }

  private async comeback(pl: Player) {
    const s = this.s, corner = s.hexes.find(h => h.start === pl.corner)!;
    const free = (h: typeof corner) => (h.building === null || h.building === pl.i) && !s.units.some(u => u.hex === h.id && R.onFloor(s, u));
    const spot = free(corner) ? corner
      : s.hexes.filter(h => h.tier <= 2 && free(h)).sort((a, b) => R.dist(s, a.id, corner.id) - R.dist(s, b.id, corner.id))[0] ?? corner;
    if (spot.building === null) { spot.building = pl.i; await this.emit({ t: 'piece', what: 'building', hex: spot.id, gone: false, p: pl.i }); }
    this.log(pl.i, `${this.name(pl.i)} returns from the deep.`);
    for (let i = 0; i < RULES.comebackUnits; i++) await this.spawnAt(pl.i, starterOf(pl.faction).id, spot.id);
  }

  // ---- Develop

  private async develop() {
    await this.phase('develop');
    for (const pl of this.s.players) {
      for (let guard = 0; guard < 60; guard++) {
        const a = await this.ask<DevAction>(pl.i, { kind: 'develop' });
        if (!a || a.a === 'done') break;
        await this.doDevelop(pl.i, a);
      }
    }
  }

  private async doDevelop(p: number, a: DevAction) {
    const s = this.s, pl = this.pl(p);
    if (!R.devActions(s, p).some(x => JSON.stringify(x) === JSON.stringify(a))) return;
    switch (a.a) {
      case 'unlock': {
        const step = pl.step + 1, d = stepUnit(pl.faction, step);
        this.pay(p, unlockCost(pl.faction, step));
        pl.step = step;
        pl.round.used.unlock = true;
        this.log(p, `${this.name(p)} unlocks ${d.name}.`);
        await this.emit({ t: 'unlock', p, def: d.id });
        await this.score(p, [0, 1, 1, 2, 2][step], 'unlocking units');
        await this.arrive(p, d.id);
        break;
      }
      case 'build':
        this.pay(p, RULES.buildingCost);
        pl.round.used.build = true;
        s.hexes[a.hex].building = p;
        this.log(p, `${this.name(p)} builds a ${FACTIONS[pl.faction].building}.`);
        await this.emit({ t: 'piece', what: 'building', hex: a.hex, gone: false, p });
        break;
      case 'swap':
        this.pay(p, { [a.from]: 2 });
        pl.round.used.swap = true;
        await this.gain(p, { [a.to]: 1 }, 'Reef Market');
        break;
      case 'refresh':
        this.pay(p, RULES.refreshCost);
        pl.deck.push(...pl.shop.splice(0));
        this.refill(pl);
        this.log(p, `${this.name(p)} swaps out its shop.`);
        break;
      case 'buy':
        this.pay(p, CARDS[a.card].cost);
        pl.round.bought++;
        await this.takeCard(p, a.card);
        break;
      case 'grow': {
        const h = s.hexes[a.hex];
        if (R.freeGrowth(s, p, h)) pl.round.used.mason = true; else this.pay(p, RULES.coralCost);
        await this.grow(p, a.hex);
        break;
      }
      case 'anemone':
        if (a.free) pl.round.used.keeper = true; else this.pay(p, RULES.anemoneCost);
        await this.plant(p, a.hex);
        break;
    }
  }

  private async arrive(p: number, unitDef: string) {
    const spots = R.placeSpots(this.s, p, unitDef);
    const at = await this.pick(p, 'arrive', `Where does ${UNITS[unitDef].name} arrive?`, spots.map(h => ({ label: `${TIER_NAMES[h.tier]} building`, value: h.id, hex: h.id, depth: this.spawnSpace(p, unitDef, h.id).depth })), false);
    if (at) await this.spawnAt(p, unitDef, at.value);
  }

  private async takeCard(p: number, card: string) {
    const pl = this.pl(p), c = CARDS[card];
    pl.shop.splice(pl.shop.indexOf(card), 1);
    this.log(p, `${this.name(p)} takes ${c.type === 'tactic' ? 'a Tactic' : c.name} from its shop.`);
    await this.emit({ t: 'card', p, card });
    if (c.type === 'upgrade') pl.upgrades.push(card);
    else if (c.type === 'tactic') pl.hand.push(card);
    else await this.arrive(p, card);
  }

  private async grow(p: number, hex: number) {
    const h = this.s.hexes[hex], pl = this.pl(p);
    h.coral = true;
    this.log(p, `${this.name(p)} grows Living Coral in the ${TIER_NAMES[h.tier]}.`);
    await this.emit({ t: 'piece', what: 'coral', hex, gone: false, p });
    if (!pl.growth[h.tier]) { pl.growth[h.tier] = true; await this.score(p, 1, 'First Growth'); }
  }
  private async plant(p: number, hex: number) {
    this.s.hexes[hex].anemone = true;
    this.log(p, `${this.name(p)} plants an anemone.`);
    await this.emit({ t: 'piece', what: 'anemone', hex, gone: false, p });
  }

  // ---- Plan

  private async plan() {
    const s = this.s;
    await this.phase('plan');
    const seconds = R.planSeconds(s);
    for (const pl of s.players) {
      const a = await this.ask<PlanAnswer | null>(pl.i, { kind: 'plan', seconds });
      const left: Record<OrderKind, number> = { ...ORDER_LIMIT };
      pl.orders = [0, 1, 2].map(i => {
        const kind = a?.orders?.[i];
        if (!kind || !left[kind]) return null;
        left[kind]--;
        return { kind, tactics: [] };
      });
      let n = 0;
      for (const t of a?.tactics ?? []) {
        const slot = pl.orders[t.slot], at = pl.hand.indexOf(t.card);
        if (!slot || at < 0 || n++ >= RULES.maxTactics) continue;
        pl.hand.splice(at, 1);
        slot.tactics.push(t.card);
      }
    }
  }

  // ---- Resolve

  private async resolve() {
    const s = this.s, n = s.players.length;
    await this.phase('resolve');
    for (s.slot = 0; s.slot < 3; s.slot++) {
      await this.emit({ t: 'reveal', slot: s.slot });
      for (let k = 0; k < n; k++) await this.takeOrder((s.initiative + k) % n, s.slot);
      s.initiative = (s.initiative + 1) % n;
    }
    // With 3 players the same leader would open every round otherwise.
    if (n === 3) s.initiative = (s.initiative + 1) % n;
  }

  private async takeOrder(p: number, slot: number) {
    const s = this.s, pl = this.pl(p), order = pl.orders[slot];
    await this.emit({ t: 'turn', p, slot, order: order?.kind ?? null });
    if (!order) { this.log(p, `${this.name(p)} has no order in slot ${slot + 1}.`); return; }
    this.log(p, `${this.name(p)}: ${ORDER_NAMES[order.kind]}.`);
    this.lastFight = null;
    // Tactics tucked under the order.
    let later: string[] = [];
    for (const t of order.tactics.splice(0)) {
      const c = CARDS[t];
      if (c.when === 'after') { later.push(t); continue; }
      if (c.when === 'either') {
        const o = await this.pick(p, `when:${t}`, `Play ${c.name} now?`, [
          { label: 'Play it now', value: 'now', card: t }, { label: 'After my order', value: 'later' },
        ], false, c.text);
        if (o!.value === 'later') { later.push(t); continue; }
      }
      await this.playTactic(p, t, slot);
    }
    if (pl.faction === 'current') await this.freeWindow(p, 'before');
    switch (order.kind) {
      case 'move': if (!(await this.orderMove(p, 'move', 'Move your units in one space'))) await this.scramble(p, true); break;
      case 'battle': if (!(await this.orderBattle(p, 'Start a battle'))) await this.scramble(p, false); break;
      case 'recruit': if (!(await this.orderRecruit(p))) await this.scramble(p, false); break;
      case 'ambush': if (!(await this.orderAmbush(p))) await this.scramble(p, false); break;
    }
    for (const t of later) await this.playTactic(p, t, slot);
    await this.freeWindow(p, 'after');
  }

  /** Runs one group move. Returns false only if no legal move existed. */
  private async orderMove(p: number, mode: MoveMode, title: string, o: { from?: number[]; optional?: boolean; note?: string } = {}): Promise<boolean> {
    const s = this.s;
    const spaces = R.movableSpaces(s, p, mode);
    if (o.from ? !R.moveTargets(s, o.from.filter(id => this.unit(id)), mode).length : !spaces.length) return false;
    const a = await this.ask<MoveAnswer | null>(p, { kind: 'move', mode, title, note: o.note, from: o.from, optional: o.optional ?? true });
    if (!a) return !(o.from && mode === 'dash') || true;
    const t = R.moveTargets(s, a.units, mode).find(x => x.hex === a.to.hex && x.depth === a.to.depth);
    if (!t || a.units.some(id => this.unit(id)?.owner !== p)) return true;
    const group = a.units.map(id => this.unit(id)!);
    if (group.some(u => u.def === 'bonewhale') && group.length > 1 && ['move', 'scramble', 'dash'].includes(mode)) this.pl(p).round.used.whale = true;
    await this.relocate(p, a.units, t, mode);
    return true;
  }

  private async scramble(p: number, wasMove: boolean) {
    if (wasMove) return;
    await this.orderMove(p, 'scramble', 'Scramble: move your units in one space 1 hex', { note: "This order can't be used, so your units may swim 1 hex instead." });
  }

  private async orderBattle(p: number, title: string, optional = true): Promise<boolean> {
    const options = R.battleOptions(this.s, p);
    if (!options.length) return false;
    const i = await this.ask<number | null>(p, { kind: 'battle', title, options, optional });
    if (i === null || !options[i]) return true;
    await this.battle(p, options[i], false);
    return true;
  }

  private async orderAmbush(p: number): Promise<boolean> {
    const s = this.s;
    const spots = R.spacesOf(s, p).filter(sp => R.unitsAt(s, sp, p).some(u => !R.outOfDepth(s, u)));
    if (!spots.length) return false;
    const o = await this.pick(p, 'ambush', 'Where do you lie in wait?', spots.map(sp => ({ label: cap(this.where(sp)), value: sp, hex: sp.hex, depth: sp.depth })), true,
      'The first enemy to enter this space this round is attacked with +1 Attack.');
    if (o) { s.ambushes.push({ owner: p, ...o.value }); this.log(p, `${this.name(p)} lies in wait.`); }
    return true;
  }

  private async orderRecruit(p: number): Promise<boolean> {
    const s = this.s, pl = this.pl(p), buildings = R.buildingsOf(s, p);
    const types = R.recruitTypes(s, p);
    const possible = buildings.some(h => types.some(t => R.canPay(pl, UNITS[t].recruit) && R.placeSpots(s, p, t).includes(h)));
    if (!possible) return false;
    const a = await this.ask<RecruitAnswer | null>(p, { kind: 'recruit' });
    if (!a) return true;
    for (const h of buildings) {
      const t = a.picks?.[h.id];
      if (!t || !types.includes(t) || !R.canPay(pl, UNITS[t].recruit) || !R.placeSpots(s, p, t).includes(h)) continue;
      this.pay(p, UNITS[t].recruit);
      this.log(p, `${this.name(p)} recruits ${UNITS[t].name}.`);
      await this.spawnAt(p, t, h.id);
    }
    const n = a.nursery === null || a.nursery === undefined ? null : s.hexes[a.nursery];
    if (n && !R.isUsed(pl, 'nursery') && n.building === p && n.tier === 1) {
      pl.round.used.nursery = true;
      this.log(p, `The Nursery sends 1 more ${starterOf(pl.faction).name}.`);
      await this.spawnAt(p, starterOf(pl.faction).id, n.id);
    }
    return true;
  }

  // ------------------------------------------------------------- battles

  private async battle(p: number, o: BattleOption, ambush: boolean): Promise<boolean> {
    const s = this.s, pl = this.pl(p), foe = this.pl(o.target);
    if (o.kind === 'clear') { await this.clear(p, o); return false; }

    // Velvet Shade may slip away before the dice.
    const velvet = R.unitsAt(s, o.at, o.target).find(u => u.def === 'velvet');
    if (velvet && !R.isUsed(foe, 'velvet')) {
      const dests = R.moveTargets(s, [velvet.id], 'scramble').filter(t => t.steps === 1);
      const slip = await this.pick(o.target, 'slip', `${this.name(p)} attacks. Slip Velvet Shade away?`, dests.map(d => ({ label: cap(this.where(d)), value: d, hex: d.hex, depth: d.depth, unit: velvet.id })), true);
      if (slip) { foe.round.used.velvet = true; await this.relocate(o.target, [velvet.id], slip.value, 'slip'); }
    }
    const ranged = o.from.depth !== o.at.depth;
    const attackers = () => R.unitsAt(s, o.from, p).filter(u => !R.outOfDepth(s, u) && (!ranged || u.def === 'needle'));
    const A = attackers(), D = R.unitsAt(s, o.at, o.target);
    if (!A.length || !D.length) { this.log(p, 'The water is empty. No battle.'); return false; }

    const openWater = o.at.depth !== s.hexes[o.at.hex].tier;
    const sa = R.strength(s, p, A, { attacking: true, ambush, openWater, lunge: pl.round.lunge });
    const sd = R.strength(s, o.target, D, { attacking: false });
    pl.round.lunge = false;
    const report: BattleReport = {
      at: o.at, ambush,
      att: { p, units: A.map(u => u.def), bonus: sa.attack, notes: sa.attackNotes, die: this.die(3), extra: 0, total: 0 },
      def: { p: o.target, units: D.map(u => u.def), bonus: sd.defense, notes: sd.defenseNotes, die: this.die(3), extra: 0, total: 0 },
      winner: null, dealtByAtt: 0, dealtByDef: 0,
    };
    const tally = () => {
      report.att.total = report.att.die + report.att.bonus + report.att.extra;
      report.def.total = report.def.die + report.def.bonus + report.def.extra;
      report.winner = report.att.total > report.def.total ? p : report.att.total < report.def.total ? o.target : null;
    };
    tally();
    const score = () => `Attack ${report.att.total}, defense ${report.def.total}`;
    if (pl.relics.includes('halberd') && report.winner !== p) {
      if (await this.offerRelic(p, 'halberd', `${score()}. Swing the Barnacled Halberd?`)) { report.att.extra = this.die(6); tally(); }
    }
    if (foe.relics.includes('treatise') && report.winner !== o.target) {
      if (await this.offerRelic(o.target, 'treatise', `${score()}. Read the Drowned Treatise?`)) { report.def.extra = this.die(6); tally(); }
    }

    // Work out the damage each side takes.
    const attackWon = report.winner === p, defendWon = report.winner === o.target;
    let toDef = 0, toAtt = 0;
    if (attackWon) {
      toDef = R.winnerDamage(sa.attack, sd.defense, A.length, D.length);
      toAtt = pl.round.undertow ? 0 : 1;
      if (toAtt) toAtt = this.reaverShrug(p, A, o.at.depth);
      pl.round.undertow = false;
    } else if (defendWon) {
      const attack = R.strength(s, o.target, D, { attacking: false }).attack;
      const defense = R.strength(s, p, A, { attacking: false }).defense;
      toAtt = R.winnerDamage(attack, defense, D.length, A.length);
      toDef = this.reaverShrug(o.target, D, o.at.depth);
    } else { toDef = 1; toAtt = 1; }
    const nurse = (g: Unit[]) => (g.some(u => u.def === 'slugnurse') ? 1 : 0);
    toDef = Math.max(0, toDef - nurse(D));
    toAtt = Math.max(0, toAtt - nurse(A));
    if (toAtt && pl.relics.includes('shield') && await this.offerRelic(p, 'shield', `You will take ${toAtt} damage. Raise the Turtleback Shield?`)) toAtt = Math.max(0, toAtt - 2);
    if (toDef && foe.relics.includes('shield') && await this.offerRelic(o.target, 'shield', `You will take ${toDef} damage. Raise the Turtleback Shield?`)) toDef = Math.max(0, toDef - 2);
    report.dealtByAtt = toDef;
    report.dealtByDef = toAtt;
    this.log(p, `Battle in ${this.where(o.at)}: ${this.name(p)} ${report.att.total} against ${this.name(o.target)} ${report.def.total}. ${report.winner === null ? 'A tie' : `${this.name(report.winner)} wins`}.`);
    for (const u of [...A, ...D]) u.statue = 0;
    await this.emit({ t: 'battle', report });

    const loserIds = (attackWon ? D : defendWon ? A : []).map(u => u.id);
    await this.assign(attackWon ? p : null, D, toDef, p);
    await this.assign(defendWon ? o.target : null, A, toAtt, o.target);
    this.lastFight = { units: A.map(u => u.id), owner: p };

    if (report.winner !== null) await this.afterWin(report.winner, report.winner === p ? o.target : p, o, report.winner === p ? A : D, loserIds);
    if (attackWon) {
      pl.round.wonStarted = true;
      if (pl.faction === 'current' && !pl.redWater[o.at.depth]) {
        pl.redWater[o.at.depth] = true;
        await this.score(p, RULES.redWater, 'Red Water');
      }
      if (R.has(pl, 'secondbite') && !R.isUsed(pl, 'secondbite') && R.battleOptions(s, p).length) {
        pl.round.used.secondbite = true;
        await this.orderBattle(p, 'Second Bite: start another battle for free');
      }
    }
    return attackWon;
  }

  /** Goblin Reaver takes the hit and shrugs it off in Twilight. Returns the damage left. */
  private reaverShrug(winner: number, group: Unit[], depth: number): number {
    const w = this.pl(winner);
    if (depth === 4 && !R.isUsed(w, 'reaver') && group.some(u => u.def === 'reaver')) { w.round.used.reaver = true; return 0; }
    return 1;
  }

  /** Deal damage to a group, at most 1 HP per unit. The winner chooses; otherwise the owner takes the softest loss. */
  private async assign(chooser: number | null, group: Unit[], n: number, by: number) {
    const left = [...group];
    for (let i = 0; i < n && left.length; i++) {
      let u: Unit;
      if (chooser === null) u = this.softest(left);
      else {
        const seen = new Set<string>(), opts: PickOption[] = [];
        for (const x of left) {
          const k = `${x.def}:${x.hp}`;
          if (seen.has(k)) continue;
          seen.add(k);
          opts.push({ label: UNITS[x.def].name, desc: `${x.hp} HP left`, value: x.id, unit: x.id, hex: x.hex, depth: x.depth });
        }
        const o = await this.pick(chooser, 'damage', `Choose who takes the damage${n > 1 ? ` (${i + 1} of ${n})` : ''}`, opts, false);
        u = this.unit(o!.value)!;
      }
      left.splice(left.indexOf(u), 1);
      await this.hurt(u, by);
    }
  }

  private async afterWin(w: number, l: number, o: BattleOption, winners: Unit[], losers: number[]) {
    const s = this.s, pl = this.pl(w);
    if ((o.at.depth === 3 || o.at.depth === 4) && !pl.round.plunder && R.total(this.pl(l).res)) {
      pl.round.plunder = true;
      await this.steal(w, l, 'Plunder');
    }
    if (winners.some(u => u.def === 'hammerhead') && !R.isUsed(pl, 'hammerhead') && R.total(this.pl(l).res)) {
      pl.round.used.hammerhead = true;
      await this.steal(w, l, 'Hammerhead Raider');
    }
    if (winners.some(u => u.def === 'kraken' && this.unit(u.id))) {
      const alive = losers.map(id => this.unit(id)!).filter(Boolean);
      if (alive.length) {
        const at = { hex: alive[0].hex, depth: alive[0].depth }, tier = s.hexes[at.hex].tier;
        const opts: PickOption[] = [];
        if (at.depth > 1) opts.push({ label: 'Drag them up', desc: `To ${TIER_SHORT[at.depth - 1]} depth`, value: at.depth - 1, hex: at.hex, depth: at.depth - 1 });
        if (at.depth < tier && (at.depth + 1 < 5 || alive.every(u => R.rangeOf(s, u) >= 5))) opts.push({ label: 'Drag them down', desc: `To ${TIER_SHORT[at.depth + 1]} depth`, value: at.depth + 1, hex: at.hex, depth: at.depth + 1 });
        const d = await this.pick(w, 'drag', 'Kraken-Breaker drags the losers', opts, true);
        if (d) await this.relocate(l, alive.map(u => u.id), { hex: at.hex, depth: d.value }, 'drag');
      }
    }
  }

  private async steal(p: number, from: number, why: string) {
    const f = this.pl(from);
    const o = await this.pick(p, 'steal', `${why}: take 1 resource from ${this.name(from)}`, RES.filter(r => f.res[r]).map(r => ({ label: cap(RES_NAMES[r]), desc: `They have ${f.res[r]}`, value: r })), false);
    if (!o) return;
    f.res[o.value as ResId]--;
    await this.gain(p, { [o.value]: 1 }, why);
  }

  private async clear(p: number, o: BattleOption) {
    const h = this.s.hexes[o.at.hex];
    if (o.what === 'building') h.building = null;
    else if (o.what === 'anemone') h.anemone = false;
    else h.coral = false;
    this.log(p, `${this.name(p)} clears ${o.what === 'building' ? `a ${FACTIONS[this.pl(o.target).faction].building}` : o.what === 'anemone' ? 'an anemone' : 'Living Coral'}.`);
    await this.emit({ t: 'piece', what: o.what!, hex: h.id, gone: true, p: o.target });
    await this.score(p, 1, 'clearing enemy pieces');
  }

  // -------------------------------------------------------------- relics

  private async offerRelic(p: number, relic: string, title: string): Promise<boolean> {
    const o = await this.pick(p, `relic:${relic}`, title, [{ label: `Use ${RELICS[relic].name}`, value: true, relic }], true, RELICS[relic].text);
    if (o) await this.spend(p, relic);
    return !!o;
  }
  private async spend(p: number, relic: string) {
    const pl = this.pl(p);
    pl.relics.splice(pl.relics.indexOf(relic), 1);
    this.log(p, `${this.name(p)} uses ${RELICS[relic].name}.`);
    await this.emit({ t: 'relic', p, relic, used: true });
  }

  /** Draw 3 random relics from those left, keep 1, shuffle the rest back. */
  private async search(p: number, why: string) {
    const s = this.s;
    if (!s.relicDeck.length) return;
    const drawn = s.relicDeck.splice(0, 3);
    const o = await this.pick(p, 'relic', `${why}: keep 1 relic`, drawn.map((r, i) => ({ label: RELICS[r].name, desc: RELICS[r].text, value: i, relic: r })), false);
    const [kept] = drawn.splice(o!.value, 1);
    s.relicDeck = this.shuffle([...s.relicDeck, ...drawn]);
    this.pl(p).relics.push(kept);
    this.log(p, `${this.name(p)} finds a relic.`);
    await this.emit({ t: 'relic', p, relic: kept, used: false });
  }

  private relicUsable(p: number, r: string): boolean {
    const s = this.s, pl = this.pl(p);
    switch (r) {
      case 'conch': return R.movableSpaces(s, p, 'move').length > 0;
      case 'drum': return R.battleOptions(s, p).length > 0;
      case 'chariot': return R.placeSpots(s, p, starterOf(pl.faction).id).length > 0;
      case 'chalice': return true;
      case 'claw': return s.players.some(o => o.i !== p && R.total(o.res) > 0);
      case 'statue': return R.spacesOf(s, p).some(sp => R.unitsAt(s, sp, p).some(u => !u.statue));
      case 'bell': return this.bellUnits(p).length > 0;
      default: return false;
    }
  }
  private bellUnits(p: number) {
    const s = this.s;
    return s.units.filter(u => u.owner === p && u.depth === UNITS[u.def].range && u.depth < 4 && s.hexes[u.hex].tier > u.depth);
  }

  private async useRelic(p: number, r: string) {
    const s = this.s, pl = this.pl(p);
    await this.spend(p, r);
    switch (r) {
      case 'conch': await this.orderMove(p, 'move', 'War Conch: take 1 extra Move'); break;
      case 'drum': await this.orderBattle(p, 'High Tide Drum: take 1 extra Battle'); break;
      case 'chariot': for (const h of R.placeSpots(s, p, starterOf(pl.faction).id)) await this.spawnAt(p, starterOf(pl.faction).id, h.id); break;
      case 'chalice': await this.gain(p, { gold: 1 }, 'Pearl Chalice'); await this.search(p, 'Pearl Chalice'); break;
      case 'claw': {
        const o = await this.pick(p, 'claw', "Fisherman's Claw: take from whom?", s.players.filter(x => x.i !== p && R.total(x.res)).map(x => ({ label: this.name(x.i), desc: `${R.total(x.res)} resources`, value: x.i })), false);
        const f = this.pl(o!.value), bag = RES.flatMap(k => Array<ResId>(f.res[k]).fill(k)), got = bag[this.die(bag.length) - 1];
        f.res[got]--;
        await this.gain(p, { [got]: 1 }, `taken from ${this.name(f.i)}`);
        break;
      }
      case 'statue': {
        const spots = R.spacesOf(s, p);
        const o = await this.pick(p, 'statue', 'Statue of the Goddess: bless which space?', spots.map(sp => ({ label: cap(this.where(sp)), value: sp, hex: sp.hex, depth: sp.depth })), false);
        const g = s.nextGroup++;
        for (const u of R.unitsAt(s, o!.value, p)) u.statue = g;
        break;
      }
      case 'bell': {
        const o = await this.pick(p, 'bell', 'Diving Bell: lower which unit?', this.bellUnits(p).map(u => ({ label: UNITS[u.def].name, desc: cap(this.where(u)), value: u.id, unit: u.id, hex: u.hex, depth: u.depth })), false);
        const u = this.unit(o!.value)!;
        u.bell = s.round;
        await this.relocate(p, [u.id], { hex: u.hex, depth: u.depth + 1 }, 'bell');
        break;
      }
    }
  }

  // ------------------------------------------- free abilities and powers

  private freeOptions(p: number, when: 'before' | 'after'): PickOption[] {
    const s = this.s, pl = this.pl(p), out: PickOption[] = [];
    const add = (value: string, label: string, desc: string, relic?: string) => out.push({ value, label, desc, relic });
    if (!R.isUsed(pl, 'slide') && R.movableSpaces(s, p, 'slide').length) {
      const n = R.slideLength(pl);
      add('slide', pl.faction === 'current' ? 'Riders: Current slide' : 'Current slide', `Slide units at ${R.slideDepths(pl).map(d => TIER_SHORT[d]).join(' or ')} depth up to ${n} hex${n > 1 ? 'es' : ''}.`);
    }
    if (when === 'before') return out;
    const mine = (d: string) => s.units.filter(u => u.def === d && u.owner === p);
    if (pl.faction === 'tidepool') {
      if (!R.isUsed(pl, 'shellhost') && mine('shellhost').some(u => R.onFloor(s, u) && s.hexes[u.hex].tier === 2) && R.placeSpots(s, p, 'brood').length)
        add('shellhost', 'Shell Host', 'Place 1 Brood at any of your buildings.');
      if (!R.isUsed(pl, 'choir') && R.supply(s, p, 'shoal') > 0 && mine('choir').some(u => u.depth === 4 && R.roomFor(s, u.hex, p)))
        add('choir', 'Drift Choir', 'Place 1 Silver Shoal at Sunlight depth in its hex.');
      if (R.has(pl, 'voice') && !R.isUsed(pl, 'voice') && R.movableSpaces(s, p, 'voice').length) add('voice', "Mother's Voice", 'Move every Brood you have 1 hex.');
    }
    if (pl.faction === 'lantern') {
      if (!R.isUsed(pl, 'lure') && R.lureOptions(s, p).length) add('lure', 'Lure', 'Pull 1 enemy unit 1 level deeper.');
      if (!R.isUsed(pl, 'vigil') && mine('acolyte').length) add('vigil', 'Vigil', `Let 1 Acolyte sink for Glow. You have ${pl.glow} of ${R.glowGoal(s, p)}.`);
      if (!R.isUsed(pl, 'cuttle') && mine('cuttle').some(u => R.onFloor(s, u) && s.hexes[u.hex].tier === 2) && this.hiddenOrders(p).length)
        add('cuttle', 'Veiled Cuttle', "Look at one rival's facedown order.");
    }
    for (const r of new Set(pl.relics)) if (!RELICS[r].battle && this.relicUsable(p, r)) add(`relic:${r}`, RELICS[r].name, RELICS[r].text, r);
    return out;
  }

  private async freeWindow(p: number, when: 'before' | 'after') {
    for (let guard = 0; guard < 12; guard++) {
      const options = this.freeOptions(p, when);
      if (!options.length) return;
      const i = await this.ask<number | null>(p, { kind: 'free', when, options });
      if (i === null || !options[i]) return;
      const v: string = options[i].value;
      if (v.startsWith('relic:')) await this.useRelic(p, v.slice(6));
      else await this.usePower(p, v);
    }
  }

  private async usePower(p: number, v: string) {
    const s = this.s, pl = this.pl(p);
    pl.round.used[v] = true;
    switch (v) {
      case 'slide': await this.slide(p); break;
      case 'shellhost': {
        const spots = R.placeSpots(s, p, 'brood');
        const o = await this.pick(p, 'arrive', 'Shell Host: place 1 Brood', spots.map(h => ({ label: `${TIER_NAMES[h.tier]} building`, value: h.id, hex: h.id, depth: 1 })), false);
        if (o) await this.spawnAt(p, 'brood', o.value);
        break;
      }
      case 'choir': {
        const spots = s.units.filter(u => u.def === 'choir' && u.owner === p && u.depth === 4 && R.roomFor(s, u.hex, p));
        const o = await this.pick(p, 'arrive', 'Drift Choir: call a Silver Shoal', [...new Set(spots.map(u => u.hex))].map(h => ({ label: 'Sunlight depth', value: h, hex: h, depth: 3 })), false);
        if (o) await this.spawn(p, 'shoal', { hex: o.value, depth: 3 });
        break;
      }
      case 'voice': {
        // Each space of Brood picks its own direction; a unit moves at most once.
        const moved = new Set<number>();
        for (const sp of R.movableSpaces(s, p, 'voice')) {
          const ids = R.unitsAt(s, sp, p).filter(u => u.def === 'brood' && !moved.has(u.id)).map(u => u.id);
          if (!ids.length) continue;
          ids.forEach(id => moved.add(id));
          await this.orderMove(p, 'voice', "Mother's Voice: move these Brood 1 hex", { from: ids });
        }
        break;
      }
      case 'lure': await this.lure(p); break;
      case 'vigil': {
        const spaces = R.spacesOf(s, p).filter(sp => R.unitsAt(s, sp, p).some(u => u.def === 'acolyte'));
        const o = await this.pick(p, 'vigil', 'Vigil: which Acolyte sinks?', spaces.map(sp => {
          const u = R.unitsAt(s, sp, p).find(x => x.def === 'acolyte')!;
          return { label: cap(this.where(sp)), desc: `+${R.vigilGlow(s, u)} Glow`, value: u.id, unit: u.id, hex: sp.hex, depth: sp.depth };
        }), false);
        const u = this.unit(o!.value)!, glow = R.vigilGlow(s, u);
        await this.remove(u, null);
        await this.addGlow(p, glow, 'Vigil');
        break;
      }
      case 'cuttle': await this.peek(p, 'Veiled Cuttle'); break;
    }
  }

  private async slide(p: number) {
    const s = this.s;
    const a = await this.ask<MoveAnswer | null>(p, { kind: 'move', mode: 'slide', title: 'Slide your units along the Current', optional: false });
    if (!a) return;
    const t = R.moveTargets(s, a.units, 'slide').find(x => x.hex === a.to.hex && x.depth === a.to.depth);
    if (!t || a.units.some(id => this.unit(id)?.owner !== p)) return;
    const from = this.unit(a.units[0])!, hex = from.hex;
    const courier = a.units.some(id => this.unit(id)!.def === 'courier');
    await this.relocate(p, a.units, t, 'slide');
    if (!courier) return;
    const others = R.spacesOf(s, p).filter(sp => sp.hex === hex).map(sp => ({
      sp, ids: R.unitsAt(s, sp, p).filter(u => R.canMove(s, u) && R.rangeOf(s, u) >= t.depth).map(u => u.id),
    })).filter(g => g.ids.length && R.roomFor(s, t.hex, p, g.ids.length));
    const o = await this.pick(p, 'bring', 'Swift Courier: bring units from another space in its hex?', others.map(g => ({ label: cap(this.where(g.sp)), desc: `${g.ids.length} unit${g.ids.length > 1 ? 's' : ''}`, value: g.ids, hex: g.sp.hex, depth: g.sp.depth })), true);
    if (o) await this.relocate(p, o.value, t, 'slide');
  }

  private async sink(p: number, u: Unit, title: string): Promise<boolean> {
    const s = this.s, dests = R.sinkDests(s, u);
    const o = await this.pick(p, 'sink', title, dests.map(d => ({ label: cap(this.where(d)), value: d, hex: d.hex, depth: d.depth })), false);
    if (!o) return false;
    await this.relocate(u.owner, [u.id], o.value, 'lure');
    return true;
  }

  private async lure(p: number) {
    const s = this.s, opts = R.lureOptions(s, p);
    const o = await this.pick(p, 'lure', 'Lure: which enemy follows the light?', opts.map(x => {
      const u = this.unit(x.unit)!;
      return { label: `${UNITS[u.def].name} (${this.name(u.owner)})`, desc: cap(this.where(u)), value: x, unit: u.id, hex: u.hex, depth: u.depth };
    }), false);
    if (!o) return;
    const u = this.unit(o.value.unit)!;
    // Judge the prize where it lands, before any Ambush there changes things.
    const dests = R.sinkDests(s, u);
    const d = await this.pick(p, 'sink', 'Where is it pulled?', dests.map(x => ({ label: cap(this.where(x)), value: x, hex: x.hex, depth: x.depth })), false);
    if (!d) return;
    const mine = R.unitsAt(s, d.value, p).length > 0;
    const drowned = d.value.depth > (u.bell === s.round ? R.rangeOf(s, u) : UNITS[u.def].range + (u.def === 'brood' && R.has(this.pl(u.owner), 'lungs') ? 2 : 0));
    await this.relocate(u.owner, [u.id], d.value, 'lure');
    if (mine || drowned) await this.score(p, 1, 'Lure');
    if (o.value.reach === 'siren') await this.addGlow(p, 1, 'Siren Bell');
  }

  private async addGlow(p: number, n: number, why: string) {
    const pl = this.pl(p);
    pl.glow += n;
    this.log(p, `${this.name(p)} gains ${n} Glow (${why}).`);
    if (pl.glow >= R.glowGoal(this.s, p)) { pl.glow = 0; await this.score(p, RULES.glowAuthority, 'Vigil'); }
  }

  private hiddenOrders(p: number) {
    const s = this.s, out: { p: number; slot: number }[] = [];
    for (const o of s.players) if (o.i !== p) for (let i = s.slot + 1; i < 3; i++) if (o.orders[i]) out.push({ p: o.i, slot: i });
    return out;
  }
  private async peek(p: number, why: string, nextOnly = false) {
    let opts = this.hiddenOrders(p);
    if (nextOnly) opts = opts.filter(o => o.slot === this.s.slot + 1);
    const o = await this.pick(p, 'peek', `${why}: look at whose order?`, opts.map(x => ({ label: this.name(x.p), desc: `Slot ${x.slot + 1}`, value: x })), false);
    if (!o) return;
    const seen = this.pl(o.value.p).orders[o.value.slot]!;
    await this.pick(p, 'seen', `${this.name(o.value.p)} plans to ${ORDER_NAMES[seen.kind]} in slot ${o.value.slot + 1}`, [{ label: 'Got it', value: true }], true,
      seen.tactics.length ? `Tucked under it: ${seen.tactics.map(t => CARDS[t].name).join(', ')}.` : 'No Tactics are tucked under it.');
  }

  // ------------------------------------------------------------- tactics

  private async playTactic(p: number, t: string, slot: number) {
    const pl = this.pl(p), c = CARDS[t];
    const done = await this.tactic(p, t, slot);
    if (done) {
      pl.deck.push(t);
      this.log(p, `${this.name(p)} plays ${c.name}.`);
      await this.emit({ t: 'card', p, card: t });
    } else {
      pl.hand.push(t);
      this.log(p, `${this.name(p)} takes a Tactic back.`);
    }
  }

  private spaceOptions(list: Space[]): PickOption[] {
    return list.map(sp => ({ label: cap(this.where(sp)), value: sp, hex: sp.hex, depth: sp.depth }));
  }
  private hexOptions(list: { id: number; tier: number }[]): PickOption[] {
    return list.map(h => ({ label: TIER_NAMES[h.tier], value: h.id, hex: h.id, depth: h.tier }));
  }
  private unitOptions(list: Unit[]): PickOption[] {
    return list.map(u => ({ label: `${UNITS[u.def].name} (${this.name(u.owner)})`, desc: cap(this.where(u)), value: u.id, unit: u.id, hex: u.hex, depth: u.depth }));
  }

  /** Returns false if the card couldn't do anything, so it goes back to hand. */
  private async tactic(p: number, t: string, slot: number): Promise<boolean> {
    const s = this.s, pl = this.pl(p), name = CARDS[t].name;
    const near = (u: Unit, n: number) => s.units.some(m => m.owner === p && R.dist(s, m.hex, u.hex) <= n);
    switch (t) {
      case 'baitball': {
        const o = await this.pick(p, t, `${name}: defend which space?`, this.spaceOptions(R.spacesOf(s, p)), true);
        if (o) for (const u of R.unitsAt(s, o.value, p)) u.bait = s.round;
        return !!o;
      }
      case 'split': {
        const spots = R.movableSpaces(s, p, 'split');
        const o = await this.pick(p, t, `${name}: which space divides?`, this.spaceOptions(spots), true);
        if (!o) return false;
        for (let g = 0; g < 6; g++) {
          const ids = R.unitsAt(s, o.value, p).filter(u => R.moveTargets(s, [u.id], 'split').length).map(u => u.id);
          if (!ids.length) break;
          const before = JSON.stringify(ids);
          await this.orderMove(p, 'split', `${name}: send some units to a neighboring space`, { from: ids, note: 'Keep going until you are happy, then press Done.' });
          if (JSON.stringify(R.unitsAt(s, o.value, p).filter(u => ids.includes(u.id)).map(u => u.id)) === before) break;
        }
        return true;
      }
      case 'eggraft': {
        let n = 0;
        for (let i = 0; i < 2; i++) {
          const spots = s.hexes.filter(h => R.supply(s, p, 'brood') > 0 && R.roomFor(s, h.id, p) && s.units.some(u => u.owner === p && R.dist(s, u.hex, h.id) <= 2));
          const o = await this.pick(p, t, `${name}: place a Brood (${i + 1} of 2)`, spots.map(h => ({ label: 'Shallows depth', value: h.id, hex: h.id, depth: 1 })), true);
          if (!o) break;
          if (await this.spawn(p, 'brood', { hex: o.value, depth: 1 })) n++;
        }
        return n > 0;
      }
      case 'redtide': {
        const spots = R.spacesOf(s, p).filter(sp => R.enemiesAt(s, sp, p).length);
        const o = await this.pick(p, t, `${name}: hold which space?`, this.spaceOptions(spots), true);
        if (o) for (const u of R.enemiesAt(s, o.value, p)) u.stuck = s.round + 1;
        return !!o;
      }
      case 'spur': {
        const o = await this.pick(p, t, `${name}: grow Living Coral`, this.hexOptions(R.growSpots(s, p)), true);
        if (o) await this.grow(p, o.value);
        return !!o;
      }
      case 'bloom': {
        const o = await this.pick(p, t, `${name}: plant an anemone`, this.hexOptions(R.anemoneSpots(s, p)), true);
        if (o) await this.plant(p, o.value);
        return !!o;
      }
      case 'bleach': {
        const o = await this.pick(p, t, `${name}: remove which coral?`, this.hexOptions(R.coralOf(s)), true);
        if (!o) return false;
        const h = s.hexes[o.value];
        h.coral = h.anemone = false;
        await this.emit({ t: 'piece', what: 'coral', hex: h.id, gone: true, p });
        await this.gain(p, { coral: 2, gold: 1 }, name);
        return true;
      }
      case 'creep':
        if (!R.movableSpaces(s, p, 'creep').length) return false;
        return this.orderMove(p, 'creep', `${name}: move to a neighboring reef or Living Coral tile`);
      case 'lunge': pl.round.lunge = true; return true;
      case 'undertow': pl.round.undertow = true; return true;
      case 'cutrun': {
        const f = this.lastFight;
        if (!f || f.owner !== p) return false;
        const ids = f.units.filter(id => this.unit(id));
        if (!ids.length) return false;
        return this.orderMove(p, 'dash', `${name}: move those units up to 2 hexes`, { from: ids });
      }
      case 'maelstrom': {
        const groups: PickOption[] = [];
        for (const o of s.players) if (o.i !== p) for (const sp of R.spacesOf(s, o.i)) if (sp.depth === 3) groups.push({ label: `${this.name(o.i)}`, desc: `${R.unitsAt(s, sp, o.i).length} units`, value: { ...sp, owner: o.i }, hex: sp.hex, depth: 3 });
        const g = await this.pick(p, t, `${name}: sweep away which group?`, groups, true);
        if (!g) return false;
        const units = R.unitsAt(s, g.value, g.value.owner), w = units.reduce((n, u) => n + R.weight(u), 0);
        const dests = s.hexes[g.value.hex].nbrs.filter(n => s.hexes[n].tier >= 3 && R.roomFor(s, n, g.value.owner, w)).map(n => ({ hex: n, depth: 3 }));
        const d = await this.pick(p, 'sweep', `${name}: where does it go?`, this.spaceOptions(dests), true);
        if (!d) return false;
        await this.relocate(g.value.owner, units.map(u => u.id), d.value, 'drag');
        return true;
      }
      case 'glimmer': case 'midnight': {
        const list = s.units.filter(u => u.owner !== p && near(u, t === 'glimmer' ? 1 : 2) && (t === 'midnight' || R.lowStep(u)) && R.sinkDests(s, u).length);
        const o = await this.pick(p, t, `${name}: pull which enemy down?`, this.unitOptions(list), true);
        return o ? this.sink(p, this.unit(o.value)!, 'Where is it pulled?') : false;
      }
      case 'dim': {
        if (!this.hiddenOrders(p).some(o => o.slot === slot + 1)) return false;
        await this.peek(p, name, true);
        const mine = [0, 1, 2].filter(i => i > slot && pl.orders[i]);
        if (mine.length === 2) {
          const o = await this.pick(p, 'swap', 'Swap your last two orders?', [{ label: 'Swap them', value: true }], true);
          if (o) [pl.orders[mine[0]], pl.orders[mine[1]]] = [pl.orders[mine[1]], pl.orders[mine[0]]];
        }
        return true;
      }
      case 'sleepers': {
        const o = await this.pick(p, t, `${name}: hold which drowning enemy?`, this.unitOptions(s.units.filter(u => u.owner !== p && R.outOfDepth(s, u))), true);
        if (o) this.unit(o.value)!.stuck = s.round + 1;
        return !!o;
      }
    }
    return false;
  }

  // ---- End

  private async end() {
    const s = this.s;
    await this.phase('end');
    for (const h of s.hexes) {
      if (h.mark === null) continue;
      const p = h.mark;
      h.mark = null;
      if (R.holder(s, h) === p) await this.search(p, 'The ruin gives up its secrets');
      else this.log(p, `${this.name(p)} lost the ruin before the search was done.`);
    }
    for (const h of s.hexes) {
      if (!h.cache) continue;
      const p = R.holder(s, h);
      if (p === null) continue;
      const kind = h.cache;
      h.cache = null;
      this.log(p, `${this.name(p)} opens a sunken cache: ${CACHES[kind].text}.`);
      await this.emit({ t: 'piece', what: 'cache', hex: h.id, gone: true, p });
      if (kind === 'riches') await this.gain(p, { rock: 1, gold: 1 }, 'sunken cache');
      else if (kind === 'omen') await this.score(p, 1, 'sunken cache');
      else {
        const pl = this.pl(p);
        const o = await this.pick(p, 'freecard', 'Sunken cache: take a free shop card', pl.shop.filter(c => !R.cardProblem(s, p, c)).map(c => ({ label: CARDS[c].name, desc: CARDS[c].text, value: c, card: c })), true);
        if (o) await this.takeCard(p, o.value);
      }
    }
    for (const pl of s.players) await this.endEffects(pl);
    // Dominion
    const tiles = s.players.map(pl => R.dominionTiles(s, pl.i)), top = Math.max(...tiles);
    if (top >= RULES.dominionMin && tiles.filter(n => n === top).length === 1) await this.score(tiles.indexOf(top), 1, 'Dominion');

    if (s.players.some(p => p.authority >= RULES.winAt) || s.round >= RULES.maxRounds) {
      const best = Math.max(...s.players.map(p => p.authority));
      let lead = s.players.filter(p => p.authority === best);
      const most = Math.max(...lead.map(p => tiles[p.i]));
      lead = lead.filter(p => tiles[p.i] === most);
      s.winners = lead.map(p => p.i);
      s.phase = 'over';
      this.log(null, `${lead.map(p => this.name(p.i)).join(' and ')} ${lead.length > 1 ? 'share' : 'takes'} the ocean.`);
      await this.emit({ t: 'over' });
      return;
    }
    for (const pl of s.players) {
      this.refill(pl);
      while (R.total(pl.res) > RULES.keepResources) {
        const o = await this.pick(pl.i, 'discard', `Keep ${RULES.keepResources} resources: give up ${R.total(pl.res) - RULES.keepResources} more`, RES.filter(r => pl.res[r]).map(r => ({ label: cap(RES_NAMES[r]), desc: `You have ${pl.res[r]}`, value: r })), false);
        pl.res[o!.value as ResId]--;
      }
      while (pl.relics.length > RULES.keepRelics) {
        const o = await this.pick(pl.i, 'dropRelic', `Keep ${RULES.keepRelics} relics: give one up`, pl.relics.map((r, i) => ({ label: RELICS[r].name, desc: RELICS[r].text, value: i, relic: r })), false);
        pl.relics.splice(o!.value, 1);
      }
    }
  }

  private async endEffects(pl: Player) {
    const s = this.s, p = pl.i;
    const doomed = async (title: string, list: Unit[]) => {
      const o = await this.pick(p, 'doom', title, this.unitOptions(list), false);
      if (o) await this.remove(this.unit(o.value)!, null);
    };
    switch (pl.faction) {
      case 'tidepool': {
        for (const h of R.buildingsOf(s, p)) {
          if (s.units.filter(u => u.def === 'brood' && u.hex === h.id).length >= 3) continue;
          for (let i = 0; i < (R.has(pl, 'pools') ? 2 : 1); i++) await this.spawnAt(p, 'brood', h.id);
        }
        if (R.has(pl, 'mouths')) {
          const spots = R.spacesOf(s, p).filter(sp => R.unitsAt(s, sp, p).reduce((n, u) => n + (UNITS[u.def].schooling ?? 0), 0) >= 4);
          await doomed('Thousand Mouths: devour which enemy?', spots.flatMap(sp => R.enemiesAt(s, sp, p).filter(R.lowStep)));
        }
        const held = R.heldBy(s, p), tiers = new Set(held.map(h => h.tier)).size;
        if (tiers >= 3) await this.score(p, held.length >= 6 ? 2 : 1, 'Many Waters');
        break;
      }
      case 'reef': {
        const manta = s.units.find(u => u.def === 'manta' && u.owner === p);
        if (manta) {
          const hurt = R.unitsAt(s, manta, p).filter(u => u.hp < UNITS[u.def].hp).sort((a, b) => UNITS[b.def].step - UNITS[a.def].step)[0];
          if (hurt) { hurt.hp++; this.log(p, `Manta Elder heals ${UNITS[hurt.def].name}.`); }
        }
        await this.score(p, R.bestBloom(s, p).points, 'Full Bloom');
        break;
      }
      case 'current':
        if (pl.round.wonStarted && !R.spacesOf(s, p).some(sp => R.enemiesAt(s, sp, p).length)) await this.score(p, RULES.hitAndRun, 'Hit and Run');
        break;
      case 'lantern': {
        if (pl.round.regrow && R.placeSpots(s, p, 'fallenstar').length) { this.log(p, 'Fallen Star grows back.'); await this.arrive(p, 'fallenstar'); }
        else if (pl.round.regrow) pl.deck.push('fallenstar');
        const drowning = s.units.filter(u => u.owner !== p && R.outOfDepth(s, u));
        if (R.has(pl, 'candle') && drowning.length) await this.addGlow(p, 1, 'Candle for the Drowned');
        if (R.has(pl, 'drowned')) await doomed('Drowned Choir: who never comes back up?', drowning.filter(R.lowStep));
        break;
      }
    }
  }
}
