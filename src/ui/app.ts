import { Bot, type Level } from '../ai/ai';
import { CARDS, FACTIONS, FACTION_IDS, RELICS, RULES, UNITS, useRules, type RuleSet } from '../engine/data';
import { Game, GameStopped, type Seat } from '../engine/game';
import type { FactionId, GameEvent, Request, State } from '../engine/types';
import { BoardView } from '../view/board';
import { art } from './art';
import { cardView, relicView, tint, unitView } from './cards';
import { openCodex, openPlayer } from './codex';
import { desktop } from './desktop';
import { fill, h, store } from './dom';
import { openHelp } from './help';
import { Hud, PACE, type Pace } from './hud';
import { Human, type Table } from './human';
import { icon, price } from './icons';
import { modal } from './modal';
import * as sound from './sound';

type Sitter = 'person' | 'computer' | 'out';
interface Setup { seats: Record<FactionId, Sitter>; names: Partial<Record<FactionId, string>>; level: Level; clock: boolean; rules: RuleSet; ownRules?: boolean }
interface Save extends Omit<Setup, 'seats' | 'names' | 'ownRules'> { v: 1; seats: (Seat & { person: boolean })[]; seed: number; answers: any[]; breath: number[]; round: number; engine?: string }

const LEVELS: [Level, string, string][] = [['calm', 'Calm', 'Makes mistakes'], ['rough', 'Rough', 'A fair rival'], ['storm', 'Storm', 'Plays to win']];

export class App {
  private stage = h('div.stage-board');
  private board: BoardView;
  private hud: Hud;
  private front = h('div.front');
  private game: Game | null = null;
  private save: Save | null = null;
  private table: Table;
  private undoBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  /** Points a person can step back to: how many answers existed, and the dice state then. */
  private trail: { n: number; rng: number }[] = [];
  private setup: Setup = store.get<Setup>('setup', { seats: { tidepool: 'person', reef: 'computer', current: 'computer', lantern: 'computer' }, names: {}, level: 'rough', clock: true, rules: 'tuned' });

  constructor(private root: HTMLElement) {
    // Setups saved before the balanced numbers became the default move over to them.
    if (!this.setup.ownRules) this.setup.rules = 'tuned';
    root.append(this.stage);
    this.board = new BoardView(this.stage);
    const b = (ico: string, name: string, onclick: () => void) => h('button.tool', { title: name, 'aria-label': name, onclick: () => { sound.play.tap(); onclick(); } }, icon(ico));
    this.undoBtn = h('button.tool.undo', { title: 'Undo your last choice', onclick: () => this.undo() }, 'Undo');
    this.soundBtn = b(sound.muted ? 'mute' : 'sound', 'Sound', () => { sound.setMuted(!sound.muted); fill(this.soundBtn, icon(sound.muted ? 'mute' : 'sound')); });
    this.hud = new Hud(root, this.board, [this.undoBtn, b('log', 'What happened', () => this.openLog()), b('book', 'How to play', openHelp), b('card', 'Creatures and cards', () => openCodex()), this.soundBtn, b('menu', 'Menu', () => this.menu())]);
    this.hud.onPlayer = p => { if (this.game) { sound.play.tap(); openPlayer(this.game.s, p, this.hud.viewer); } };
    this.table = { hud: this.hud, clock: true, shared: false, breath: new Set(), curtain: (p, why) => this.curtain(p, why), onChoice: (r, a) => this.chose(r, a) };
    root.append(this.front);
    addEventListener('resize', () => this.insets());
    addEventListener('pointerdown', () => sound.wake(), { once: true });
    this.title();
  }

  private insets() {
    const w = innerWidth, t = innerHeight;
    if (!this.root.classList.contains('playing')) this.board.setInsets({ left: 0, right: w > 900 ? w * 0.36 : 0, top: 0, bottom: w > 900 ? 0 : t * 0.5 });
    else if (w > 900) this.board.setInsets({ left: 226, right: 380, top: 44, bottom: 24 });
    else this.board.setInsets({ left: 0, right: 0, top: 96, bottom: t * 0.44 });
  }

  // ---------------------------------------------------------------- title

  private async title() {
    this.stop();
    useRules(this.setup.rules); // so the rules pages and gallery show the right numbers
    this.root.classList.remove('playing');
    this.insets();
    const demo = new Game(FACTION_IDS.map(f => ({ faction: f, name: '' })), FACTION_IDS.map(() => new Bot('calm')), 5);
    demo.onEvent = e => { if (e.t === 'phase') demo.stopped = true; };
    await demo.run().catch(() => {});
    if (this.game) return;
    // A few giants for the title view.
    const s = demo.s, deep = s.hexes.filter(x => x.tier === 5), mid = s.hexes.filter(x => x.tier === 3 && !x.ruin);
    const put = (def: string, owner: number, x: { id: number }, depth: number) => s.units.push({ id: s.nextUnit++, owner, def, hex: x.id, depth, hp: UNITS[def].hp, stuck: 0, bell: 0, statue: 0, bait: 0 });
    put('kraken', 2, deep[0], 3); put('gulper', 3, deep[3], 5); put('bonewhale', 1, mid[2], 2); put('greatshoal', 0, mid[7], 3); put('manta', 1, mid[9], 2); put('angler', 3, deep[2], 4);
    this.board.sync(s, true);
    this.board.mark([]);
    this.board.onPick = () => {};
    this.board.view('home', true);
    this.board.controls.autoRotate = true;
    this.board.controls.autoRotateSpeed = 0.5;
    const saved = store.get<Save | null>('game', null);
    fill(this.front, h('div.title', null,
      h('h1', null, h('small', null, 'The Seas of'), 'Calamity'),
      h('p', null, 'Four drowned powers. Five depths of sea. Three secret orders at a time.'),
      h('nav', null,
        saved?.v === 1 ? h('button.big', { onclick: () => this.play(saved) }, h('span', null, 'Continue'), h('small', null, `${saved.seats.map(x => FACTIONS[x.faction].name).length} players, round ${saved.round}`)) : null,
        h('button', { class: saved?.v === 1 ? '' : 'big', onclick: () => { sound.play.tap(); this.newGame(); } }, 'New game'),
        h('button', { onclick: () => { sound.play.tap(); openHelp(); } }, 'How to play'),
        h('button', { onclick: () => { sound.play.tap(); openCodex(); } }, 'Creatures and cards'),
        desktop && h('button', { onclick: desktop.quit }, 'Quit')),
      saved?.v === 1 && saved.engine !== __ENGINE__ ? h('p.dim', null, 'Your saved game is from before a rules update, so it may not continue the way you left it.') : null,
      h('p.dim.version', null, `Version ${__VERSION__}`)));
    document.title = 'The Seas of Calamity';
  }

  private newGame() {
    const st = this.setup, body = h('div.setup');
    const m = modal('New game', body, { wide: true, foot: h('button.big', { onclick: () => begin() }, 'Begin') });
    const begin = () => {
      const f = FACTION_IDS.filter(x => st.seats[x] !== 'out');
      store.set('setup', st);
      m.close();
      this.play({
        v: 1, level: st.level, clock: st.clock, rules: st.rules, seed: (Math.random() * 2 ** 31) | 0, answers: [], breath: [], round: 1,
        seats: f.map(x => ({ faction: x, name: (st.seats[x] === 'person' && st.names[x]?.trim()) || FACTIONS[x].name, person: st.seats[x] === 'person' })),
      });
    };
    const choose = <T,>(title: string, list: [T, string, string][], now: T, set: (v: T) => void) => h('fieldset', null, h('legend', null, title), h('div.seg', null, list.map(([v, name, note]) =>
      h('button', { class: v === now ? 'on' : '', 'aria-pressed': `${v === now}`, onclick: () => { set(v); sound.play.tap(); draw(); } }, h('b', null, name), h('small', null, note)))));
    const draw = () => {
      const playing = FACTION_IDS.filter(x => st.seats[x] !== 'out').length, people = FACTION_IDS.filter(x => st.seats[x] === 'person').length;
      fill(body,
        h('div.leaders', null, FACTION_IDS.map(f => {
          const d = FACTIONS[f], who = st.seats[f];
          return h('div.leader', { style: tint(f), class: who }, art('leader', f, 300, 260), h('h3', null, d.name), h('p.sub', null, `${d.leader}, ${d.title}`), h('p', null, `${d.style}. Scores by ${d.scoring[0].toLowerCase()}${d.scoring.slice(1)}.`),
            h('div.seg.small', null, ([['person', 'Person'], ['computer', 'Computer'], ['out', 'Out']] as [Sitter, string][]).map(([v, name]) => h('button', { class: who === v ? 'on' : '', 'aria-pressed': `${who === v}`, onclick: () => { st.seats[f] = v; sound.play.tap(); draw(); } }, name))),
            who === 'person' && people > 1 ? h('input', { type: 'text', maxlength: 18, placeholder: 'Player name', 'aria-label': `Name for ${d.name}`, value: st.names[f] ?? '', oninput: (e: any) => { st.names[f] = e.target.value; } }) : null);
        })),
        h('div.choices', null,
          choose('Computer players', LEVELS, st.level, v => { st.level = v; }),
          choose('Planning clock', [[true, 'On', `${RULES.clock.start} seconds, shorter later`], [false, 'Off', 'Take your time']], st.clock, v => { st.clock = v; }),
          choose<RuleSet>('Scoring numbers', [['tuned', 'Balanced', 'Hit and Run gives 3, Vigil gives 2'], ['designed', 'First draft', 'Hit and Run gives 1, Vigil gives 3']], st.rules, v => { st.rules = v; st.ownRules = true; })),
        h('p.dim', null, playing < 2 ? 'Choose at least two powers.' : people === 0 ? 'Only computers: sit back and watch.' : people === 1 ? `You against ${playing - 1} computer player${playing > 2 ? 's' : ''}.` : `${people} people share this screen. It hides while you pass it on.`));
      (m.box.querySelector('footer .big') as HTMLButtonElement).disabled = playing < 2;
    };
    draw();
  }

  // ----------------------------------------------------------------- game

  private stop() {
    if (this.game) this.game.stopped = true;
    this.game = null;
    this.trail = [];
    document.querySelectorAll('.cover.soft, .curtain').forEach(x => x.remove());
  }

  private async play(save: Save, quick = false) {
    const trail = quick ? this.trail : [];
    this.stop();
    this.trail = trail;
    this.save = save;
    useRules(save.rules);
    this.front.replaceChildren();
    this.root.classList.add('playing');
    this.insets();
    this.board.controls.autoRotate = false;
    const people = save.seats.filter(x => x.person).length;
    Object.assign(this.table, { clock: save.clock, shared: people > 1, breath: new Set(save.breath) });
    const me = save.seats.findIndex(x => x.person);
    this.hud.viewer = people === 1 ? me : null;
    const rnd = Math.random;
    const g: Game = new Game(save.seats, save.seats.map(x => (x.person ? new Human(this.table) : new Bot(save.level, rnd))), save.seed, save.answers);
    this.game = g;
    if (!quick) this.board.view('home');
    let shown = false;
    const open = () => { shown = true; this.board.sync(g.s, !quick || !this.board); this.hud.start(g.s); };
    g.onAnswer = () => {
      if (this.game !== g) return;
      save.answers = g.answers; save.breath = [...this.table.breath]; save.round = g.s.round; save.engine = __ENGINE__;
      store.set('game', save);
      this.undoState();
    };
    g.onEvent = async (e, s) => {
      if (this.game !== g) return;
      if (!shown) open();
      await this.event(e, s);
    };
    // A saved game can end on a question, before any new event is shown.
    for (const a of g.agents) { const ask = a.decide.bind(a); a.decide = async (r, s, p) => { if (this.game === g && !shown) open(); if (!a.human && this.game === g) { this.hud.active(p); await this.breathe(); } return ask(r, s, p); }; }
    this.hud.idle('The tide turns', '');
    this.undoState();
    try {
      await g.run();
      if (this.game === g) this.over(g.s);
    } catch (e) {
      if (e instanceof GameStopped || this.game !== g) return;
      console.error(e);
      modal('The game hit a snag', [h('p', null, 'Something went wrong while playing out that choice. Your game is saved up to the last choice.'), h('p.dim', null, String((e as Error).message ?? e))], { foot: h('button.big', { onclick: () => { document.querySelector('.modal')?.remove(); this.title(); } }, 'Back to the title') });
    }
  }
  /** Let the screen draw before a computer player thinks. */
  private breathe() { return new Promise<void>(r => setTimeout(r, 0)); }

  private chose(req: Request, answer: any) {
    const g = this.game;
    if (!g) return;
    // Never offer to undo something that showed hidden information.
    const peeked = (req.kind === 'pick' && ['seen', 'relic', 'peek'].includes(req.tag)) || (req.kind === 'develop' && answer?.a === 'refresh') || (this.table.shared && req.kind === 'plan');
    if (peeked) this.trail = []; else this.trail.push({ n: g.answers.length, rng: g.s.rng });
  }
  private canUndo() { const top = this.trail.at(-1); return !!top && !!this.game && !this.game.replaying && top.rng === this.game.s.rng && this.game.s.phase !== 'over'; }
  private undoState() { this.undoBtn.disabled = !this.canUndo(); this.undoBtn.title = this.canUndo() ? 'Undo your last choice' : "Nothing to undo. Dice and hidden cards can't be taken back."; }
  private undo() {
    if (!this.canUndo() || !this.save || !this.game) return;
    sound.play.tap();
    const { n } = this.trail.pop()!;
    this.play({ ...this.save, answers: this.game.answers.slice(0, n) }, true);
  }

  private async event(e: GameEvent, s: State) {
    const hud = this.hud, b = this.board, person = (p: number) => !!this.save?.seats[p].person;
    const name = (p: number) => FACTIONS[s.players[p].faction].name;
    hud.update(s);
    this.undoState();
    switch (e.t) {
      case 'phase': {
        b.sync(s);
        hud.active(null);
        const text = { setup: '', tide: 'The tide brings loot', develop: 'Everyone develops', plan: 'Orders are chosen in secret', resolve: 'Orders are revealed', end: 'The round ends', over: '' }[e.phase];
        if (e.phase === 'tide') sound.play.gong();
        hud.idle(e.phase === 'tide' ? `Round ${s.round}` : text, e.phase === 'tide' ? text : '');
        await hud.rest(e.phase === 'tide' ? 700 : 250);
        break;
      }
      case 'reveal': sound.play.swim(); hud.idle(`Order ${e.slot + 1} of 3`, s.players.map(p => `${name(p.i)}: ${p.orders[e.slot]?.kind ?? 'none'}`).join('. ') + '.'); await hud.rest(900); break;
      case 'turn':
        hud.active(e.p);
        if (!person(e.p)) { hud.idle(name(e.p), e.order ? `Order ${e.slot + 1}: ${e.order[0].toUpperCase()}${e.order.slice(1)}` : 'No order in this slot'); await hud.rest(e.order ? 450 : 200); }
        break;
      case 'spawn': b.sync(s); b.react(e); sound.play.bubble(); await hud.rest(170); break;
      case 'move': b.sync(s); sound.play.swim(); await hud.rest(620); break;
      case 'damage': b.sync(s); b.react(e); hud.float(e.at, '-1', 'bad'); sound.play.hit(); await hud.rest(260); break;
      case 'remove': b.react(e); b.sync(s); await hud.rest(420); break;
      case 'battle': b.sync(s); b.react(e); await hud.battle(s, e.report, person(e.report.att.p) || person(e.report.def.p)); break;
      case 'score': hud.pop(e.p, `${e.n > 0 ? '+' : ''}${e.n} ${e.why}`); sound.play.score(); await hud.rest(520); break;
      case 'gain': {
        const what = h('span', null, price(e.res));
        if (e.hex !== undefined) hud.float({ hex: e.hex, depth: s.hexes[e.hex].tier }, what); else hud.pop(e.p, what);
        sound.play.gain();
        await hud.rest(130);
        break;
      }
      case 'piece': b.sync(s); b.react(e); sound.play.bubble(); await hud.rest(380); break;
      case 'relic': if (e.used || hud.viewer === e.p) { sound.play.score(); await hud.present(relicView(e.relic), `${name(e.p)} ${e.used ? 'uses' : 'finds'} ${RELICS[e.relic].name}`); } break;
      case 'card': {
        const bought = s.phase !== 'resolve', c = CARDS[e.card];
        if (bought && (person(e.p) || c.type === 'tactic')) break;
        await hud.present(cardView(e.card, { free: true }), `${name(e.p)} ${bought ? 'buys' : 'plays'} ${c.name}`);
        break;
      }
      case 'unlock': sound.play.score(); await hud.present(unitView(e.def), `${name(e.p)} unlocks ${UNITS[e.def].name}`); break;
      case 'over': break;
    }
  }

  private over(s: State) {
    store.drop('game');
    this.hud.update(s);
    this.board.sync(s);
    this.hud.active(null);
    sound.play.win();
    const order = [...s.players].sort((a, b) => +s.winners!.includes(b.i) - +s.winners!.includes(a.i) || b.authority - a.authority), w = order[0], f = FACTIONS[w.faction];
    const again = this.save!;
    const m = modal(s.winners!.length > 1 ? 'The ocean is shared' : `${f.name} takes the ocean`, h('div.ending', { style: tint(w.faction) },
      art('leader', w.faction, 360, 300),
      h('div', null, h('p', null, `${f.leader}, ${f.title}, after ${s.round} rounds. ${f.lore}`),
        order.map(p => h('div.standing', { style: tint(p.faction) }, h('b', null, FACTIONS[p.faction].name, p.name !== FACTIONS[p.faction].name ? `, ${p.name}` : ''), h('strong', null, icon('authority'), p.authority),
          h('small', null, Object.entries(p.tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')))))),
    { wide: true, foot: [h('button', { onclick: () => { m.close(); this.title(); } }, 'Title screen'), h('button.big', { onclick: () => { m.close(); this.play({ ...again, seed: (Math.random() * 2 ** 31) | 0, answers: [], breath: [], round: 1 }); } }, 'Play again')] });
    this.hud.panel({ title: 'The game is over', foot: h('button.big', { onclick: () => this.title() }, 'Title screen') });
  }

  // -------------------------------------------------------------- windows

  private curtain(p: number, why: string) {
    const pl = this.game!.s.players[p], f = FACTIONS[pl.faction];
    this.hud.viewer = null;
    this.hud.update(this.game!.s);
    return new Promise<void>(done => {
      const b = h('button.big', { onclick: () => { c.remove(); done(); } }, "I'm ready");
      const c = h('div.cover.curtain', { style: tint(pl.faction) }, h('div.pass', null, art('leader', pl.faction, 300, 260), h('h2', null, pl.name === f.name ? `Pass to ${f.name}` : `Pass to ${pl.name}`), h('p', null, `${pl.name === f.name ? '' : `${f.name}. `}${why}`), b));
      this.root.append(c);
      b.focus();
    });
  }

  private openLog() {
    const s = this.game?.s;
    if (!s) return;
    const rounds = [...new Set(s.log.map(l => l.round))].reverse();
    modal('What happened', rounds.map(r => h('section.log', null, h('h3', null, r ? `Round ${r}` : 'Setup'), s.log.filter(l => l.round === r && !/^Round \d+$/.test(l.text)).map(l => h('p', { style: l.p === null ? {} : tint(s.players[l.p].faction) }, l.text)))));
  }

  private menu() {
    const speeds = h('div.seg');
    const draw = () => fill(speeds, (Object.keys(PACE) as Pace[]).map(k => h('button', { class: this.hud.pace === k ? 'on' : '', onclick: () => { this.hud.pace = k; store.set('pace', k); draw(); } }, h('b', null, k[0].toUpperCase() + k.slice(1)))));
    draw();
    const m = modal('Menu', [h('fieldset', null, h('legend', null, 'Speed of play'), speeds), h('p.dim', null, 'Your game saves itself after every choice on this device.')],
      { foot: [desktop && h('button', { onclick: desktop.quit }, 'Quit game'), desktop && h('button', { onclick: desktop.fullscreen }, 'Fullscreen or window'), h('button', { onclick: () => { m.close(); this.title(); } }, 'Leave to title'), h('button.big', { onclick: () => m.close() }, 'Keep playing')] });
  }
}
