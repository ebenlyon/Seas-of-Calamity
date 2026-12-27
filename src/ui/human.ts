import { Bot } from '../ai/ai';
import { forecast } from '../ai/duel';
import * as B from '../engine/battle';
import {
  CARDS, COMMANDS, FACTIONS, PLEDGES, RELICS, RES, RES_NAMES, RULES, STEPS, TOKENS, UNITS, roleOf, starterOf, stepUnit, unlockCost,
} from '../engine/data';
import { TIER_NAMES, TIER_SHORT } from '../engine/map';
import * as R from '../engine/rules';
import { laneName } from '../engine/standoff';
import type {
  Agent, Battle, CommandAnswer, Cost, DevAction, MoveAnswer, MoveMode, PickOption, PlaceAnswer, RecruitAnswer, Request, Res, ResId, Space, SpendOption, State, Unit,
} from '../engine/types';
import { DEPTH_COLORS, type Marker } from '../view/board';
import { art } from './art';
import { cardView, relicView, stats, tint, unitView } from './cards';
import { h } from './dom';
import { placeName, roster, type Hud } from './hud';
import { icon, price } from './icons';
import { laneBoard } from './lanes';
import { play } from './sound';

type Done<T> = (v: T) => void;
type Of<K extends Request['kind']> = Extract<Request, { kind: K }>;

/** What the human players share: the screen and who is looking. */
export interface Table {
  hud: Hud;
  /** More than one person is sharing this screen. */
  shared: boolean;
  /** Hide the screen until the named player is holding it. */
  curtain: (p: number, why: string) => Promise<void>;
  /** Called just before a person's answer is handed to the rules. */
  onChoice: (req: Request, answer: any) => void;
}

/** A person at the screen: turns each request from the rules into buttons and highlights. */
export class Human implements Agent {
  human = true;
  private helper = new Bot('storm', () => 0.5);
  /** Which card or unit is open in Develop, kept while the phase goes on. */
  private open = '';
  private last = -1;
  /** The battle the computer is finishing on this person's behalf. */
  private auto: Battle | null = null;
  /** The clash whose empty lanes the computer is filling. */
  private fill: { b: Battle; clash: number } | null = null;
  /** Answers the open question the way the computer would. */
  private finish: (() => void) | null = null;

  constructor(private t: Table) {}
  private get hud() { return this.t.hud; }
  private get board() { return this.t.hud.board; }

  async decide(req: Request, s: State, p: number): Promise<any> {
    const b = s.battle, quick = b && (['place', 'spend', 'leave'].includes(req.kind) || (req.kind === 'pick' && ['flank', 'falselight', 'dim'].includes(req.tag)));
    if (quick && (this.auto === b || (req.kind === 'place' && this.fill?.b === b && this.fill.clash === b.clash))) return this.answer(req, this.helper.decide(req, s, p));
    const secret = req.kind === 'pledge';
    if (this.t.shared) {
      if (secret) await this.t.curtain(p, 'Your pledge is secret.');
      this.hud.viewer = secret ? p : null;
    } else this.hud.viewer = p;
    this.hud.update(s);
    this.hud.active(p);
    const a = await this.route(req, s, p);
    if (this.t.shared) { this.hud.viewer = null; this.hud.update(s); }
    return this.answer(req, a);
  }
  private answer(req: Request, a: any) { this.t.onChoice(req, a); return a; }

  private route(req: Request, s: State, p: number): Promise<any> {
    switch (req.kind) {
      case 'loot': return this.loot(req, s, p);
      case 'develop': return this.develop(s, p);
      case 'recruit': return this.recruit(req, s, p);
      case 'command': return this.command(req, s, p);
      case 'free': return this.free(req, s, p);
      case 'move': return this.move(req, s, p);
      case 'attack': return this.attack(req, s, p);
      case 'reinforce': return this.reinforce(req, s, p);
      case 'pledge': return this.pledge(req, s, p);
      case 'place': return this.place(req, s, p);
      case 'spend': return this.spend(req, s, p);
      case 'leave': return this.leave(req, s, p);
      case 'pick': return this.pick(req, s, p);
    }
  }

  /** Runs one decision and tidies the board afterwards. `auto` says how the computer would answer it. */
  private ask<T>(run: (done: Done<T>, auto: (f: () => T) => void) => void): Promise<T> {
    return new Promise<T>(resolve => {
      let over = false;
      const done = (v: T) => {
        if (over) return;
        over = true;
        this.finish = null;
        play.tap();
        this.board.mark([]);
        this.board.select([]);
        this.board.onPick = sp => { if (sp) this.hud.peek(sp); };
        this.hud.hideTip();
        this.hud.idle('The sea answers', '');
        resolve(v);
      };
      run(done, f => { this.finish = () => done(f()); });
    });
  }
  /** Highlight spaces. Tapping one runs `go`; tapping elsewhere shows what is there. */
  private targets(list: Marker[], go: (sp: Space) => void) {
    this.board.mark(list);
    this.board.onPick = sp => {
      if (!sp) { this.hud.hideTip(); return; }
      if (list.some(m => R.sameSpace(m, sp))) go(sp); else this.hud.peek(sp);
    };
  }

  // ------------------------------------------------------------------ tide

  private loot(req: Of<'loot'>, s: State, p: number) {
    return this.ask<number[]>(done => {
      const picked = new Set<number>(this.helper.decide(req, s, p));
      const draw = () => {
        const flip = (id: number) => {
          if (picked.has(id)) picked.delete(id); else { if (picked.size >= req.count) picked.delete([...picked][0]); picked.add(id); }
          play.tap(); draw();
        };
        this.targets(req.hexes.map((id, i) => ({ hex: id, depth: s.hexes[id].tier, label: `${i + 1}`, strong: picked.has(id) })), sp => flip(sp.hex));
        this.hud.panel({
          p, title: `Loot ${req.count} of your ${req.hexes.length} tiles`, key: 'loot',
          note: 'Your best tiles are already chosen. Change them here or on the board.',
          body: h('div.list', null, req.hexes.map((id, i) => {
            const x = s.hexes[id];
            return h('button.row', { class: picked.has(id) ? 'on' : '', 'aria-pressed': `${picked.has(id)}`, onclick: () => flip(id) }, h('span.num', { style: { '--d': DEPTH_COLORS[x.tier] } }, i + 1),
              h('span.grow', null, h('b', null, x.ruin ? 'Ruin' : TIER_NAMES[x.tier]), h('small', null, x.ruin ? 'Always 1 coral' : x.coral ? 'Loots like a reef tile' : ['', 'Mostly seaweed', 'Mostly coral', 'Mostly seaweed', 'Half volcanic rock', 'Mostly volcanic rock'][x.tier])),
              picked.has(id) ? icon('check') : null);
          })),
          foot: h('button.big', { disabled: picked.size < req.count, onclick: () => done([...picked]) }, picked.size < req.count ? `Choose ${req.count - picked.size} more` : 'Loot these tiles'),
        });
      };
      draw();
    });
  }

  // --------------------------------------------------------------- develop

  private develop(s: State, p: number) {
    const pl = s.players[p], f = FACTIONS[pl.faction];
    if (this.last !== s.round) { this.last = s.round; this.open = ''; }
    return this.ask<DevAction>(done => {
      const acts = R.devActions(s, p), can = (a: DevAction['a']) => acts.filter(x => x.a === a) as any[];
      let mode: { a: 'build' | 'grow' | 'anemone'; title: string } | null = null;
      let give: ResId | null = null;
      const draw = () => {
        if (mode) { place(mode); return; }
        this.targets([], () => {});
        const next = pl.step < 4 ? stepUnit(pl.faction, pl.step + 1) : null;
        if (!this.open) this.open = can('buy')[0]?.card && !can('unlock').length ? can('buy')[0].card : next?.id ?? pl.shop[0] ?? starterOf(pl.faction).id;
        const open = (id: string) => () => { this.open = id; play.tap(); draw(); };
        const ladder = [0, 1, 2, 3, 4].map(i => {
          const d = stepUnit(pl.faction, i), locked = i > pl.step;
          return h('button.step', { class: `${locked ? 'locked' : ''} ${this.open === d.id ? 'on' : ''}`, onclick: open(d.id), title: d.name, 'aria-label': `${d.name}${locked ? ', locked' : ''}` },
            art('unit', d.id, 120, 88), h('small', null, ['Start', 'Reef', 'Sunlight', 'Twilight', pl.faction === 'tidepool' ? 'Great' : 'Abyss'][i]));
        });
        const detail = () => {
          const id = this.open, u = UNITS[id];
          if (u && !u.shop) {
            const isNext = next?.id === id, cost = isNext ? unlockCost(pl.faction, u.step) : null;
            return h('div.detail', { style: tint(pl.faction) }, h('div.detail-head', null, h('b', null, u.name), stats(id)),
              h('p', null, `${u.creature[0].toUpperCase()}${u.creature.slice(1)}. ${u.range === 1 ? 'Swims at Shallows depth only' : `Swims down to ${TIER_SHORT[u.range]}`}.${u.native ? ' Native to Twilight.' : ''}`),
              h('p', null, h('b', null, `${roleOf(id).name}, speed ${roleOf(id).speed}. `), roleOf(id).text),
              u.bonus ? h('p', null, u.bonus) : null, u.penalty ? h('p.minus', null, u.penalty) : null,
              isNext ? h('button.big', { disabled: !can('unlock').length, onclick: () => done({ a: 'unlock' }) }, h('span', null, `Unlock, +${STEPS[u.step].authority} Authority`), price(cost!, pl.res)) : null,
              isNext && !can('unlock').length ? h('p.why', null, R.isUsed(pl, 'unlock') ? 'You already unlocked a unit this round.' : !R.canPay(pl, cost!) ? "You can't afford this yet." : 'It needs a building with room.') : null,
              !isNext && u.step > pl.step ? h('p.why', null, 'Unlock the earlier units first.') : null,
              u.step <= pl.step ? h('p.why', null, `Unlocked. You have ${R.count(s, p, id)} of ${u.cap} on the board.`) : null);
          }
          const c = CARDS[id];
          if (!c || !pl.shop.includes(id)) return h('div.detail', null, h('p', null, 'Choose a unit or a card to read it.'));
          const ok = can('buy').some(x => x.card === id), limit = R.buyLimit(s, p);
          const why = ok ? null : pl.round.bought >= limit ? (limit === 1 ? 'You bought your card this round. Hold a reef tile to buy a second one.' : 'You bought 2 cards this round.') : R.cardProblem(s, p, id) ?? "You can't afford this yet.";
          return h('div.detail', { style: tint(pl.faction) }, h('div.detail-head', null, h('b', null, c.name), c.type === 'unit' ? stats(id) : h('small', null, c.type === 'upgrade' ? 'Upgrade: lasts all game' : 'Tactic: one use, then back in the deck')),
            h('p', null, c.text), h('button.big', { disabled: !ok, onclick: () => done({ a: 'buy', card: id }) }, h('span', null, 'Buy'), price(c.cost, pl.res)), why ? h('p.why', null, why) : null);
        };
        const tool = (a: 'build' | 'grow' | 'anemone', name: string, cost: any, why: string) => {
          const n = can(a).length;
          return h('button.row', { disabled: !n, onclick: () => { mode = { a, title: name }; draw(); } }, h('span.grow', null, h('b', null, name), h('small', null, n ? `${new Set(can(a).map(x => x.hex)).size} place${n > 1 ? 's' : ''} to choose from` : why)), price(cost, pl.res));
        };
        const swaps = can('swap') as { from: ResId; to: ResId }[], rate = R.swapRate(s, p);
        this.hud.panel({
          p, title: 'Develop', key: 'develop', note: can('recruit').length && !R.isUsed(pl, 'recruit') ? 'Do as much as you can pay for, in any order. Your free Recruit is still waiting.' : 'Do as much as you can pay for, in any order.',
          body: [
            h('div.purse', null, RES.map(r => h('span', null, icon(r), h('b', null, pl.res[r]), h('small', null, RES_NAMES[r])))),
            can('recruit').length ? h('button.row.call', { onclick: () => done({ a: 'recruit' }) }, icon('recruit'), h('span.grow', null, h('b', null, R.isUsed(pl, 'recruit') ? 'Recruit again' : 'Recruit'), h('small', null, 'One unit at each of your buildings')), R.isUsed(pl, 'recruit') ? price(RULES.secondRecruit, pl.res) : h('span.price', null, 'Free')) : null,
            h('h3', null, 'Your units'), h('div.ladder', { style: tint(pl.faction) }, ladder),
            h('h3', null, 'Faction shop', h('button.link', { disabled: !can('refresh').length, onclick: () => { this.open = ''; done({ a: 'refresh' }); } }, 'Swap all 3', price(RULES.refreshCost, pl.res))),
            h('div.shop', null, pl.shop.length ? pl.shop.map(c => h('button.mini', { style: tint(pl.faction), class: this.open === c ? 'on' : '', onclick: open(c) }, art('card', c, 160, 118), h('b', null, CARDS[c].name), price(CARDS[c].cost, pl.res))) : h('p.why', null, 'Your deck is empty.')),
            detail(),
            h('h3', null, 'Build and trade'),
            h('div.list', null,
              tool('build', `Build a ${f.building}`, RULES.buildingCost, R.isUsed(pl, 'build') ? 'One building per round' : R.buildSpots(s, p).length ? "You can't afford this yet" : 'Hold a free Shallows or Reef tile first'),
              pl.faction === 'reef' ? tool('grow', 'Grow Living Coral', RULES.coralCost, R.growSpots(s, p).length ? 'Each piece costs 1 coral' : 'Hold a tile to grow on or next to') : null,
              pl.faction === 'reef' ? tool('anemone', 'Plant an anemone', RULES.anemoneCost, R.anemoneSpots(s, p).length ? "You can't afford this yet" : 'Needs Living Coral without one') : null,
              h('div.market', { class: swaps.length ? '' : 'off' }, h('b', null, 'Trade'),
                !swaps.length ? h('small', null, R.isUsed(pl, 'swap') ? 'Used this round' : `You need ${rate} matching resources${R.hasMarket(s, p) ? '' : ', or 2 while you hold a reef tile'}`) : [
                  h('span', null, `Give ${rate}`, RES.map(r => h('button', { class: give === r ? 'on' : '', disabled: pl.res[r] < rate, title: RES_NAMES[r], 'aria-label': `Give ${rate} ${RES_NAMES[r]}`, onclick: () => { give = r; draw(); } }, icon(r)))),
                  h('span', null, 'Take 1', RES.filter(r => r !== 'rock').map(r => h('button', { disabled: !give || give === r, title: RES_NAMES[r], 'aria-label': `Take 1 ${RES_NAMES[r]}`, onclick: () => done({ a: 'swap', from: give!, to: r }) }, icon(r)))),
                ])),
          ],
          foot: h('button.big', { onclick: () => done({ a: 'done' }) }, 'Finish developing'),
        });
      };
      const place = (m: NonNullable<typeof mode>) => {
        const list = can(m.a), hexes = [...new Set<number>(list.map(x => x.hex))];
        const free = (id: number) => list.find(x => x.hex === id && x.free) ?? list.find(x => x.hex === id);
        const cheap = (id: number) => (m.a === 'grow' ? R.freeGrowth(s, p, s.hexes[id]) : !!free(id).free);
        this.targets(hexes.map((id, i) => ({ hex: id, depth: s.hexes[id].tier, label: `${i + 1}` })), sp => done(free(sp.hex)));
        this.hud.panel({
          p, title: m.title, note: 'Choose a highlighted tile.', key: 'place',
          body: h('div.list', null, hexes.map((id, i) => h('button.row', { onclick: () => done(free(id)) }, h('span.num', { style: { '--d': DEPTH_COLORS[s.hexes[id].tier] } }, i + 1), h('span.grow', null, h('b', null, TIER_NAMES[s.hexes[id].tier]), h('small', null, cheap(id) ? 'Free this round' : ''))))),
          foot: h('button', { onclick: () => { mode = null; draw(); } }, 'Back'),
        });
      };
      draw();
    });
  }

  // --------------------------------------------------------------- recruit

  private recruit(req: Of<'recruit'>, s: State, p: number) {
    const pl = s.players[p], sites = R.buildingsOf(s, p), types = R.recruitTypes(s, p), start = starterOf(pl.faction).id;
    return this.ask<RecruitAnswer | null>(done => {
      const picks: Record<number, string | null> = {};
      const nurseries = req.again ? [] : sites.filter(x => x.tier === 1 && R.placeSpots(s, p, start).includes(x));
      let nursery: number | null = nurseries[0]?.id ?? null;
      const left = (skip = -1) => { const r = { ...pl.res }; for (const x of sites) if (x.id !== skip && picks[x.id]) for (const k of RES) r[k] -= UNITS[picks[x.id]!].recruit[k] ?? 0; return r; };
      const chosen = (t: string, skip = -1) => sites.filter(x => x.id !== skip && picks[x.id] === t).length;
      const ok = (hex: number, t: string) => { const r = left(hex); return R.placeSpots(s, p, t).some(x => x.id === hex) && R.supply(s, p, t) > chosen(t, hex) && RES.every(k => r[k] >= (UNITS[t].recruit[k] ?? 0)); };
      for (const x of sites) picks[x.id] = ok(x.id, start) ? start : null;
      const why = (hex: number, t: string) => (ok(hex, t) ? null : R.supply(s, p, t) <= chosen(t, hex) ? 'None left' : !R.placeSpots(s, p, t).some(x => x.id === hex) ? 'Hex is full' : null);
      const draw = () => {
        this.targets(sites.map((x, i) => ({ hex: x.id, depth: x.tier, label: `${i + 1}` })), sp => this.hud.peek(sp));
        this.hud.panel({
          p, title: 'Recruit at your buildings', key: 'recruit', note: 'One unit at each building. Starter units are free.',
          body: sites.map((x, i) => h('div.site', { style: tint(pl.faction) }, h('div', null, h('span.num', { style: { '--d': DEPTH_COLORS[x.tier] } }, i + 1), h('b', null, `${TIER_NAMES[x.tier]} ${FACTIONS[pl.faction].building}`)),
            h('div.chips', null, types.map(t => h('button.chip', { class: picks[x.id] === t ? 'on' : '', disabled: !ok(x.id, t), title: UNITS[t].name, 'aria-pressed': `${picks[x.id] === t}`, onclick: () => { picks[x.id] = picks[x.id] === t ? null : t; play.tap(); draw(); } }, art('unit', t, 120, 88), h('b', null, UNITS[t].name), why(x.id, t) ? h('small', null, why(x.id, t)) : price(UNITS[t].recruit)))),
            nurseries.includes(x) ? h('label.check', null, h('input', { type: 'radio', name: 'nursery', checked: nursery === x.id, onchange: () => { nursery = x.id; } }), `Nursery: 1 extra ${UNITS[start].name} here`) : null)),
          foot: h('button.big', { onclick: () => done({ picks, nursery }) }, h('span', null, 'Recruit'), RES.some(r => pl.res[r] !== left()[r]) ? price(Object.fromEntries(RES.map(r => [r, pl.res[r] - left()[r]]))) : null),
        });
      };
      draw();
    });
  }

  // -------------------------------------------------------------- commands

  /** Your turn in Maneuver: any free abilities, then one Command. */
  private command(req: Of<'command'>, s: State, p: number) {
    const pl = s.players[p], canBuy = !pl.commands && !R.isUsed(pl, 'extra') && R.canPay(pl, RULES.extraCommand);
    return this.ask<CommandAnswer>(done => {
      const groups = pl.commands ? R.spacesOf(s, p).filter(sp => R.fresh(s, sp, p)) : [];
      let hand = !this.t.shared;
      const powers = () => {
        const mine = req.free.filter(o => o.relic), open = req.free.filter(o => !o.relic), hidden = mine.length + req.tactics.length;
        return [
          open.length || hidden ? h('h3', null, 'Free, before your Command') : null,
          h('div.list', null,
            open.map(o => h('button.row', { onclick: () => done({ a: 'free', v: o.value }) }, h('span.grow', null, h('b', null, o.label), h('small', null, o.desc)))),
            !hidden ? null : !hand ? h('button.row', { onclick: () => { hand = true; list(); } }, icon('back'), h('span.grow', null, h('b', null, 'Look at my cards'), h('small', null, 'Relics and Tactics are secret, so ask the others to look away.'))) : [
              mine.map(o => h('button.row', { onclick: () => done({ a: 'free', v: o.value }) }, art('relic', o.relic!, 96, 96), h('span.grow', null, h('b', null, o.label), h('small', null, o.desc)))),
              req.tactics.map(c => h('button.row', { onclick: () => done({ a: 'tactic', card: c }) }, art('card', c, 96, 70), h('span.grow', null, h('b', null, CARDS[c].name), h('small', null, CARDS[c].text)))),
            ]),
        ];
      };
      const n = pl.commands, pass = () => done({ a: 'pass' });
      const foot = () => [
        canBuy ? h('button.big', { onclick: () => done({ a: 'buy' }) }, h('span', null, '1 more Command'), price(RULES.extraCommand)) : null,
        h('button', { title: COMMANDS.pass.text, onclick: pass }, n ? `Pass, keep ${n}` : 'End my round'),
      ];
      const list = () => {
        this.board.select([]);
        this.targets(groups.map((sp, i) => ({ ...sp, label: `${i + 1}` })), sp => { play.tap(); this.group(s, p, sp, groups, done, list); });
        this.hud.panel({
          p, title: n ? 'Your turn: give one Command' : 'Out of Commands', key: 'command',
          note: groups.length ? `You have ${n} left this round. Choose a fresh group to move, brace or clear with.` : n ? 'All your groups are spent. Kept Commands bring reinforcements to battles.' : 'You can still use free abilities.',
          body: [
            h('div.list', null, groups.map((sp, i) => h('button.row', { onclick: () => { play.tap(); this.group(s, p, sp, groups, done, list); } }, h('span.num', { style: { '--d': DEPTH_COLORS[sp.depth] } }, i + 1),
              h('span.grow', null, h('b', null, names(R.unitsAt(s, sp, p))), h('small', null, placeName(s, sp), R.contested(s, sp) ? h('em', null, ' with enemies') : null))))),
            powers(),
          ],
          foot: foot(),
        });
      };
      list();
    });
  }

  /** One group is chosen: show where it can go, and what else it can do. */
  private group(s: State, p: number, at: Space, groups: Space[], done: Done<CommandAnswer>, back: () => void) {
    const clear = R.clearable(s, at, p);
    this.choose({
      s, p, mode: 'move', from: at, spaces: groups, pool: sp => R.unitsAt(s, sp, p).filter(u => R.canMove(s, u)), title: 'Move, or dig in',
      go: (units, to) => done({ a: 'move', units, to }), other: sp => this.group(s, p, sp, groups, done, back),
      extra: h('div.list', null,
        clear ? h('button.row', { onclick: () => done({ a: 'clear', at }) }, icon('clear'), h('span.grow', null, h('b', null, `Clear the ${clear === 'coral' ? 'Living Coral' : clear}`), h('small', null, 'Removes it from this tile for 1 Authority.'))) : null,
        h('button.row', { onclick: () => done({ a: 'brace', at }) }, icon('brace'), h('span.grow', null, h('b', null, 'Brace here'), h('small', null, "+1 Defense in one lane each clash, but the group can't withdraw.")))),
      foot: () => h('button', { onclick: back }, 'Back'),
    });
  }

  private free(req: Of<'free'>, s: State, p: number) {
    void s;
    return this.ask<number | null>(done => {
      this.targets([], () => {});
      this.hud.panel({
        p, title: 'Ride the Current?', key: 'free', note: 'Free, right after your Command. Even spent units can go.',
        body: h('div.list', null, req.options.map((o, i) => h('button.row', { onclick: () => done(i) }, h('span.grow', null, h('b', null, o.label), h('small', null, o.desc))))),
        foot: h('button.big', { onclick: () => done(null) }, 'End my turn'),
      });
    });
  }

  // ------------------------------------------------------------------ move

  private move(req: Of<'move'>, s: State, p: number) {
    return this.ask<MoveAnswer | null>(done => {
      const pool = (sp: Space) => R.unitsAt(s, sp, p).filter(u => R.canMove(s, u) && (!req.from || req.from.includes(u.id)) && (req.mode !== 'voice' || u.def === 'brood'));
      const spaces = R.movableSpaces(s, p, req.mode).filter(sp => pool(sp).length);
      const stay = () => (req.optional ? h('button', { onclick: () => done(null) }, req.mode === 'split' ? 'Done' : 'Stay put') : null);
      const open = (sp: Space) => this.choose({
        s, p, mode: req.mode, from: sp, spaces, pool, title: req.title, note: req.note, go: (units, to) => done({ units, to }), other: open,
        foot: () => [spaces.length > 1 ? h('button', { onclick: list }, 'Other units') : null, stay()],
      });
      const list = () => {
        this.board.select([]);
        this.targets(spaces.map((sp, i) => ({ ...sp, label: `${i + 1}` })), sp => { play.tap(); open(sp); });
        this.hud.panel({
          p, title: req.title, note: req.note ?? 'Choose which units go.', key: 'move',
          body: h('div.list', null, spaces.map((sp, i) => h('button.row', { onclick: () => { play.tap(); open(sp); } }, h('span.num', { style: { '--d': DEPTH_COLORS[sp.depth] } }, i + 1),
            h('span.grow', null, h('b', null, names(pool(sp))), h('small', null, placeName(s, sp)))))),
          foot: stay(),
        });
      };
      if (spaces.length === 1) open(spaces[0]); else list();
    });
  }

  /** Pick units from one space and send them somewhere. */
  private choose(o: {
    s: State; p: number; mode: MoveMode; from: Space; spaces: Space[]; pool: (sp: Space) => Unit[]; title: string; note?: string;
    go: (units: number[], to: Space) => void; other: (sp: Space) => void; extra?: HTMLElement; foot: () => any;
  }) {
    const { s, p, mode, from } = o, units = o.pool(from);
    const near = (u: Unit) => (u.statue ? units.filter(x => x.statue === u.statue) : [u]);
    let sel = new Set(units.map(u => u.id)), depth: number | null = null;
    // If they can't all go together, start with the largest group that can.
    if (units.length && !R.moveTargets(s, [...sel], mode).length) {
      const kinds = [...new Set(units.map(u => u.def))].map(d => units.filter(u => u.def === d).flatMap(near).map(u => u.id));
      sel = new Set(kinds.filter(ids => R.moveTargets(s, ids, mode).length).sort((a, b) => b.length - a.length)[0] ?? near(units[0]).map(u => u.id));
    }
    const draw = () => {
      const all = R.moveTargets(s, [...sel], mode), depths = [...new Set(all.map(t => t.depth))].sort(), list = all.filter(t => depth === null || t.depth === depth);
      this.board.select([...sel]);
      const foe = (t: Space) => R.enemiesAt(s, t, p).length;
      this.board.mark(list.map(t => ({ hex: t.hex, depth: t.depth, strong: !!foe(t), label: foe(t) ? '!' : undefined })));
      this.board.onPick = sp => {
        if (!sp) return;
        if (list.some(t => R.sameSpace(t, sp))) o.go([...sel], { hex: sp.hex, depth: sp.depth });
        else if (!R.sameSpace(sp, from) && o.spaces.some(x => R.sameSpace(x, sp))) { play.tap(); o.other(sp); }
        else this.hud.peek(sp);
      };
      const tile = s.hexes[from.hex];
      this.hud.panel({
        p, title: o.title, key: 'move',
        note: o.note ?? (all.length ? 'Tap a highlighted space to go there. Rings show open water at that depth, and ! means enemies.' : units.length ? "These units can't go anywhere together. Leave some behind." : "These units can't move this round."),
        body: [
          units.length ? h('div.chips', null, units.map(u => h('button.chip', { style: tint(s.players[p].faction), class: sel.has(u.id) ? 'on' : '', 'aria-pressed': `${sel.has(u.id)}`, title: UNITS[u.def].name, onclick: () => { const g = near(u), on = sel.has(u.id); for (const x of g) if (on) sel.delete(x.id); else sel.add(x.id); play.tap(); draw(); } },
            art('unit', u.def, 120, 88), h('b', null, UNITS[u.def].name), u.hp < UNITS[u.def].hp ? h('small', null, `${u.hp} HP`) : null))) : null,
          depths.length > 1 ? h('div.depths', { role: 'group', 'aria-label': 'Show targets at one depth' }, h('button', { class: depth === null ? 'on' : '', onclick: () => { depth = null; draw(); } }, 'All depths'),
            depths.map(d => h('button', { style: { '--d': DEPTH_COLORS[d] }, class: depth === d ? 'on' : '', onclick: () => { depth = d; draw(); } }, h('i'), TIER_SHORT[d]))) : null,
          tile.tier === from.depth && R.holder(s, tile) === p && sel.size === R.unitsAt(s, from, p).length ? h('p.why', null, 'If they all leave, you stop holding this tile.') : null,
          o.extra ? [h('h3', null, 'Or stay in this space'), o.extra] : null,
        ],
        foot: o.foot(),
      });
    };
    draw();
  }

  // -------------------------------------------------------------- standoffs

  private look(sp: Space) { if (!this.board.sees(sp.hex)) this.board.focus(sp.hex); }

  /** Who one side has here, for the choices before a battle. */
  private army(s: State, at: Space, p: number) {
    return h('div.group', { style: tint(s.players[p].faction) }, h('b', null, FACTIONS[s.players[p].faction].name), roster(s, R.unitsAt(s, at, p)));
  }
  private odds(s: State, at: Space, att: number, def: number, p: number) {
    const f = forecast(s, at, R.unitsAt(s, at, att).filter(u => !R.outOfDepth(s, u)), R.unitsAt(s, at, def)), me = p === att ? 0 : 1, n = (x: number) => (Math.round(x) === 0 ? 'nothing' : Math.round(x) === 1 ? '1 unit' : `${Math.round(x)} units`);
    return `${f.win === me ? 'Likely win' : f.win === null ? 'Could go either way' : 'Likely loss'}. You might lose ${n(f.lost[me])}, they might lose ${n(f.lost[1 - me])}.`;
  }

  private attack(req: Of<'attack'>, s: State, p: number) {
    this.look(req.at);
    return this.ask<number | null>(done => {
      this.board.mark([{ ...req.at, color: '#ff7a86', strong: true }]);
      this.hud.panel({
        p, title: 'Attack here?', key: 'attack', note: `${placeName(s, req.at)}. The forecast leaves out pledges, cards and relics.`,
        body: [this.army(s, req.at, p), req.foes.map(o => [this.army(s, req.at, o),
          h('button.big.wide', { onclick: () => done(o) }, `Attack ${FACTIONS[s.players[o].faction].name}`), h('p.why', null, this.odds(s, req.at, p, o, p))])],
        foot: h('button', { title: 'Nobody holds a tile while enemies share it', onclick: () => done(null) }, "Don't attack"),
      });
    });
  }

  private reinforce(req: Of<'reinforce'>, s: State, p: number) {
    const b = s.battle!, side = b.sides[0].p === p ? 0 : 1, foe = b.sides[1 - side].p;
    return this.ask<{ units: number[] } | null>(done => {
      let k = 0, sel = new Set<number>();
      const take = (i: number) => { k = i; const o = req.options[i]; sel = new Set(); for (const id of o.units) if (R.helpOk(s, o, [...sel, id])) sel.add(id); };
      take(0);
      const draw = () => {
        const o = req.options[k];
        this.board.select([...sel]);
        this.targets([...req.options.map((x, i) => ({ ...x.from, label: `${i + 1}`, strong: i === k })), { ...req.at, color: '#ff7a86' }], sp => { const i = req.options.findIndex(x => R.sameSpace(x.from, sp)); if (i >= 0) { take(i); play.tap(); draw(); } });
        this.hud.panel({
          p, title: 'Bring reinforcements?', key: 'reinforce', note: `Uses 1 of the ${s.players[p].commands} Command${s.players[p].commands === 1 ? '' : 's'} you kept. They come from right next to the battle.`,
          body: [
            this.army(s, req.at, p), this.army(s, req.at, foe), h('p.why', null, `As it stands: ${this.odds(s, req.at, b.sides[0].p, b.sides[1].p, p).toLowerCase().replace('. you', '. You')}`),
            req.options.length > 1 ? h('div.depths', null, req.options.map((x, i) => h('button', { style: { '--d': DEPTH_COLORS[x.from.depth] }, class: i === k ? 'on' : '', onclick: () => { take(i); play.tap(); draw(); } }, h('i'), `Group ${i + 1}`))) : null,
            h('p.why', null, `From ${placeName(s, o.from)}, up to ${o.max}:`),
            h('div.chips', null, o.units.map(id => { const u = B.unitOf(s, id)!, on = sel.has(id); return h('button.chip', { style: tint(s.players[p].faction), class: on ? 'on' : '', disabled: !on && !R.helpOk(s, o, [...sel, id]), 'aria-pressed': `${on}`, onclick: () => { if (on) sel.delete(id); else sel.add(id); play.tap(); draw(); } }, art('unit', u.def, 120, 88), h('b', null, UNITS[u.def].name)); })),
          ],
          foot: [h('button', { onclick: () => done(null) }, 'No help'), h('button.big', { disabled: !sel.size, onclick: () => done({ units: [...sel] }) }, 'Bring them')],
        });
      };
      draw();
    });
  }

  private pledge(req: Of<'pledge'>, s: State, p: number) {
    const b = s.battle!, pl = s.players[p], foe = b.sides[b.sides[0].p === p ? 1 : 0].p;
    return this.ask<Cost>(done => {
      const give: Res = { seaweed: 0, coral: 0, rock: 0, gold: 0 };
      const draw = () => {
        const n = R.total(give);
        this.targets([{ ...req.at, color: '#ff7a86' }], sp => this.hud.peek(sp));
        this.hud.panel({
          p, title: `Pledge up to ${req.max} resource${req.max === 1 ? '' : 's'}`, key: 'pledge', note: 'Both sides choose in secret, then reveal together. Whatever you pledge is spent, even if you never use it.',
          body: [
            req.seen ? h('p.seen', null, 'Veiled Cuttle saw their pledge: ', price(req.seen)) : null,
            h('div.list', null, RES.map(r => h('div.row', null, icon(r), h('span.grow', null, h('b', null, PLEDGES[r].name), h('small', null, PLEDGES[r].text)),
              h('span.stepper', null, h('button', { 'aria-label': `Less ${RES_NAMES[r]}`, disabled: !give[r], onclick: () => { give[r]--; play.tap(); draw(); } }, '−'), h('b', null, give[r]),
                h('button', { 'aria-label': `More ${RES_NAMES[r]}`, disabled: n >= req.max || give[r] >= pl.res[r], onclick: () => { give[r]++; play.tap(); draw(); } }, '+'))))),
            this.army(s, req.at, p), this.army(s, req.at, foe), h('p.why', null, this.odds(s, req.at, b.sides[0].p, b.sides[1].p, p)),
          ],
          foot: [h('button', { onclick: () => { Object.assign(give, { seaweed: 0, coral: 0, rock: 0, gold: 0 }, this.helper.decide(req, s, p) ?? {}); draw(); } }, 'Suggest'), h('button.big', { onclick: () => done(give) }, n ? 'Lock in' : 'Pledge nothing')],
        });
      };
      draw();
    });
  }

  // --------------------------------------------------------------- battles

  private sideOf(s: State, p: number): 0 | 1 { return s.battle!.sides[0].p === p ? 0 : 1; }
  private hurry(s: State) { return h('button.link', { title: 'Places, spends and strikes for you until this battle ends', onclick: () => { this.auto = s.battle; this.finish?.(); } }, 'Play this battle for me'); }

  private place(req: Of<'place'>, s: State, p: number) {
    const b = s.battle!, me = this.sideOf(s, p), spare = B.reserve(s, b, me), tip = this.helper.decide({ kind: 'place', optional: false }, s, p) as PlaceAnswer | null;
    return this.ask<PlaceAnswer | null>((done, auto) => {
      auto(() => this.helper.decide(req, s, p));
      let sel = new Set(tip?.units ?? [spare[0].id]);
      const tap = (u: Unit) => {
        if (sel.has(u.id) && sel.size > 1) sel.delete(u.id);
        else if (B.schools(u) && sel.size < 3 && [...sel].every(id => B.schools(B.unitOf(s, id)!))) sel.add(u.id);
        else sel = new Set([u.id]);
        play.tap(); draw();
      };
      const draw = () => {
        this.board.select([...sel]);
        this.targets([], () => {});
        this.hud.panel({
          p, title: `Clash ${b.clash} of ${b.clashes}: fill your lanes`, key: 'place', note: 'Choose a fighter below, then a lane. A fighter with nobody in front of it flanks.',
          body: [
            laneBoard(s, b, { me, ghost: [...sel], best: tip && [...sel].sort().join() === [...tip.units].sort().join() ? { side: me, lane: tip.lane } : null, hot: (side, i) => side === me && !b.sides[me].lanes[i], tap: (_, lane) => done({ lane, units: [...sel] }) }),
            h('h3', null, 'Your reserve', this.hurry(s)),
            h('div.chips', null, spare.map(u => h('button.chip', { style: tint(s.players[p].faction), class: sel.has(u.id) ? 'on' : '', 'aria-pressed': `${sel.has(u.id)}`, title: `${roleOf(u.def).name}. ${roleOf(u.def).text}`, onclick: () => tap(u) }, art('unit', u.def, 120, 88), h('b', null, UNITS[u.def].name), h('small', null, `${roleOf(u.def).name}${u.hp < UNITS[u.def].hp ? `, ${u.hp} HP` : ''}`)))),
            spare.filter(B.schools).length > 1 ? h('p.why', null, 'Up to 3 schooling units can share a lane as one fighter.') : null,
          ],
          foot: [
            req.optional ? h('button', { onclick: () => done(null) }, 'Hold back the rest') : null,
            h('button', { onclick: () => { this.fill = { b, clash: b.clash }; done(this.helper.decide(req, s, p)); } }, 'Place the rest for me'),
          ],
        });
      };
      draw();
    });
  }

  private spend(req: Of<'spend'>, s: State, p: number) {
    const b = s.battle!, me = this.sideOf(s, p), o = req.options;
    return this.ask<number | null>((done, auto) => {
      auto(() => this.helper.decide(req, s, p));
      const secret = (id: string) => this.t.shared && /^(card|relic):/.test(id), all = [...new Set(o.map(x => x.id))];
      let hand = !all.some(secret), cur: string | null = null, tip: SpendOption | null = null, note = 'Play one thing, then the other side gets a turn. Press Done when you are happy with your lanes.';
      const whole = (id: string) => id === 'card:baitball' || id === 'card:dim';
      const draw = () => {
        const ids = all.filter(id => hand || !secret(id));
        if (!cur || !ids.includes(cur)) cur = ids.find(id => !whole(id)) ?? null;
        const opts = o.filter(x => x.id === cur), foes = cur === 'card:undertow', side = foes ? (me ? 0 : 1) : me;
        this.targets([], () => {});
        this.hud.panel({
          p, title: `Clash ${b.clash} of ${b.clashes}: get ready to strike`, key: 'spend', note,
          body: [
            laneBoard(s, b, { me, best: tip && tip.id === cur && tip.lane2 === undefined ? { side, lane: tip.lane } : null, hot: (q, i) => cur !== 'gold' && q === side && opts.some(x => x.lane === i), tap: (_, i) => done(o.indexOf(opts.find(x => x.lane === i)!)) }),
            h('h3', null, 'What you can play', this.hurry(s)),
            h('div.list', null, ids.map(id => {
              const x = playInfo(id), swap = id === 'gold' && cur === id ? o.filter(y => y.id === id) : [];
              return [h('button.row', { class: cur === id ? 'on' : '', onclick: () => { if (whole(id)) { done(o.findIndex(y => y.id === id)); return; } cur = id; play.tap(); draw(); } }, x.pic, h('span.grow', null, h('b', null, x.name), h('small', null, cur === id && !whole(id) && id !== 'gold' ? `${x.text}. Now tap a lane.`.replace('..', '.') : x.text))),
                swap.length ? h('div.depths', null, swap.map(y => h('button', { onclick: () => done(o.indexOf(y)) }, `Swap ${laneName(y.lane, b.sides[me].lanes.length)} and ${laneName(y.lane2!, b.sides[me].lanes.length)}`))) : null];
            }), hand ? null : h('button.row', { onclick: () => { hand = true; draw(); } }, icon('back'), h('span.grow', null, h('b', null, 'Look at my cards'), h('small', null, 'Relics and Tactics are secret.')))),
          ],
          foot: [
            h('button', { onclick: () => { const i = this.helper.decide(req, s, p) as number | null; tip = i === null ? null : o[i]; if (tip) { cur = tip.id; if (secret(cur)) hand = true; note = `Try ${playInfo(cur).name}${whole(cur) ? '' : tip.lane2 === undefined ? ` in the ${laneName(tip.lane, b.sides[me].lanes.length)} lane` : `: swap ${laneName(tip.lane, b.sides[me].lanes.length)} and ${laneName(tip.lane2, b.sides[me].lanes.length)}`}.`; } else note = 'Nothing here would help much. Press Done.'; draw(); } }, 'Suggest'),
            h('button.big', { onclick: () => done(null) }, 'Done'),
          ],
        });
      };
      draw();
    });
  }

  private leave(req: Of<'leave'>, s: State, p: number) {
    const b = s.battle!, me = this.sideOf(s, p), kelp = b.sides[me].pledge.seaweed;
    return this.ask<boolean>((done, auto) => {
      auto(() => this.helper.decide(req, s, p));
      this.targets(req.dests.map(d => ({ ...d })), sp => this.hud.peek(sp));
      this.hud.panel({
        p, title: 'Fight on, or break off?', key: 'leave', note: `Clash ${b.clash} of ${b.clashes} is over. ${kelp ? 'Your kelp hides a retreat, so it costs no damage.' : 'If you leave, one of your units takes a parting hit.'} Leaving loses the battle.`,
        body: laneBoard(s, b, { me }), foot: [h('button', { onclick: () => done(true) }, 'Break off'), h('button.big', { onclick: () => done(false) }, 'Fight on')],
      });
    });
  }

  // ----------------------------------------------------------------- picks

  private pick(req: Of<'pick'>, s: State, p: number) {
    return this.ask<number | null>((done, auto) => {
      const o = req.options, placed = o.filter(x => x.hex !== undefined);
      // Several options can share a space, such as two wounded units side by side.
      const spots: Space[] = [];
      for (const x of placed) if (!spots.some(sp => sp.hex === x.hex && sp.depth === x.depth)) spots.push({ hex: x.hex!, depth: x.depth! });
      const at = (x: PickOption) => spots.findIndex(sp => sp.hex === x.hex && sp.depth === x.depth);
      const b = s.battle, fighting = b && b.step !== 'done' && b.clash > 0 && b.sides.some(x => x.p === p), me = fighting ? this.sideOf(s, p) : 0;
      if (fighting) auto(() => this.helper.decide(req, s, p));
      if (spots.length && !fighting) this.look(spots[0]);
      this.targets(spots.map((sp, i) => ({ ...sp, label: `${i + 1}` })), sp => {
        const here = o.map((x, i) => ({ x, i })).filter(({ x }) => x.hex === sp.hex && x.depth === sp.depth);
        if (here.length === 1) done(here[0].i); else this.hud.peek(sp);
      });
      this.board.select(o.flatMap(x => (x.unit !== undefined ? [x.unit] : [])));
      const cards = o.length <= 3 && o.every(x => x.relic || x.card), flank = req.tag === 'flank';
      const say = req.optional ? { withdraw: 'Stand and fight', slip: 'Stand and fight', falselight: 'Leave them', cutrun: 'Stay here' }[req.tag] ?? 'No thanks' : null;
      // The space being settled, or who is in each space when choosing the order.
      const there = (sp: Space) => [...new Set(R.unitsAt(s, sp).map(u => u.owner))].map(q => `${FACTIONS[s.players[q].faction].name} (${R.unitsAt(s, sp, q).length})`).join(' and ');
      this.hud.panel({
        p, title: req.title, note: req.note, key: `pick:${req.tag}`,
        body: [
          fighting ? laneBoard(s, b, { me, hot: (side, i) => flank && side !== me && o.some(x => x.value === i), tap: (_, i) => done(o.findIndex(x => x.value === i)) }) : null,
          req.tag === 'withdraw' && s.standoff ? [...new Set(R.unitsAt(s, s.standoff).map(u => u.owner))].map(q => this.army(s, s.standoff!, q)) : null,
          fighting || req.tag === 'withdraw' ? h('h3', null, flank ? 'Lanes it can reach' : req.tag === 'withdraw' ? 'Withdraw to' : 'Choose') : null,
          cards
            ? h('div.offer', null, o.map((x, i) => h('button.lift', { onclick: () => done(i), 'aria-label': x.label }, x.relic ? relicView(x.relic) : UNITS[x.card!] ? unitView(x.card!) : cardView(x.card!, { free: true }))))
            : h('div.list', null, o.map((x, i) => h('button.row', { onclick: () => done(i) },
              x.hex !== undefined ? h('span.num', { style: { '--d': DEPTH_COLORS[x.depth!] } }, at(x) + 1) : null,
              x.unit !== undefined ? art('unit', s.units.find(u => u.id === x.unit)?.def ?? 'brood', 96, 70) : null,
              h('span.grow', null, h('b', null, x.label), x.desc || req.tag === 'order' ? h('small', null, x.desc ?? there(x.value)) : null)))),
        ],
        foot: say ? h('button', { onclick: () => done(null) }, say) : null,
      });
    });
  }
}

/** Name, words and picture for something played in the Spend step. */
function playInfo(id: string): { name: string; text: string; pic: any } {
  const [kind, key] = id.split(':');
  if (kind === 'relic') return { ...RELICS[key], pic: art('relic', key, 96, 96) };
  if (kind === 'card') return { ...CARDS[key], pic: art('card', key, 96, 70) };
  if (id in PLEDGES) return { name: `${PLEDGES[id as ResId].name} (${RES_NAMES[id as ResId]})`, text: PLEDGES[id as ResId].text, pic: icon(id) };
  return { ...TOKENS[id], pic: icon(/Attack/.test(TOKENS[id].text) ? 'attack' : 'defense') };
}

function names(us: Unit[]) {
  const n = new Map<string, number>();
  for (const u of us) n.set(u.def, (n.get(u.def) ?? 0) + 1);
  return [...n].map(([d, k]) => (k > 1 ? `${k} ${UNITS[d].name}` : UNITS[d].name)).join(', ');
}
