// Plain, serializable game state. The engine owns every change to it.

export type FactionId = 'tidepool' | 'reef' | 'current' | 'lantern';
export type ResId = 'seaweed' | 'coral' | 'rock' | 'gold';
export type Res = Record<ResId, number>;
export type Cost = Partial<Res>;
export type Role = 'follower' | 'vanguard' | 'guardian' | 'scout' | 'support' | 'commander';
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
  /** 0 fresh, 1 spent under a Wake token, 2 spent under a Brace token. */
  wake: 0 | 1 | 2;
  /** Counts up with every arrival, so the last side to enter a space is known. */
  came: number;
}

export interface RoundFlags {
  /** Once-per-round powers already used, by name. */
  used: Record<string, boolean>;
  wonStarted: boolean;
  plunder: boolean;
  tactics: number;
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
  /** Commands left this round. Kept ones bring reinforcements. */
  commands: number;
  /** Finished with Maneuver for this round. */
  passed: boolean;
  round: RoundFlags;
  tally: Record<string, number>;
}

/** Something a side may put on one of its lanes each clash, at no cost. */
export interface Token { id: 'brace' | 'cover' | 'support' | 'wakes' | 'blackwater' | 'hunters' | 'statue'; kind: 'atk' | 'def'; lane: number | null }

/** One side of a lane battle. Lanes hold unit ids; null is an empty lane. */
export interface Side {
  p: number;
  lanes: (number[] | null)[];
  pledge: Res;
  tokens: Token[];
  /** Bonuses for this clash only, by lane. */
  atk: number[];
  def: number[];
  shield: number[];
  /** Lanes whose fighter can't strike this clash. */
  still: boolean[];
  dealt: number;
  /** Damage the Slug Nurse can still soak up. */
  nurse: number;
  falseLight: boolean;
  placed: boolean;
}
export interface Battle {
  at: Space;
  /** Attacker first, defender second. */
  sides: [Side, Side];
  clash: number;
  clashes: number;
  step: 'reinforce' | 'pledge' | 'place' | 'spend' | 'strike' | 'leave' | 'done';
  /** Which side is choosing now. */
  turn: 0 | 1;
  open: boolean;
  winner: number | null;
}

export interface LogLine { round: number; p: number | null; text: string }

export type Phase = 'setup' | 'tide' | 'develop' | 'maneuver' | 'standoff' | 'end' | 'over';

export interface State {
  seed: number;
  rng: number;
  round: number;
  phase: Phase;
  initiative: number;
  hexes: Hex[];
  units: Unit[];
  players: Player[];
  relicDeck: string[];
  /** Who holds the Tide marker this round. */
  tide: number | null;
  /** The shared space being settled, if any. */
  standoff: Space | null;
  battle: Battle | null;
  clock: number;
  nextUnit: number;
  nextGroup: number;
  winners: number[] | null;
  log: LogLine[];
}

// ---------------------------------------------------------------- decisions

export interface MoveAnswer { units: number[]; to: Space }

export type MoveMode = 'move' | 'drift' | 'slide' | 'dash' | 'split' | 'creep' | 'voice';

export type DevAction =
  | { a: 'done' }
  | { a: 'unlock' }
  | { a: 'build'; hex: number }
  | { a: 'swap'; from: ResId; to: ResId }
  | { a: 'buy'; card: string }
  | { a: 'refresh' }
  | { a: 'recruit' }
  | { a: 'grow'; hex: number }
  | { a: 'anemone'; hex: number; free?: boolean };

export interface RecruitAnswer { picks: Record<number, string | null>; nursery: number | null }

export type CommandAnswer =
  | { a: 'move'; units: number[]; to: Space }
  | { a: 'brace'; at: Space }
  | { a: 'clear'; at: Space }
  | { a: 'buy' }
  | { a: 'pass' }
  | { a: 'free'; v: string }
  | { a: 'tactic'; card: string };

export interface HelpOption { from: Space; units: number[]; max: number }
/** One thing to do in the Spend step. `lane2` is the other lane of a swap. */
export interface SpendOption { id: string; lane: number; lane2?: number }
export interface PlaceAnswer { lane: number; units: number[] }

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
  | { kind: 'recruit'; again: boolean }
  | { kind: 'command'; free: PickOption[]; tactics: string[] }
  | { kind: 'free'; options: PickOption[] }
  | { kind: 'move'; mode: MoveMode; title: string; note?: string; from?: number[]; optional: boolean }
  | { kind: 'attack'; at: Space; foes: number[] }
  | { kind: 'reinforce'; at: Space; options: HelpOption[] }
  | { kind: 'pledge'; at: Space; max: number; seen: Cost | null }
  | { kind: 'place'; optional: boolean }
  | { kind: 'spend'; options: SpendOption[] }
  | { kind: 'leave'; dests: Space[] }
  | { kind: 'pick'; tag: string; title: string; note?: string; options: PickOption[]; optional: boolean };

export interface Agent {
  human: boolean;
  decide(req: Request, s: State, p: number): any | Promise<any>;
}

export type GameEvent =
  | { t: 'phase'; phase: Phase }
  | { t: 'turn'; p: number }
  | { t: 'command'; p: number; what: 'move' | 'brace' | 'clear' | 'pass' | 'buy'; at: Space | null }
  | { t: 'standoff'; at: Space }
  | { t: 'spawn'; unit: number }
  | { t: 'move'; units: number[]; from: Space; to: Space; cause: string }
  | { t: 'damage'; unit: number; at: Space; owner: number }
  | { t: 'remove'; unit: number; def: string; owner: number; at: Space }
  | { t: 'battle'; what: 'start' | 'reinforce' | 'pledge' | 'place' | 'spend' | 'swap' | 'clash' | 'end'; side: 0 | 1 | null }
  | { t: 'strike'; hits: { from: number; to: number; units: number[]; target: number; n: number }[]; speed: number }
  | { t: 'score'; p: number; n: number; why: string }
  | { t: 'gain'; p: number; res: Cost; hex?: number; why: string }
  | { t: 'piece'; what: 'building' | 'coral' | 'anemone' | 'cache'; hex: number; gone: boolean; p: number }
  | { t: 'relic'; p: number; relic: string; used: boolean }
  | { t: 'card'; p: number; card: string }
  | { t: 'unlock'; p: number; def: string }
  | { t: 'over' };
