import {
  CACHES, CARDS, FACTIONS, RELICS, RES, RES_NAMES, RULES, UNITS,
  cardsOf, starterOf, stepUnit, unlockCost,
} from './data';
import { buildMap, TIER_NAMES, TIER_SHORT } from './map';
import * as R from './rules';
import { Standoff } from './standoff';
import type {
  Agent, CacheKind, CommandAnswer, Cost, DevAction, FactionId, GameEvent, MoveAnswer, MoveMode,
  Phase, PickOption, Player, RecruitAnswer, Request, ResId, RoundFlags, Space, State, Unit,
} from './types';

export interface Seat { faction: FactionId; name: string }

const freshRound = (): RoundFlags => ({
  used: {}, wonStarted: false, plunder: false, tactics: 0, regrow: 0, bought: 0,
});
const costText = (c: Cost) => RES.filter(r => c[r]).map(r => `${c[r]} ${RES_NAMES[r]}`).join(', ');
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Thrown to unwind a game that the interface has abandoned. */
export class GameStopped extends Error {}

export function newState(seats: Seat[], seed: number): State {
  // Two players start next to each other, or they would hardly meet on a map this size.
  const corners = seats.map((_, i) => i);
  const s: State = {
    seed, rng: seed >>> 0, round: 0, phase: 'setup', initiative: 0,
    hexes: buildMap(), units: [], relicDeck: [], tide: null, standoff: null, battle: null, clock: 0, nextUnit: 1, nextGroup: 1, winners: null, log: [],
    players: seats.map((seat, i): Player => ({
      i, faction: seat.faction, name: seat.name, corner: corners[i],
      res: { seaweed: 0, coral: 0, rock: 0, gold: 0 }, authority: 0, step: 0,
      relics: [], hand: [], upgrades: [], deck: [], shop: [], glow: 0,
      redWater: [false, false, false, false, false, false], growth: [false, false, false, false],
      commands: 0, passed: false, round: freshRound(), tally: {},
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
  lastFight: { units: number[]; owner: number } | null = null;
  stopped = false;
  private standoff = new Standoff(this);

  constructor(seats: Seat[], agents: Agent[], seed: number, replay: any[] = []) {
    this.s = newState(seats, seed);
    this.agents = agents;
    this.replay = replay;
  }

  // ------------------------------------------------------------- plumbing

  get replaying() { return this.replay.length > this.answers.length; }

  async ask<T>(p: number, req: Request): Promise<T> {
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

  async pick(p: number, tag: string, title: string, options: PickOption[], optional: boolean, note?: string): Promise<PickOption | null> {
    if (!options.length) return null;
    if (options.length === 1 && !optional) return options[0];
    const i = await this.ask<number | null>(p, { kind: 'pick', tag, title, note, options, optional });
    if (i === null || !options[i]) return optional ? null : options[0];
    return options[i];
  }

  async emit(e: GameEvent) {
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
  die(n: number) { return 1 + Math.floor(this.rand() * n); }
  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  log(p: number | null, text: string) { this.s.log.push({ round: this.s.round, p, text }); }
  pl(p: number) { return this.s.players[p]; }
  name(p: number) { return FACTIONS[this.pl(p).faction].name; }
  private unit(id: number) { return this.s.units.find(u => u.id === id); }
  /** A space's name for a list, and the same inside a sentence. */
  place(sp: Space) {
    const t = this.s.hexes[sp.hex].tier;
    return sp.depth === t ? `${this.s.hexes[sp.hex].ruin ? 'a ruin' : TIER_NAMES[t]}` : `open water at ${TIER_SHORT[sp.depth]} depth`;
  }
  where(sp: Space) { const h = this.s.hexes[sp.hex]; return `${sp.depth === h.tier && !h.ruin ? 'the ' : ''}${this.place(sp)}`; }

  async score(p: number, n: number, why: string) {
    if (!n) return;
    const pl = this.pl(p);
    pl.authority = Math.max(0, pl.authority + n);
    pl.tally[why] = (pl.tally[why] ?? 0) + n;
    this.log(p, `${this.name(p)} gains ${n} Authority: ${why}.`);
    await this.emit({ t: 'score', p, n, why });
  }
  async gain(p: number, res: Cost, why: string, hex?: number) {
    for (const r of RES) this.pl(p).res[r] += res[r] ?? 0;
    if (R.total(res)) { this.log(p, `${this.name(p)} gains ${costText(res)} (${why}).`); await this.emit({ t: 'gain', p, res, hex, why }); }
  }
  pay(p: number, c: Cost) { for (const r of RES) this.pl(p).res[r] -= c[r] ?? 0; }

  // ------------------------------------------------------- pieces on board

  private async spawn(p: number, unitDef: string, sp: Space, quiet = false): Promise<Unit | null> {
    const s = this.s, d = UNITS[unitDef];
    if (R.supply(s, p, unitDef) < 1 || !R.roomFor(s, sp.hex, p, d.weight ?? 1)) return null;
    const u: Unit = { id: s.nextUnit++, owner: p, def: unitDef, hex: sp.hex, depth: sp.depth, hp: d.hp, stuck: 0, bell: 0, statue: 0, wake: 0, came: ++s.clock };
    if (!R.fresh(s, sp, p)) u.wake = 1;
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

  async hurt(u: Unit, by: number | null) {
    u.hp--;
    await this.emit({ t: 'damage', unit: u.id, at: { hex: u.hex, depth: u.depth }, owner: u.owner });
    if (u.hp <= 0) await this.remove(u, by);
  }

  /** The unit a player would rather lose HP from: tough ones first, then cheap ones. */
  softest(group: Unit[]): Unit {
    const cost = (u: Unit) => (u.hp > 1 ? 0 : 10) + UNITS[u.def].step * 2 + (UNITS[u.def].shop ? 3 : 0) - (u.hp > 1 ? u.hp : 0);
    return [...group].sort((a, b) => cost(a) - cost(b))[0];
  }

  async relocate(p: number, ids: number[], to: Space, cause: string) {
    const s = this.s;
    const units = ids.map(id => this.unit(id)!).filter(Boolean);
    if (!units.length) return;
    const from = { hex: units[0].hex, depth: units[0].depth };
    s.clock++;
    for (const u of units) { u.hex = to.hex; u.depth = to.depth; u.came = s.clock; }
    // Joining a group makes the whole group spent if any part of it was.
    const group = R.unitsAt(s, to, units[0].owner);
    if (group.some(u => u.wake)) for (const u of group) u.wake ||= 1;
    await this.emit({ t: 'move', units: units.map(u => u.id), from, to, cause });
    await this.entered(p, ids, to);
  }

  /** Anemones sting when units of p arrive somewhere. */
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
    s.tide = null;
    for (const h of s.hexes) { h.mark = null; h.stung = 0; }
    for (const pl of s.players) { pl.round = freshRound(); pl.commands = 0; pl.passed = false; }
    for (const u of s.units) u.wake = 0;
    this.log(null, `Round ${s.round}`);
    await this.tide();
    await this.develop();
    await this.maneuver();
    await this.standoffs();
    await this.end();
    s.initiative = (s.initiative + 1) % s.players.length;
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
        this.pay(p, { [a.from]: R.swapRate(s, p) });
        pl.round.used.swap = true;
        await this.gain(p, { [a.to]: 1 }, 'trade');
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
      case 'recruit': {
        const again = R.isUsed(pl, 'recruit');
        pl.round.used[again ? 'recruit2' : 'recruit'] = true;
        if (again) this.pay(p, RULES.secondRecruit);
        await this.recruit(p, again);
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

  // ---- Maneuver

  /** One small move each, in turn, until everybody has passed or run out. */
  private async maneuver() {
    const s = this.s, n = s.players.length;
    for (const pl of s.players) pl.commands = R.commandsFor(s, pl.i);
    await this.phase('maneuver');
    for (let k = s.initiative, idle = 0; idle < n; k = (k + 1) % n) {
      const pl = s.players[k];
      if (pl.passed) { idle++; continue; }
      idle = 0;
      await this.takeTurn(pl);
    }
  }

  canBuy(pl: Player) { return !pl.commands && !R.isUsed(pl, 'extra') && R.canPay(pl, RULES.extraCommand); }

  private stop(pl: Player) {
    pl.passed = true;
    this.takeTide(pl);
  }
  private takeTide(pl: Player) {
    if (this.s.tide !== null || this.s.players.length < 2) return;
    this.s.tide = pl.i;
    this.log(pl.i, `${this.name(pl.i)} takes the Tide marker.`);
  }

  /** Any number of free abilities, then one Command. */
  private async takeTurn(pl: Player) {
    const s = this.s, p = pl.i;
    await this.emit({ t: 'turn', p });
    for (let guard = 0; guard < 30; guard++) {
      const free = this.freeOptions(p), tactics = pl.round.tactics < RULES.maxTactics ? [...new Set(pl.hand.filter(c => this.playable(p, c)))] : [];
      if (!pl.commands && !this.canBuy(pl) && !free.length && !tactics.length) { this.stop(pl); return; }
      const a = await this.ask<CommandAnswer | null>(p, { kind: 'command', free, tactics });
      switch (a?.a) {
        case 'free': {
          if (!free.some(o => o.value === a.v)) return this.stop(pl);
          if (a.v.startsWith('relic:')) await this.useRelic(p, a.v.slice(6)); else await this.usePower(p, a.v);
          continue;
        }
        case 'tactic': {
          if (!tactics.includes(a.card)) return this.stop(pl);
          pl.hand.splice(pl.hand.indexOf(a.card), 1);
          pl.round.tactics++;
          if (!(await this.playTactic(p, a.card))) pl.round.tactics--;
          continue;
        }
        case 'buy': {
          if (!this.canBuy(pl)) return this.stop(pl);
          this.pay(p, RULES.extraCommand);
          pl.round.used.extra = true;
          pl.commands++;
          this.log(p, `${this.name(p)} pays for 1 more Command.`);
          await this.emit({ t: 'command', p, what: 'buy', at: null });
          continue;
        }
        case 'move': case 'brace': case 'clear': {
          if (!pl.commands || !(await this.command(p, a))) return this.stop(pl);
          pl.commands--;
          if (!pl.commands) this.takeTide(pl);
          // The Current can carry a group right after a Command.
          const after = this.freeOptions(p).filter(o => o.value === 'slide');
          if (after.length) {
            const i = await this.ask<number | null>(p, { kind: 'free', options: after });
            if (i !== null && after[i]) await this.usePower(p, 'slide');
          }
          return;
        }
        default:
          if (pl.commands) this.log(p, `${this.name(p)} passes and keeps ${pl.commands} Command${pl.commands > 1 ? 's' : ''}.`);
          await this.emit({ t: 'command', p, what: 'pass', at: null });
          return this.stop(pl);
      }
    }
    s.players[p].passed = true;
  }

  /** Carry out one Command. Returns false if it wasn't legal. */
  private async command(p: number, a: Extract<CommandAnswer, { a: 'move' | 'brace' | 'clear' }>): Promise<boolean> {
    const s = this.s;
    if (a.a === 'move') {
      const t = R.moveTargets(s, a.units ?? [], 'move').find(x => x.hex === a.to?.hex && x.depth === a.to?.depth);
      if (!t || a.units.some(id => this.unit(id)?.owner !== p)) return false;
      const group = a.units.map(id => this.unit(id)!);
      if (group.some(u => u.def === 'bonewhale') && group.length > 1) this.pl(p).round.used.whale = true;
      await this.emit({ t: 'command', p, what: 'move', at: t });
      for (const u of group) u.wake = 1;
      this.log(p, `${this.name(p)} moves ${group.length} unit${group.length > 1 ? 's' : ''} to ${this.where(t)}.`);
      await this.relocate(p, a.units, { hex: t.hex, depth: t.depth }, 'move');
      return true;
    }
    const at = a.at, us = at ? R.unitsAt(s, at, p) : [];
    if (!us.length || !R.fresh(s, at, p)) return false;
    const what = a.a === 'clear' ? R.clearable(s, at, p) : null;
    if (a.a === 'clear' && !what) return false;
    for (const u of us) u.wake = a.a === 'brace' ? 2 : 1;
    await this.emit({ t: 'command', p, what: a.a, at });
    if (what) await this.clear(p, at, what); else this.log(p, `${this.name(p)} braces in ${this.where(at)}.`);
    return true;
  }

  // ---- Standoff

  /** Whoever took the Tide marker chooses the order shared spaces are settled in. */
  private async standoffs() {
    const s = this.s, done: Space[] = [];
    if (!R.sharedSpaces(s).length) return;
    await this.phase('standoff');
    for (let guard = 0; guard < 40; guard++) {
      const left = R.sharedSpaces(s).filter(sp => !done.some(d => R.sameSpace(d, sp)));
      if (!left.length) return;
      const o = await this.pick(s.tide ?? s.initiative, 'order', 'Tide marker: which space is settled next?', this.spaceOptions(left), false, 'You passed first, so you choose the order.');
      done.push(o!.value);
      await this.standoff.settle(o!.value);
    }
  }

  /** Runs one group move outside the Commands. Returns true if the units moved. */
  async orderMove(p: number, mode: MoveMode, title: string, o: { from?: number[]; optional?: boolean; note?: string } = {}): Promise<boolean> {
    const s = this.s;
    const spaces = R.movableSpaces(s, p, mode);
    if (o.from ? !R.moveTargets(s, o.from.filter(id => this.unit(id)), mode).length : !spaces.length) return false;
    const a = await this.ask<MoveAnswer | null>(p, { kind: 'move', mode, title, note: o.note, from: o.from, optional: o.optional ?? true });
    if (!a) return false;
    const t = R.moveTargets(s, a.units, mode).find(x => x.hex === a.to.hex && x.depth === a.to.depth);
    if (!t || a.units.some(id => this.unit(id)?.owner !== p)) return false;
    const group = a.units.map(id => this.unit(id)!);
    if (group.some(u => u.def === 'bonewhale') && group.length > 1 && ['drift', 'dash'].includes(mode)) this.pl(p).round.used.whale = true;
    await this.relocate(p, a.units, t, mode);
    return true;
  }

  private async recruit(p: number, again: boolean) {
    const s = this.s, pl = this.pl(p), buildings = R.buildingsOf(s, p);
    const types = R.recruitTypes(s, p);
    const a = await this.ask<RecruitAnswer | null>(p, { kind: 'recruit', again });
    if (!a) return;
    for (const h of buildings) {
      const t = a.picks?.[h.id];
      if (!t || !types.includes(t) || !R.canPay(pl, UNITS[t].recruit) || !R.placeSpots(s, p, t).includes(h)) continue;
      this.pay(p, UNITS[t].recruit);
      this.log(p, `${this.name(p)} recruits ${UNITS[t].name}.`);
      await this.spawnAt(p, t, h.id);
    }
    const n = a.nursery === null || a.nursery === undefined ? null : s.hexes[a.nursery];
    if (n && !again && n.building === p && n.tier === 1) {
      this.log(p, `The Nursery sends 1 more ${starterOf(pl.faction).name}.`);
      await this.spawnAt(p, starterOf(pl.faction).id, n.id);
    }
  }

  /** One option for each kind of unit in a group. */
  kinds(group: Unit[]): PickOption[] {
    const seen = new Set<string>(), out: PickOption[] = [];
    for (const u of group) {
      const k = `${u.def}:${u.hp}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ label: UNITS[u.def].name, desc: `${u.hp} HP left`, value: u.id, unit: u.id, hex: u.hex, depth: u.depth });
    }
    return out;
  }

  async steal(p: number, from: number, why: string) {
    const f = this.pl(from);
    const o = await this.pick(p, 'steal', `${why}: take 1 resource from ${this.name(from)}`, RES.filter(r => f.res[r]).map(r => ({ label: cap(RES_NAMES[r]), desc: `They have ${f.res[r]}`, value: r })), false);
    if (!o) return;
    f.res[o.value as ResId]--;
    await this.gain(p, { [o.value]: 1 }, why);
  }

  private async clear(p: number, at: Space, what: 'building' | 'coral' | 'anemone') {
    const h = this.s.hexes[at.hex], owner = what === 'building' ? h.building! : R.reefPlayer(this.s);
    if (what === 'building') h.building = null;
    else if (what === 'anemone') h.anemone = false;
    else h.coral = false;
    this.log(p, `${this.name(p)} clears ${what === 'building' ? `a ${FACTIONS[this.pl(owner).faction].building}` : what === 'anemone' ? 'an anemone' : 'Living Coral'}.`);
    await this.emit({ t: 'piece', what, hex: h.id, gone: true, p: owner });
    await this.score(p, 1, 'clearing enemy pieces');
  }

  // -------------------------------------------------------------- relics

  async spend(p: number, relic: string) {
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
      case 'conch': return true;
      case 'drum': return this.spentSpaces(p).length > 0;
      case 'chariot': return R.placeSpots(s, p, starterOf(pl.faction).id).length > 0;
      case 'chalice': return true;
      case 'claw': return s.players.some(o => o.i !== p && R.total(o.res) > 0);
      case 'statue': return R.spacesOf(s, p).some(sp => R.unitsAt(s, sp, p).some(u => !u.statue));
      case 'bell': return this.bellUnits(p).length > 0;
      default: return false;
    }
  }
  private spentSpaces(p: number) { return R.spacesOf(this.s, p).filter(sp => !R.fresh(this.s, sp, p)); }
  private bellUnits(p: number) {
    const s = this.s;
    return s.units.filter(u => u.owner === p && u.depth === UNITS[u.def].range && u.depth < 4 && s.hexes[u.hex].tier > u.depth);
  }

  private async useRelic(p: number, r: string) {
    const s = this.s, pl = this.pl(p);
    await this.spend(p, r);
    switch (r) {
      case 'conch': pl.commands++; break;
      case 'drum': {
        const o = await this.pick(p, 'drum', 'High Tide Drum: which group is fresh again?', this.spaceOptions(this.spentSpaces(p)), false);
        for (const u of R.unitsAt(s, o!.value, p)) u.wake = 0;
        break;
      }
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
        const o = await this.pick(p, 'statue', 'Statue of the Goddess: bless which space?', spots.map(sp => ({ label: cap(this.place(sp)), value: sp, hex: sp.hex, depth: sp.depth })), false);
        const g = s.nextGroup++;
        for (const u of R.unitsAt(s, o!.value, p)) u.statue = g;
        break;
      }
      case 'bell': {
        const o = await this.pick(p, 'bell', 'Diving Bell: lower which unit?', this.bellUnits(p).map(u => ({ label: UNITS[u.def].name, desc: cap(this.place(u)), value: u.id, unit: u.id, hex: u.hex, depth: u.depth })), false);
        const u = this.unit(o!.value)!;
        u.bell = s.round;
        await this.relocate(p, [u.id], { hex: u.hex, depth: u.depth + 1 }, 'bell');
        break;
      }
    }
  }

  // ------------------------------------------- free abilities and powers

  private freeOptions(p: number): PickOption[] {
    const s = this.s, pl = this.pl(p), out: PickOption[] = [];
    const add = (value: string, label: string, desc: string, relic?: string) => out.push({ value, label, desc, relic });
    if (!R.isUsed(pl, 'slide') && R.movableSpaces(s, p, 'slide').length) {
      const n = R.slideLength(pl);
      add('slide', pl.faction === 'current' ? 'Riders: Current slide' : 'Current slide', `Slide units at ${R.slideDepths(pl).map(d => TIER_SHORT[d]).join(' or ')} depth up to ${n} hex${n > 1 ? 'es' : ''}.`);
    }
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
    }
    for (const r of new Set(pl.relics)) if (!RELICS[r].battle && this.relicUsable(p, r)) add(`relic:${r}`, RELICS[r].name, RELICS[r].text, r);
    return out;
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
          return { label: cap(this.place(sp)), desc: `+${R.vigilGlow(s, u)} Glow`, value: u.id, unit: u.id, hex: sp.hex, depth: sp.depth };
        }), false);
        const u = this.unit(o!.value)!, glow = R.vigilGlow(s, u);
        await this.remove(u, null);
        await this.addGlow(p, glow, 'Vigil');
        break;
      }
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
    const o = await this.pick(p, 'bring', 'Swift Courier: bring units from another space in its hex?', others.map(g => ({ label: cap(this.place(g.sp)), desc: `${g.ids.length} unit${g.ids.length > 1 ? 's' : ''}`, value: g.ids, hex: g.sp.hex, depth: g.sp.depth })), true);
    if (o) await this.relocate(p, o.value, t, 'slide');
  }

  private async sink(p: number, u: Unit, title: string): Promise<boolean> {
    const s = this.s, dests = R.sinkDests(s, u);
    const o = await this.pick(p, 'sink', title, dests.map(d => ({ label: cap(this.place(d)), value: d, hex: d.hex, depth: d.depth })), false);
    if (!o) return false;
    await this.relocate(u.owner, [u.id], o.value, 'lure');
    return true;
  }

  private async lure(p: number) {
    const s = this.s, opts = R.lureOptions(s, p);
    const o = await this.pick(p, 'lure', 'Lure: which enemy follows the light?', opts.map(x => {
      const u = this.unit(x.unit)!;
      return { label: `${UNITS[u.def].name} (${this.name(u.owner)})`, desc: cap(this.place(u)), value: x, unit: u.id, hex: u.hex, depth: u.depth };
    }), false);
    if (!o) return;
    const u = this.unit(o.value.unit)!;
    // Judge the prize where it lands, before anything there changes it.
    const dests = R.sinkDests(s, u);
    const d = await this.pick(p, 'sink', 'Where is it pulled?', dests.map(x => ({ label: cap(this.place(x)), value: x, hex: x.hex, depth: x.depth })), false);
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

  // ------------------------------------------------------------- tactics

  /** Is there anything this Tactic could do right now? */
  private playable(p: number, t: string): boolean {
    const s = this.s, near = (u: Unit, n: number) => s.units.some(m => m.owner === p && R.dist(s, m.hex, u.hex) <= n);
    if (CARDS[t].when !== 'turn') return false;
    switch (t) {
      case 'split': case 'creep': return R.movableSpaces(s, p, t).length > 0;
      case 'eggraft': return R.supply(s, p, 'brood') > 0;
      case 'redtide': return R.spacesOf(s, p).some(sp => R.enemiesAt(s, sp, p).length);
      case 'spur': return R.growSpots(s, p).length > 0;
      case 'bloom': return R.anemoneSpots(s, p).length > 0;
      case 'bleach': return R.coralOf(s).length > 0;
      case 'maelstrom': return s.units.some(u => u.owner !== p && u.depth === 3);
      case 'glimmer': return s.units.some(u => u.owner !== p && near(u, 1) && R.lowStep(u) && R.sinkDests(s, u).length);
      case 'midnight': return s.units.some(u => u.owner !== p && near(u, 2) && R.sinkDests(s, u).length);
      case 'sleepers': return s.units.some(u => u.owner !== p && R.outOfDepth(s, u));
    }
    return true;
  }

  async playTactic(p: number, t: string): Promise<boolean> {
    const pl = this.pl(p), c = CARDS[t];
    const done = await this.tactic(p, t);
    if (done) {
      pl.deck.push(t);
      this.log(p, `${this.name(p)} plays ${c.name}.`);
      await this.emit({ t: 'card', p, card: t });
    } else {
      pl.hand.push(t);
      this.log(p, `${this.name(p)} takes a Tactic back.`);
    }
    return done;
  }

  spaceOptions(list: Space[]): PickOption[] {
    return list.map(sp => ({ label: cap(this.place(sp)), value: sp, hex: sp.hex, depth: sp.depth }));
  }
  private hexOptions(list: { id: number; tier: number }[]): PickOption[] {
    return list.map(h => ({ label: TIER_NAMES[h.tier], value: h.id, hex: h.id, depth: h.tier }));
  }
  private unitOptions(list: Unit[]): PickOption[] {
    return list.map(u => ({ label: `${UNITS[u.def].name} (${this.name(u.owner)})`, desc: cap(this.place(u)), value: u.id, unit: u.id, hex: u.hex, depth: u.depth }));
  }

  /** Returns false if the card couldn't do anything, so it goes back to hand. */
  private async tactic(p: number, t: string): Promise<boolean> {
    const s = this.s, pl = this.pl(p), name = CARDS[t].name;
    const near = (u: Unit, n: number) => s.units.some(m => m.owner === p && R.dist(s, m.hex, u.hex) <= n);
    switch (t) {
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
        const held = R.heldBy(s, p), tiers = new Set(held.map(h => h.tier)).size, need = R.manyWaters(s);
        if (tiers >= 3 && held.length >= need[0]) await this.score(p, held.length >= need[1] ? 2 : 1, 'Many Waters');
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
