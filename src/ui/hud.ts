import { FACTIONS, LOOT, RES, RES_NAMES, RULES, UNITS, roleOf } from '../engine/data';
import { TIER_NAMES, TIER_SHORT } from '../engine/map';
import * as R from '../engine/rules';
import type { Battle, Phase, Space, State, Unit } from '../engine/types';
import { DEPTH_COLORS, type BoardView } from '../view/board';
import { art } from './art';
import { stats, tint } from './cards';
import { fill, h, store, wait } from './dom';
import { icon } from './icons';
import { laneBoard } from './lanes';
import { play } from './sound';

const PHASES: [Phase, string][] = [['tide', 'Tide'], ['develop', 'Develop'], ['maneuver', 'Maneuver'], ['standoff', 'Standoff'], ['end', 'End']];
export const PACE = { slow: 1.6, normal: 1, fast: 0.35 } as const;
export type Pace = keyof typeof PACE;

export const TIER_RULES = ['',
  `Nursery: your free Recruit places 1 extra Starter unit at one of your buildings here. Battles on these tiles have ${RULES.crampedLanes} lanes instead of ${RULES.lanes}.`,
  `Reef Market: hold one to trade ${RULES.marketRate} resources for 1 instead of ${RULES.swapRate}, and to buy a second shop card. Cover: the defender on a reef tile gets +1 Defense in one lane.`,
  'Current: once per round, right before or after a Command, slide units at this depth to the next hex for free, even spent ones. No buildings here.',
  `Darkness: units not native to Twilight get -1 Attack each. These tiles count ${RULES.dominionTwilight} toward Dominion.`,
  'Crushing pressure: only units with the Abyss in their range can enter.',
];

/** One line for each kind of unit in a group, with its numbers as they are in this spot. */
export const roster = (s: State, us: Unit[]) => [...new Set(us.map(u => u.def))].map(d => {
  const n = us.filter(u => u.def === d), lost = n.reduce((k, u) => k + UNITS[d].hp - u.hp, 0);
  return h('div.army-line', null, h('span.grow', null, n.length > 1 ? `${n.length} ` : '', UNITS[d].name, lost ? h('em', null, ` ${lost} damage`) : null),
    stats(d, { atk: R.unitAttack(s, n[0]), def: R.unitDefense(s, n[0]), hp: UNITS[d].hp }), h('span', { title: 'Speed' }, icon('speed'), roleOf(d).speed));
});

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
        s.phase === 'maneuver' || s.phase === 'standoff' ? h('div.commands', null,
          Array.from({ length: Math.max(p.commands, RULES.commands) }, (_, i) => h('i', { class: i < p.commands ? 'on' : '' })),
          h('small', null, p.commands ? `${p.commands} ${p.passed ? 'kept' : 'left'}` : p.passed ? 'Finished' : 'None left'),
          s.tide === p.i ? h('span', { title: 'Tide marker: chooses the order battles are settled in' }, icon('tide')) : null) : null);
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
  rest(ms: number) { return wait(ms * PACE[this.pace] * (this.hurry ? 0.35 : 1)); }
  /** Computer turns speed up while no rivals are close to each other. */
  hurry = false;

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

  /** A battle seen from the side: the lanes, with whoever sits at this screen at the bottom. */
  watch(s: State, b: Battle, me: 0 | 1, note: string, hits?: Map<string, number>) {
    const [x, y] = b.sides.map(q => FACTIONS[s.players[q.p].faction].name);
    this.panel({ title: `${x} attacks ${y}`, note: b.clash ? `${placeName(s, b.at)}. Clash ${b.clash} of ${b.clashes}.` : `${placeName(s, b.at)}.`, key: 'watch', body: [laneBoard(s, b, { me, hits }), h('p.told', null, note)] });
    this.panelEl.classList.add('idle', 'watch');
  }
  /** Wait for a click, so nobody misses how their battle ended. */
  hold(name = 'Continue') {
    return new Promise<void>(done => {
      const b = h('button.big', { onclick: () => done() }, name);
      this.panelEl.querySelector('.panel-foot')?.remove();
      this.panelEl.classList.remove('idle');
      this.panelEl.dataset.key = 'hold';
      this.panelEl.append(h('div.panel-foot', null, b));
      b.focus();
    });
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
      if (x.anemone) facts.push('Anemone: stings the first enemy to arrive each round, and covers one more lane');
      if (x.cache) facts.push('Sunken cache: hold this tile in End to open it');
      if (x.mark !== null) facts.push(`${FACTIONS[s.players[x.mark].faction].name} is searching this ruin`);
      facts.push(`Loot: ${lootText(x.ruin ? null : LOOT[x.coral ? 2 : x.tier])}`);
    }
    if (R.contested(s, sp)) facts.push('Enemies share this space, so nobody holds it. It is settled in the Standoff phase.');
    const groups = s.players.map(p => ({ p, us: R.unitsAt(s, sp, p.i) })).filter(g => g.us.length);
    const above = s.units.filter(u => u.hex === sp.hex && u.depth !== sp.depth);
    return h('div', null, h('h4', { style: { '--d': DEPTH_COLORS[sp.depth] } }, placeName(s, sp)),
      who !== null ? h('p.held-by', null, `Held by ${FACTIONS[s.players[who].faction].name}`) : null,
      groups.map(({ p, us }) => {
        const state = us.some(u => u.wake === 2) ? 'Braced' : us.some(u => u.wake) ? 'Spent this round' : s.phase === 'maneuver' ? 'Fresh' : null;
        return h('div.group', { style: tint(p.faction) },
          roster(s, us),
          state ? h('small', null, state) : null,
          us.some(u => R.outOfDepth(s, u)) ? h('em', null, 'Out of Depth: can only swim up') : null,
          us.some(u => u.stuck >= s.round) ? h('em', null, "Can't move") : null);
      }),
      facts.map(f => h('p', null, f)),
      above.length ? h('p.dim', null, `Also in this hex: ${[...new Set(above.map(u => u.depth))].sort().map(d => `${above.filter(u => u.depth === d).length} at ${TIER_SHORT[d]} depth`).join(', ')}`) : null,
      h('p.dim', null, TIER_RULES[sp.depth]));
  }
}
