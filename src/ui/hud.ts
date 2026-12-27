import { FACTIONS, LOOT, ORDER_NAMES, RES, RES_NAMES, RULES, UNITS } from '../engine/data';
import { TIER_NAMES, TIER_SHORT } from '../engine/map';
import * as R from '../engine/rules';
import type { BattleReport, Phase, Space, State } from '../engine/types';
import { DEPTH_COLORS, type BoardView } from '../view/board';
import { art } from './art';
import { tint } from './cards';
import { fill, h, store, wait } from './dom';
import { icon } from './icons';
import { play } from './sound';

const PHASES: [Phase, string][] = [['tide', 'Tide'], ['develop', 'Develop'], ['plan', 'Plan'], ['resolve', 'Resolve'], ['end', 'End']];
export const PACE = { slow: 1.6, normal: 1, fast: 0.35 } as const;
export type Pace = keyof typeof PACE;

export const TIER_RULES = ['',
  'Nursery: once per round, a Recruit places 1 extra Starter unit at one of your buildings here.',
  'Reef Market: hold one to swap 2 resources for 1 and to buy a second shop card in Develop.',
  'Current: once per round, slide units at this depth to the next hex for free. No buildings here.',
  'Darkness: units not native to Twilight get -1 Attack each.',
  'Crushing pressure: only units with the Abyss in their range can enter.',
];

export const placeName = (s: State, sp: Space) => {
  const x = s.hexes[sp.hex];
  return sp.depth === x.tier ? (x.ruin ? 'Ruin in the Sunlight Zone' : TIER_NAMES[x.tier]) : `Open water, ${TIER_SHORT[sp.depth]} depth`;
};

function lootText(row: string[] | null) {
  if (!row) return '1 coral, no roll';
  return RES.filter(r => row.includes(r)).sort((a, b) => row.filter(x => x === b).length - row.filter(x => x === a).length)
    .map(r => `${row.filter(x => x === r).length * 10}% ${RES_NAMES[r]}`).join(', ');
}

/** Everything around the board: players, phase, tools, messages and the side panel. */
export class Hud {
  root = h('div.hud');
  panelEl = h('aside.panel', { 'aria-live': 'polite' });
  /** Whose private things may be shown; null hides everyone's. */
  viewer: number | null = null;
  pace: Pace = store.get<Pace>('pace', 'normal');
  onPlayer: (p: number) => void = () => {};
  private top = h('div.phasebar');
  private players = h('div.players');
  private feed = h('div.feed');
  private tip = h('div.tip');
  private tools = h('div.tools');
  private show = h('div.showcase');
  private tipKey = '';
  private depth: number | null = null;
  private rows: { el: HTMLElement; live: HTMLElement }[] = [];
  private seen = 0;
  s: State | null = null;

  constructor(host: HTMLElement, public board: BoardView, menu: HTMLElement[]) {
    this.root.append(this.top, this.players, this.tools, h('div.corner', null, menu), this.feed, this.panelEl, this.show, this.tip);
    host.append(this.root);
    this.drawTools();
    board.onHover = (sp, _u, x, y) => this.hover(sp, x, y);
  }

  private drawTools() {
    const view = (k: 'home' | 'top' | 'side', name: string) => h('button.tool', { title: name, 'aria-label': name, onclick: () => { this.board.view(k); play.tap(); } }, icon(k));
    fill(this.tools,
      h('div.toolrow', null, view('home', 'Table view'), view('top', 'View from above'), view('side', 'Side view: see the depths')),
      h('div.gauge', { role: 'group', 'aria-label': 'Show one depth' }, [1, 2, 3, 4, 5].map(d => h('button', {
        style: { '--d': DEPTH_COLORS[d] }, class: this.depth === d ? 'on' : '', title: TIER_RULES[d],
        onclick: () => { this.depth = this.depth === d ? null : d; this.board.showLayer(this.depth); this.drawTools(); play.tap(); },
      }, h('i'), TIER_SHORT[d]))));
  }

  start(s: State) {
    this.s = s;
    this.seen = s.log.length;
    this.depth = null;
    this.board.showLayer(null);
    this.drawTools();
    this.rows = s.players.map(p => {
      const live = h('div.live'), f = FACTIONS[p.faction];
      const el = h('button.player', { style: tint(p.faction), onclick: () => this.onPlayer(p.i), 'aria-label': `${f.name}: open details` }, art('leader', p.faction, 112, 112), live);
      return { el, live };
    });
    fill(this.players, this.rows.map(r => r.el));
    this.feed.replaceChildren();
    this.update(s);
  }

  update(s: State) {
    this.s = s;
    const at = PHASES.findIndex(p => p[0] === s.phase);
    fill(this.top, h('b', null, s.round ? `Round ${s.round}` : 'Setup'),
      h('ol', null, PHASES.map(([, name], i) => h('li', { class: i === at ? 'on' : i < at ? 'past' : '' }, name))),
      h('span.first', null, `First: ${FACTIONS[s.players[s.initiative].faction].name}`));
    for (const p of s.players) {
      const row = this.rows[p.i], f = FACTIONS[p.faction];
      if (!row) continue;
      const mine = this.viewer === p.i;
      fill(row.live,
        h('div.pname', null, f.name, p.name !== f.name ? h('small', null, p.name) : null),
        h('div.auth', { title: `Authority: ${p.authority} of ${RULES.winAt}` }, icon('authority'), h('b', null, p.authority),
          h('span.bar', null, h('i', { style: { width: `${Math.min(100, p.authority / RULES.winAt * 100)}%` } })), h('small', null, RULES.winAt)),
        h('div.res', null, RES.map(r => h('span', { title: RES_NAMES[r], class: p.res[r] ? '' : 'zero' }, icon(r), p.res[r])),
          p.relics.length ? h('span', { title: 'Relics' }, icon('relic'), p.relics.length) : null,
          p.hand.length ? h('span', { title: 'Tactics in hand' }, icon('card'), p.hand.length) : null,
          p.faction === 'lantern' ? h('span', { title: 'Glow' }, icon('glow'), `${p.glow}/${R.glowGoal(s, p.i)}`) : null),
        s.phase === 'resolve' || (s.phase === 'plan' && p.orders.length) ? h('div.slots', null, [0, 1, 2].map(i => {
          const o = p.orders[i], open = s.phase === 'resolve' && i <= s.slot;
          return h('span', { class: `${open && i === s.slot ? 'now' : ''} ${o ? '' : 'none'}`, title: open || mine ? (o ? ORDER_NAMES[o.kind] : 'No order') : 'Facedown' }, open || mine ? (o ? icon(o.kind) : null) : icon('back'));
        })) : null);
      row.el.classList.toggle('lead', p.authority > 0 && p.authority === Math.max(...s.players.map(x => x.authority)));
    }
    for (; this.seen < s.log.length; this.seen++) this.say(s.log[this.seen].text, s.log[this.seen].p);
  }

  active(p: number | null) { this.rows.forEach((r, i) => r.el.classList.toggle('active', i === p)); }

  /** A line in the running feed at the bottom of the screen. */
  private say(text: string, p: number | null) {
    if (/^Round \d+$/.test(text) || text.includes('(looting ')) return; // the board already shows these
    const el = h('div', { style: p === null || !this.s ? {} : tint(this.s.players[p].faction) }, text);
    this.feed.append(el);
    while (this.feed.children.length > 4) this.feed.firstChild!.remove();
    setTimeout(() => el.remove(), 7000);
  }

  // ------------------------------------------------------------- side panel

  /** Fill the side panel. Keeps the scroll position when the same panel is redrawn. */
  panel(o: { title: string; note?: string | null; p?: number | null; body?: any; foot?: any; key?: string }) {
    const old = this.panelEl.querySelector('.panel-body'), keep = o.key && this.panelEl.dataset.key === o.key ? old?.scrollTop ?? 0 : 0;
    this.panelEl.dataset.key = o.key ?? '';
    const pl = o.p !== undefined && o.p !== null && this.s ? this.s.players[o.p] : null;
    this.panelEl.className = 'panel';
    fill(this.panelEl,
      pl ? h('div.panel-who', { style: tint(pl.faction) }, FACTIONS[pl.faction].name, pl.name !== FACTIONS[pl.faction].name ? `, ${pl.name}` : '') : null,
      h('h2', null, o.title), o.note ? h('p.note', null, o.note) : null,
      h('div.panel-body', null, o.body ?? null), o.foot ? h('div.panel-foot', null, o.foot) : null);
    if (keep) this.panelEl.querySelector('.panel-body')!.scrollTop = keep;
  }
  /** The quiet version shown while someone else is acting. */
  idle(title: string, note = '') {
    this.panel({ title, note, foot: h('div.pace', null, h('span', null, 'Speed'), (Object.keys(PACE) as Pace[]).map(k => h('button', {
      class: this.pace === k ? 'on' : '', onclick: () => { this.pace = k; store.set('pace', k); this.idle(title, note); },
    }, k))) });
    this.panelEl.classList.add('idle');
  }
  rest(ms: number) { return wait(ms * PACE[this.pace]); }

  // ------------------------------------------------------------ moments

  float(sp: Space, content: Node | string, cls = '') {
    const at = this.board.screen(sp), el = h('div.float', { class: cls, style: { left: `${at.x}px`, top: `${at.y}px` } }, content);
    this.root.append(el);
    setTimeout(() => el.remove(), 1300);
  }
  pop(p: number, content: Node | string) {
    const el = h('div.pop', null, content);
    this.rows[p]?.el.append(el);
    setTimeout(() => el.remove(), 1500);
  }

  /** Hold a card up for everyone to see. */
  async present(card: HTMLElement, caption: string, ms = 1300) {
    fill(this.show, h('div.held', null, card, h('p', null, caption)));
    await this.rest(ms);
    this.show.replaceChildren();
  }

  /** Dice for one battle. Waits for a click when a person at this table is involved. */
  async battle(s: State, r: BattleReport, hold: boolean) {
    const side = (x: BattleReport['att'], role: string) => {
      const f = s.players[x.p].faction, names = new Map<string, number>();
      for (const u of x.units) names.set(u, (names.get(u) ?? 0) + 1);
      const die = h('div.die', { class: 'rolling' }, '?'), total = h('div.total', null, ' ');
      const el = h('div.side', { style: tint(f) },
        h('div.role', null, role), h('h3', null, FACTIONS[f].name),
        h('div.army', null, [...names].map(([u, n]) => h('span', { title: UNITS[u].name }, art('unit', u, 120, 88), n > 1 ? h('b', null, `×${n}`) : null))),
        h('div.sum', null, die, h('span', null, `+${x.bonus}`), x.extra ? h('span', { title: 'Relic die' }, `+${x.extra}`) : null), total,
        h('div.notes', null, x.notes.join(', ') || ' '));
      return { el, die, total, x };
    };
    const a = side(r.att, r.ambush ? 'Ambush' : 'Attack'), d = side(r.def, 'Defense');
    const out = h('div.outcome', null, ' '), box = h('div.duel', null, h('div.where', null, placeName(s, r.at)), h('div.sides', null, a.el, h('div.versus', null, icon('battle')), d.el), out);
    const cover = h('div.cover.soft', null, box);
    this.root.append(cover);
    try {
      play.dice();
      for (let i = 0; i < 6; i++) { a.die.textContent = `${1 + (i * 2) % 3}`; d.die.textContent = `${1 + (i + 1) % 3}`; await this.rest(80); }
      for (const x of [a, d]) { x.die.textContent = `${x.x.die}`; x.die.classList.remove('rolling'); x.total.textContent = `${x.x.total}`; }
      play.hit();
      const w = r.winner === null ? null : r.winner === r.att.p ? a : d;
      w?.el.classList.add('won');
      const hits = (n: number) => `${n} damage`;
      out.textContent = `${r.winner === null ? 'A tie.' : `${FACTIONS[s.players[r.winner].faction].name} wins.`} The attacker deals ${hits(r.dealtByAtt)}, the defender deals ${hits(r.dealtByDef)}.`;
      if (hold) await new Promise<void>(done => {
        const b = h('button.big', { onclick: () => done() }, 'Continue');
        box.append(b);
        b.focus();
      });
      else await this.rest(1700);
    } finally { cover.remove(); }
  }

  // ------------------------------------------------------------- tooltip

  private hover(sp: Space | null, x: number, y: number) {
    if (!sp || !this.s) { this.hideTip(); return; }
    const key = `${sp.hex}:${sp.depth}:${this.s.log.length}:${this.s.units.length}`;
    if (key !== this.tipKey) { this.tipKey = key; fill(this.tip, this.space(sp)); }
    this.tip.classList.add('on');
    const w = this.tip.offsetWidth, t = this.tip.offsetHeight;
    this.tip.style.left = `${Math.max(8, x + 18 + w > innerWidth ? x - w - 14 : x + 18)}px`;
    this.tip.style.top = `${Math.max(8, Math.min(innerHeight - t - 8, y + 14))}px`;
  }
  hideTip() { this.tip.classList.remove('on'); this.tipKey = ''; }
  /** Touch screens have no hover, so a tap shows the same details for a moment. */
  peek(sp: Space) { const at = this.board.screen(sp); this.hover(sp, at.x, at.y); }

  /** What is in one space, in words and numbers. */
  space(sp: Space): HTMLElement {
    const s = this.s!, x = s.hexes[sp.hex], floor = sp.depth === x.tier, who = floor ? R.holder(s, x) : null;
    const facts: any[] = [];
    if (floor) {
      if (x.building !== null) facts.push(`${FACTIONS[s.players[x.building].faction].building} (${FACTIONS[s.players[x.building].faction].name})`);
      if (x.coral) facts.push('Living Coral');
      if (x.anemone) facts.push('Anemone: stings the first enemy to arrive each round');
      if (x.cache) facts.push('Sunken cache: hold this tile in End to open it');
      if (x.mark !== null) facts.push(`${FACTIONS[s.players[x.mark].faction].name} is searching this ruin`);
      facts.push(`Loot: ${lootText(x.ruin ? null : LOOT[x.coral ? 2 : x.tier])}`);
    }
    if (this.viewer !== null && s.ambushes.some(a => a.owner === this.viewer && R.sameSpace(a, sp))) facts.push('Your Ambush waits here');
    const groups = s.players.map(p => ({ p, us: R.unitsAt(s, sp, p.i) })).filter(g => g.us.length);
    const above = s.units.filter(u => u.hex === sp.hex && u.depth !== sp.depth);
    return h('div', null, h('h4', { style: { '--d': DEPTH_COLORS[sp.depth] } }, placeName(s, sp)),
      who !== null ? h('p.held-by', null, `Held by ${FACTIONS[s.players[who].faction].name}`) : null,
      groups.map(({ p, us }) => {
        const st = R.strength(s, p.i, us, { attacking: false }), names = new Map<string, number>();
        for (const u of us) names.set(u.def, (names.get(u.def) ?? 0) + 1);
        return h('div.group', { style: tint(p.faction) },
          h('div', null, [...names].map(([d, n]) => `${n > 1 ? `${n} ` : ''}${UNITS[d].name}`).join(', ')),
          h('span.stats', null, h('b', null, icon('attack'), st.attack), h('b', null, icon('defense'), st.defense), h('b', null, icon('hp'), us.reduce((n, u) => n + u.hp, 0))),
          us.some(u => R.outOfDepth(s, u)) ? h('em', null, 'Out of Depth: can only swim up') : null,
          us.some(u => u.stuck >= s.round) ? h('em', null, "Can't move") : null);
      }),
      facts.map(f => h('p', null, f)),
      above.length ? h('p.dim', null, `Also in this hex: ${[...new Set(above.map(u => u.depth))].sort().map(d => `${above.filter(u => u.depth === d).length} at ${TIER_SHORT[d]} depth`).join(', ')}`) : null,
      h('p.dim', null, TIER_RULES[sp.depth]));
  }
}
