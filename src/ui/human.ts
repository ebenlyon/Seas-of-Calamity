import { Bot } from '../ai/ai';
import {
  CARDS, FACTIONS, ORDER_LIMIT, ORDER_NAMES, ORDER_TEXT, RES, RES_NAMES, RULES, STEPS, UNITS, starterOf, stepUnit, unlockCost,
} from '../engine/data';
import { TIER_NAMES, TIER_SHORT } from '../engine/map';
import * as R from '../engine/rules';
import type {
  Agent, BattleOption, DevAction, MoveAnswer, OrderKind, PickOption, PlanAnswer, RecruitAnswer, Request, ResId, Space, State, Unit,
} from '../engine/types';
import { DEPTH_COLORS, type Marker } from '../view/board';
import { art } from './art';
import { cardView, orderView, relicView, stats, tint, unitView } from './cards';
import { fill, h } from './dom';
import { placeName, type Hud } from './hud';
import { icon, price } from './icons';
import { play } from './sound';

type Done<T> = (v: T) => void;
type Of<K extends Request['kind']> = Extract<Request, { kind: K }>;

/** What the human players share: the screen, the clock and who is looking. */
export interface Table {
  hud: Hud;
  clock: boolean;
  /** More than one person is sharing this screen. */
  shared: boolean;
  /** Players who already used Held Breath this game. */
  breath: Set<number>;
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

  constructor(private t: Table) {}
  private get hud() { return this.t.hud; }
  private get board() { return this.t.hud.board; }

  async decide(req: Request, s: State, p: number): Promise<any> {
    const secret = req.kind === 'plan' || (req.kind === 'pick' && ['seen', 'swap'].includes(req.tag));
    if (this.t.shared) {
      if (secret && (req.kind === 'plan' || this.hud.viewer !== p)) await this.t.curtain(p, req.kind === 'plan' ? 'Your orders are secret.' : 'Only you should see this.');
      this.hud.viewer = secret ? p : null;
    } else this.hud.viewer = p;
    this.hud.update(s);
    this.hud.active(p);
    const a = await this.route(req, s, p);
    if (this.t.shared) { this.hud.viewer = null; this.hud.update(s); }
    this.t.onChoice(req, a);
    return a;
  }

  private route(req: Request, s: State, p: number): Promise<any> {
    switch (req.kind) {
      case 'loot': return this.loot(req, s, p);
      case 'develop': return this.develop(s, p);
      case 'plan': return this.plan(req, s, p);
      case 'move': return this.move(req, s, p);
      case 'battle': return this.battle(req, s, p);
      case 'recruit': return this.recruit(s, p);
      case 'free': return this.free(req, s, p);
      case 'pick': return this.pick(req, s, p);
    }
  }

  /** Runs one decision and tidies the board afterwards. */
  private ask<T>(run: (done: Done<T>) => void): Promise<T> {
    return new Promise<T>(resolve => {
      let over = false;
      run(v => {
        if (over) return;
        over = true;
        play.tap();
        this.board.mark([]);
        this.board.select([]);
        this.board.onPick = sp => { if (sp) this.hud.peek(sp); };
        this.hud.hideTip();
        this.hud.idle('The sea answers', '');
        resolve(v);
      });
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
        const swaps = can('swap') as { from: ResId; to: ResId }[];
        this.hud.panel({
          p, title: 'Develop', key: 'develop', note: 'Do as much as you can pay for, in any order.',
          body: [
            h('div.purse', null, RES.map(r => h('span', null, icon(r), h('b', null, pl.res[r]), h('small', null, RES_NAMES[r])))),
            h('h3', null, 'Your units'), h('div.ladder', { style: tint(pl.faction) }, ladder),
            h('h3', null, 'Faction shop', h('button.link', { disabled: !can('refresh').length, onclick: () => { this.open = ''; done({ a: 'refresh' }); } }, 'Swap all 3', price(RULES.refreshCost, pl.res))),
            h('div.shop', null, pl.shop.length ? pl.shop.map(c => h('button.mini', { style: tint(pl.faction), class: this.open === c ? 'on' : '', onclick: open(c) }, art('card', c, 160, 118), h('b', null, CARDS[c].name), price(CARDS[c].cost, pl.res))) : h('p.why', null, 'Your deck is empty.')),
            detail(),
            h('h3', null, 'Build and trade'),
            h('div.list', null,
              tool('build', `Build a ${f.building}`, RULES.buildingCost, R.isUsed(pl, 'build') ? 'One building per round' : R.buildSpots(s, p).length ? "You can't afford this yet" : 'Hold a free Shallows or Reef tile first'),
              pl.faction === 'reef' ? tool('grow', 'Grow Living Coral', RULES.coralCost, R.growSpots(s, p).length ? 'Each piece costs 1 coral' : 'Hold a tile to grow on or next to') : null,
              pl.faction === 'reef' ? tool('anemone', 'Plant an anemone', RULES.anemoneCost, R.anemoneSpots(s, p).length ? "You can't afford this yet" : 'Needs Living Coral without one') : null,
              h('div.market', { class: swaps.length ? '' : 'off' }, h('b', null, 'Reef Market'),
                !swaps.length ? h('small', null, R.isUsed(pl, 'swap') ? 'Used this round' : R.hasMarket(s, p) ? 'You need 2 matching resources' : 'Hold a reef tile to trade 2 for 1') : [
                  h('span', null, 'Give 2', RES.map(r => h('button', { class: give === r ? 'on' : '', disabled: pl.res[r] < 2, title: RES_NAMES[r], 'aria-label': `Give 2 ${RES_NAMES[r]}`, onclick: () => { give = r; draw(); } }, icon(r)))),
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

  // ------------------------------------------------------------------ plan

  private plan(req: Of<'plan'>, s: State, p: number) {
    const pl = s.players[p];
    return this.ask<PlanAnswer>(finish => {
      const slots: (OrderKind | null)[] = [null, null, null], tucked = new Map<number, number>(); // hand index → slot
      let left = req.seconds, timer = 0, at = 0;
      const clock = h('div.clock');
      const done = () => {
        clearInterval(timer);
        finish({ orders: slots, tactics: [...tucked].filter(([, i]) => slots[i]).map(([k, slot]) => ({ card: pl.hand[k], slot })) });
      };
      const tick = () => {
        fill(clock, icon('clock'), h('b', null, `${left}`), h('span.bar', null, h('i', { style: { width: `${Math.min(100, left / req.seconds * 100)}%` } })),
          this.t.breath.has(p) ? null : h('button.link', { title: 'Once per game', onclick: () => { this.t.breath.add(p); left += RULES.clock.heldBreath; tick(); } }, `Held Breath, +${RULES.clock.heldBreath}s`));
        clock.classList.toggle('late', left <= 10);
      };
      const used = (k: OrderKind) => slots.filter(x => x === k).length;
      const draw = () => {
        this.targets([], () => {});
        const free = slots.findIndex(x => !x);
        if (slots[at] && free >= 0) at = free;
        this.hud.panel({
          p, title: 'Plan three secret orders', key: 'plan',
          note: 'Everyone reveals order 1, then 2, then 3. Rivals act in between, so think ahead.',
          body: [
            this.t.clock ? clock : null,
            h('div.plan', null, slots.map((k, i) => h('button.slot', { class: `${k ? 'full' : ''} ${i === at ? 'on' : ''}`, onclick: () => { at = i; slots[i] = null; for (const [c, x] of tucked) if (x === i) tucked.delete(c); play.tap(); draw(); }, 'aria-label': k ? `Order ${i + 1}: ${ORDER_NAMES[k]}. Tap to clear` : `Order ${i + 1}: empty` },
              h('small', null, `Order ${i + 1}`), k ? orderView(k) : h('div.order.none', null, h('span', null, 'Choose')),
              h('small', null, [...tucked].filter(([, x]) => x === i).map(([c]) => CARDS[pl.hand[c]].name).join(', '))))),
            h('div.list', null, (Object.keys(ORDER_NAMES) as OrderKind[]).map(k => h('button.row.pickorder', { class: k, disabled: used(k) >= ORDER_LIMIT[k] || !slots.includes(null), onclick: () => { slots[at] = k; play.tap(); draw(); } },
              icon(k), h('span.grow', null, h('b', null, ORDER_NAMES[k]), h('small', null, ORDER_TEXT[k])), h('span.left', { title: 'Copies left' }, `${ORDER_LIMIT[k] - used(k)} left`)))),
            pl.hand.length ? [h('h3', null, 'Tuck a Tactic under an order'), pl.hand.map((c, k) => h('div.tuck', null,
              h('span.grow', null, h('b', null, CARDS[c].name), h('small', null, CARDS[c].text)),
              h('span', null, [0, 1, 2].map(i => h('button', { class: tucked.get(k) === i ? 'on' : '', 'aria-label': `Under order ${i + 1}`, disabled: !slots[i] || (tucked.get(k) === undefined && tucked.size >= RULES.maxTactics), onclick: () => { if (tucked.get(k) === i) tucked.delete(k); else tucked.set(k, i); play.tap(); draw(); } }, i + 1)))))] : null,
          ],
          foot: [
            h('button', { onclick: () => { const a = this.helper.decide(req, s, p) as PlanAnswer; [0, 1, 2].forEach(i => { slots[i] = a.orders[i] ?? null; }); tucked.clear(); for (const t of a.tactics) tucked.set(pl.hand.findIndex((c, k) => c === t.card && !tucked.has(k)), t.slot); draw(); } }, 'Suggest'),
            h('button.big', { disabled: slots.every(x => !x), onclick: done }, slots.includes(null) ? 'Lock in with gaps' : 'Lock in'),
          ],
        });
      };
      draw();
      if (this.t.clock) {
        tick();
        timer = window.setInterval(() => {
          if (!clock.isConnected && !document.querySelector('.modal')) { clearInterval(timer); return; }
          if (document.querySelector('.modal') || document.hidden) return; // reading the rules doesn't cost time
          left--;
          if (left <= 5 && left > 0) play.tick();
          if (left <= 0) done(); else tick();
        }, 1000);
      }
    });
  }

  // ------------------------------------------------------------------ move

  private move(req: Of<'move'>, s: State, p: number) {
    return this.ask<MoveAnswer | null>(done => {
      const pool = (sp: Space) => R.unitsAt(s, sp, p).filter(u => R.canMove(s, u) && (!req.from || req.from.includes(u.id)) && (req.mode !== 'voice' || u.def === 'brood'));
      const spaces = R.movableSpaces(s, p, req.mode).filter(sp => pool(sp).length);
      let from: Space | null = spaces.length === 1 ? spaces[0] : null, sel = new Set<number>(), depth: number | null = null;
      const near = (u: Unit) => (u.statue ? pool(u).filter(o => o.statue === u.statue) : [u]);
      const take = (sp: Space) => {
        from = sp; depth = null;
        const all = pool(sp);
        sel = new Set(all.map(u => u.id));
        // If they can't all go together, start with the largest group that can.
        if (!R.moveTargets(s, [...sel], req.mode).length) {
          const kinds = [...new Set(all.map(u => u.def))].map(d => all.filter(u => u.def === d).flatMap(near).map(u => u.id));
          sel = new Set(kinds.filter(ids => R.moveTargets(s, ids, req.mode).length).sort((a, b) => b.length - a.length)[0] ?? near(all[0]).map(u => u.id));
        }
      };
      if (from) take(from);
      const foot = () => [
        from && spaces.length > 1 ? h('button', { onclick: () => { from = null; draw(); } }, 'Other units') : null,
        req.optional ? h('button', { onclick: () => done(null) }, req.mode === 'split' ? 'Done' : 'Stay put') : null,
      ];
      const draw = () => {
        if (!from) {
          this.board.select([]);
          this.targets(spaces.map((sp, i) => ({ ...sp, label: `${i + 1}` })), sp => { take(sp); play.tap(); draw(); });
          this.hud.panel({
            p, title: req.title, note: req.note ?? 'Choose which units go.', key: 'move',
            body: h('div.list', null, spaces.map((sp, i) => h('button.row', { onclick: () => { take(sp); play.tap(); draw(); } }, h('span.num', { style: { '--d': DEPTH_COLORS[sp.depth] } }, i + 1),
              h('span.grow', null, h('b', null, names(pool(sp))), h('small', null, placeName(s, sp)))))),
            foot: foot(),
          });
          return;
        }
        const units = pool(from), all = R.moveTargets(s, [...sel], req.mode), depths = [...new Set(all.map(t => t.depth))].sort(), list = all.filter(t => depth === null || t.depth === depth);
        const me = from;
        this.board.select([...sel]);
        const go = (sp: Space) => done({ units: [...sel], to: { hex: sp.hex, depth: sp.depth } });
        const foe = (t: Space) => R.enemiesAt(s, t, p).length;
        this.board.mark(list.map(t => ({ hex: t.hex, depth: t.depth, strong: !!foe(t), label: foe(t) ? '!' : undefined })));
        this.board.onPick = sp => {
          if (!sp) return;
          if (list.some(t => R.sameSpace(t, sp))) go(sp);
          else if (!R.sameSpace(sp, me) && spaces.some(x => R.sameSpace(x, sp))) { take(sp); draw(); }
          else this.hud.peek(sp);
        };
        const sinks = all.some(t => t.depth > me.depth), stay = s.hexes[me.hex];
        this.hud.panel({
          p, title: req.title, key: 'move',
          note: req.note ?? (all.length ? 'Tap a highlighted space to go there. Rings show open water at that depth, and ! means enemies.' : "These units can't go anywhere together. Leave some behind."),
          body: [
            h('div.chips', null, units.map(u => h('button.chip', { style: tint(s.players[p].faction), class: sel.has(u.id) ? 'on' : '', 'aria-pressed': `${sel.has(u.id)}`, title: UNITS[u.def].name, onclick: () => { const g = near(u), on = sel.has(u.id); for (const x of g) if (on) sel.delete(x.id); else sel.add(x.id); play.tap(); draw(); } },
              art('unit', u.def, 120, 88), h('b', null, UNITS[u.def].name), u.hp < UNITS[u.def].hp ? h('small', null, `${u.hp} HP`) : null))),
            depths.length > 1 ? h('div.depths', { role: 'group', 'aria-label': 'Show targets at one depth' }, h('button', { class: depth === null ? 'on' : '', onclick: () => { depth = null; draw(); } }, 'All depths'),
              depths.map(d => h('button', { style: { '--d': DEPTH_COLORS[d] }, class: depth === d ? 'on' : '', onclick: () => { depth = d; draw(); } }, h('i'), TIER_SHORT[d]))) : null,
            stay.tier === me.depth && R.holder(s, stay) === p && sel.size === R.unitsAt(s, me, p).length ? h('p.why', null, 'If they all leave, you stop holding this tile.') : null,
            sinks || me.depth >= stay.tier ? null : h('p.why', null, 'Units in open water can fight, but they only loot and hold tiles on the floor.'),
          ],
          foot: foot(),
        });
      };
      draw();
    });
  }

  // ---------------------------------------------------------------- battle

  private battle(req: Of<'battle'>, s: State, p: number) {
    return this.ask<number | null>(done => {
      const o = req.options;
      const spots = o.filter((x, i) => o.findIndex(y => R.sameSpace(y.at, x.at)) === i).map(x => x.at);
      const label = (x: BattleOption) => `${spots.findIndex(sp => R.sameSpace(sp, x.at)) + 1}`;
      this.targets(spots.map((sp, i) => ({ ...sp, label: `${i + 1}`, color: '#ff7a86' })), sp => {
        const here = o.map((x, i) => ({ x, i })).filter(({ x }) => R.sameSpace(x.at, sp));
        if (here.length === 1) done(here[0].i); else this.hud.peek(sp);
      });
      this.hud.panel({
        p, title: req.title, note: 'Each side rolls a three-sided die and adds its strength. The higher total wins.', key: 'battle',
        body: h('div.list', null, o.map((x, i) => {
          const who = FACTIONS[s.players[x.target].faction];
          if (x.kind === 'clear') return h('button.row', { style: tint(who.id), onclick: () => done(i) }, h('span.num', null, label(x)), h('span.grow', null, h('b', null, `Clear ${x.what === 'building' ? `the ${who.building}` : x.what === 'anemone' ? 'the anemone' : 'the Living Coral'}`), h('small', null, 'No dice. Gain 1 Authority.')));
          const far = x.from.depth !== x.at.depth, A = R.unitsAt(s, x.from, p).filter(u => !R.outOfDepth(s, u) && (!far || u.def === 'needle')), D = R.unitsAt(s, x.at, x.target);
          const atk = R.strength(s, p, A, { attacking: true, openWater: x.at.depth !== s.hexes[x.at.hex].tier, lunge: s.players[p].round.lunge }).attack, dfn = R.strength(s, x.target, D, { attacking: false }).defense;
          const k = R.odds(atk, dfn, A.length, D.length), pc = (n: number) => `${Math.round(n * 100)}%`;
          return h('button.row.fight', { style: tint(who.id), onclick: () => done(i) }, h('span.num', null, label(x)),
            h('span.grow', null, h('b', null, names(D)), h('small', null, `${who.name}, ${placeName(s, x.at)}`),
              h('span.odds', { role: 'img', 'aria-label': `Win ${pc(k.win)}, tie ${pc(k.tie)}, lose ${pc(k.lose)}` }, h('i.w', { style: { width: pc(k.win) } }), h('i.t', { style: { width: pc(k.tie) } }), h('i.l', { style: { width: pc(k.lose) } })),
              h('small', null, `${pc(k.win)} to win, ${pc(k.tie)} tie. Attack ${atk} against defense ${dfn}. A win deals ${k.dmg}.`)));
        })),
        foot: req.optional ? h('button', { onclick: () => done(null) }, "Don't fight") : null,
      });
    });
  }

  // --------------------------------------------------------------- recruit

  private recruit(s: State, p: number) {
    const pl = s.players[p], sites = R.buildingsOf(s, p), types = R.recruitTypes(s, p), start = starterOf(pl.faction).id;
    return this.ask<RecruitAnswer | null>(done => {
      const picks: Record<number, string | null> = {};
      const nurseries = sites.filter(x => x.tier === 1 && !R.isUsed(pl, 'nursery') && R.placeSpots(s, p, start).includes(x));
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
          foot: [h('button', { onclick: () => done(null) }, 'Skip'), h('button.big', { onclick: () => done({ picks, nursery }) }, h('span', null, 'Recruit'), RES.some(r => pl.res[r] !== left()[r]) ? price(Object.fromEntries(RES.map(r => [r, pl.res[r] - left()[r]]))) : null)],
        });
      };
      draw();
    });
  }

  // ----------------------------------------------------------- free actions

  private free(req: Of<'free'>, s: State, p: number) {
    void s;
    return this.ask<number | null>(done => {
      this.targets([], () => {});
      const before = req.when === 'before';
      this.hud.panel({
        p, title: before ? 'Use an ability before your order?' : 'Anything else before you finish?', key: 'free', note: 'These are free.',
        body: h('div.list', null, req.options.map((o, i) => h('button.row', { onclick: () => done(i) }, o.relic ? art('relic', o.relic, 96, 96) : null, h('span.grow', null, h('b', null, o.label), h('small', null, o.desc))))),
        foot: h('button.big', { onclick: () => done(null) }, before ? 'Go to my order' : 'End my turn'),
      });
    });
  }

  private pick(req: Of<'pick'>, s: State, p: number) {
    return this.ask<number | null>(done => {
      const o = req.options, placed = o.filter(x => x.hex !== undefined);
      // Several options can share a space, such as two wounded units side by side.
      const spots: Space[] = [];
      for (const x of placed) if (!spots.some(sp => sp.hex === x.hex && sp.depth === x.depth)) spots.push({ hex: x.hex!, depth: x.depth! });
      const at = (x: PickOption) => spots.findIndex(sp => sp.hex === x.hex && sp.depth === x.depth);
      this.targets(spots.map((sp, i) => ({ ...sp, label: `${i + 1}` })), sp => {
        const here = o.map((x, i) => ({ x, i })).filter(({ x }) => x.hex === sp.hex && x.depth === sp.depth);
        if (here.length === 1) done(here[0].i); else this.hud.peek(sp);
      });
      this.board.select(o.flatMap(x => (x.unit !== undefined ? [x.unit] : [])));
      const cards = o.length <= 3 && o.every(x => x.relic || x.card);
      const say = req.tag === 'seen' ? null : req.optional ? (req.tag.startsWith('relic:') ? 'Keep it' : req.tag === 'slip' ? 'Stand and fight' : 'No thanks') : null;
      this.hud.panel({
        p, title: req.title, note: req.note, key: `pick:${req.tag}`,
        body: cards
          ? h('div.offer', null, o.map((x, i) => h('button.lift', { onclick: () => done(i), 'aria-label': x.label }, x.relic ? relicView(x.relic) : UNITS[x.card!] ? unitView(x.card!) : cardView(x.card!, { free: true }))))
          : h('div.list', null, o.map((x, i) => h('button.row', { onclick: () => done(i) },
            x.hex !== undefined ? h('span.num', { style: { '--d': DEPTH_COLORS[x.depth!] } }, at(x) + 1) : null,
            x.unit !== undefined ? art('unit', s.units.find(u => u.id === x.unit)?.def ?? 'brood', 96, 70) : null,
            h('span.grow', null, h('b', null, x.label), x.desc ? h('small', null, x.desc) : null)))),
        foot: say ? h('button', { onclick: () => done(null) }, say) : null,
      });
    });
  }
}

function names(us: Unit[]) {
  const n = new Map<string, number>();
  for (const u of us) n.set(u.def, (n.get(u.def) ?? 0) + 1);
  return [...n].map(([d, k]) => (k > 1 ? `${k} ${UNITS[d].name}` : UNITS[d].name)).join(', ');
}
