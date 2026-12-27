// Plain, serializable game state. The engine owns every change to it.

export type FactionId = 'tidepool' | 'reef' | 'current' | 'lantern';
export type ResId = 'seaweed' | 'coral' | 'rock' | 'gold';
export type Res = Record<ResId, number>;
export type Cost = Partial<Res>;
export type OrderKind = 'move' | 'battle' | 'recruit' | 'ambush';
export type CacheKind = 'riches' | 'card' | 'omen';

export interface Space { hex: number; depth: number }

export interface Hex {
  id: number;
  x: number;
  r: number;
  tier: number;
  ruin: boolean;
  start: number | null;
  nbrs: number[];
  building: number | null;
  coral: boolean;
  anemone: boolean;
  cache: CacheKind | null;
  mark: number | null;
  /** How many enemy units the anemone here has stung this round. */
  stung: number;
}

export interface Unit {
  id: number;
  owner: number;
  def: string;
  hex: number;
  depth: number;
  hp: number;
  /** Last round in which this unit can't move. */
  stuck: number;
  /** Round in which a Diving Bell protects it. */
  bell: number;
  /** Statue of the Goddess group; 0 = none. */
  statue: number;
  /** Round in which Bait Ball protects its space. */
  bait: number;
}

export interface OrderSlot { kind: OrderKind; tactics: string[] }

export interface RoundFlags {
  /** Once-per-round powers already used, by name. */
  used: Record<string, boolean>;
  wonStarted: boolean;
  plunder: boolean;
  lunge: boolean;
  undertow: boolean;
  regrow: number;
  bought: number;
}

export interface Player {
  i: number;
  faction: FactionId;
  name: string;
  corner: number;
  res: Res;
  authority: number;
  step: number;
  relics: string[];
  hand: string[];
  upgrades: string[];
  deck: string[];
  shop: string[];
  glow: number;
  redWater: boolean[];
  growth: boolean[];
  breath: boolean;
  orders: (OrderSlot | null)[];
  round: RoundFlags;
  tally: Record<string, number>;
}

export interface Ambush { owner: number; hex: number; depth: number }

export interface LogLine { round: number; p: number | null; text: string }

export type Phase = 'setup' | 'tide' | 'develop' | 'plan' | 'resolve' | 'end' | 'over';

export interface State {
  seed: number;
  rng: number;
  round: number;
  phase: Phase;
  slot: number;
  initiative: number;
  hexes: Hex[];
  units: Unit[];
  players: Player[];
  relicDeck: string[];
  ambushes: Ambush[];
  nextUnit: number;
  nextGroup: number;
  winners: number[] | null;
  log: LogLine[];
}

// ---------------------------------------------------------------- decisions

export interface MoveAnswer { units: number[]; to: Space }

export type MoveMode = 'move' | 'scramble' | 'slide' | 'dash' | 'split' | 'creep' | 'voice';

export type DevAction =
  | { a: 'done' }
  | { a: 'unlock' }
  | { a: 'build'; hex: number }
  | { a: 'swap'; from: ResId; to: ResId }
  | { a: 'buy'; card: string }
  | { a: 'refresh' }
  | { a: 'grow'; hex: number }
  | { a: 'anemone'; hex: number; free?: boolean };

export interface PlanAnswer { orders: (OrderKind | null)[]; tactics: { card: string; slot: number }[] }

export interface RecruitAnswer { picks: Record<number, string | null>; nursery: number | null }

export interface BattleOption {
  from: Space;
  at: Space;
  kind: 'fight' | 'clear';
  target: number;
  what?: 'building' | 'coral' | 'anemone';
}

export interface PickOption {
  label: string;
  desc?: string;
  value: any;
  hex?: number;
  depth?: number;
  unit?: number;
  card?: string;
  relic?: string;
}

export type Request =
  | { kind: 'loot'; hexes: number[]; count: number }
  | { kind: 'develop' }
  | { kind: 'plan'; seconds: number }
  | { kind: 'move'; mode: MoveMode; title: string; note?: string; from?: number[]; optional: boolean }
  | { kind: 'battle'; title: string; options: BattleOption[]; optional: boolean }
  | { kind: 'recruit' }
  | { kind: 'free'; when: 'before' | 'after'; options: PickOption[] }
  | { kind: 'pick'; tag: string; title: string; note?: string; options: PickOption[]; optional: boolean };

export interface Agent {
  human: boolean;
  decide(req: Request, s: State, p: number): any | Promise<any>;
}

export type GameEvent =
  | { t: 'phase'; phase: Phase }
  | { t: 'turn'; p: number; slot: number; order: OrderKind | null }
  | { t: 'reveal'; slot: number }
  | { t: 'spawn'; unit: number }
  | { t: 'move'; units: number[]; from: Space; to: Space; cause: string }
  | { t: 'damage'; unit: number; at: Space; owner: number }
  | { t: 'remove'; unit: number; def: string; owner: number; at: Space }
  | { t: 'battle'; report: BattleReport }
  | { t: 'score'; p: number; n: number; why: string }
  | { t: 'gain'; p: number; res: Cost; hex?: number; why: string }
  | { t: 'piece'; what: 'building' | 'coral' | 'anemone' | 'cache'; hex: number; gone: boolean; p: number }
  | { t: 'relic'; p: number; relic: string; used: boolean }
  | { t: 'card'; p: number; card: string }
  | { t: 'unlock'; p: number; def: string }
  | { t: 'over' };

export interface BattleSide { p: number; units: string[]; bonus: number; notes: string[]; die: number; extra: number; total: number }
export interface BattleReport {
  at: Space;
  ambush: boolean;
  att: BattleSide;
  def: BattleSide;
  winner: number | null;
  dealtByAtt: number;
  dealtByDef: number;
}
