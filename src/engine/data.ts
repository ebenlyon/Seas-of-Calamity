import type { Cost, FactionId, ResId } from './types';

// ---------------------------------------------------------------------------
// Every number a designer might want to tune lives in this file.
// ---------------------------------------------------------------------------

export const RULES = {
  winAt: 30,
  /** Safety net so a game can't run forever; not a rule of the board game. */
  maxRounds: 40,
  startUnits: 4,
  comebackUnits: 2,
  lootBase: 3,
  lootMax: 5,
  buildingCost: { seaweed: 1, coral: 1 } as Cost,
  buildingSupply: 5,
  hexCap: 12,
  hexCapPerFaction: 6,
  keepResources: 8,
  keepRelics: 3,
  shopSize: 3,
  refreshCost: { gold: 1 } as Cost,
  maxTactics: 2,
  relicCopies: 2,
  dominionMin: 3,
  coralSupply: 12,
  coralCost: { coral: 1 } as Cost,
  anemoneSupply: 6,
  anemoneCost: { coral: 1, seaweed: 1 } as Cost,
  bloomSize: 5,
  glowGoal: 4,
  glowGoalOracle: 3,
  glowAuthority: 3,
  hitAndRun: 1,
  redWater: 2,
  clock: { start: 90, step2: 75, step4: 60, heldBreath: 30 },
  caches: { riches: 4, card: 3, omen: 3 },
};

/**
 * Rule sets to choose from when starting a game. "designed" is the design doc
 * word for word. "tuned" changes only the numbers listed here.
 */
export type RuleSet = 'designed' | 'tuned';
const AS_DESIGNED = { hitAndRun: RULES.hitAndRun, glowAuthority: RULES.glowAuthority };
export const RULE_SETS: Record<RuleSet, Partial<typeof RULES>> = {
  designed: AS_DESIGNED,
  tuned: { hitAndRun: 3, glowAuthority: 2 },
};
export const useRules = (set: RuleSet) => { Object.assign(RULES, AS_DESIGNED, RULE_SETS[set]); };

/** Open design choices, kept as switches so they are easy to flip. */
export const OPTIONS = {
  /** If true, Living Coral lifts a Sunlight tile's rules to Reef level. */
  coralRaisesTile: false,
};

export const RES: ResId[] = ['seaweed', 'coral', 'rock', 'gold'];
export const RES_NAMES: Record<ResId, string> = { seaweed: 'seaweed', coral: 'coral', rock: 'volcanic rock', gold: 'gold' };

/** Ten-sided loot die: roll 1..10 indexes into the row for the tile's tier. */
const row = (...parts: [ResId, number][]) => parts.flatMap(([r, n]) => Array<ResId>(n).fill(r));
export const LOOT: Record<number, ResId[]> = {
  1: row(['seaweed', 8], ['coral', 1], ['gold', 1]),
  2: row(['coral', 8], ['seaweed', 1], ['gold', 1]),
  3: row(['seaweed', 8], ['coral', 1], ['gold', 1]),
  4: row(['rock', 5], ['seaweed', 3], ['gold', 2]),
  5: row(['rock', 8], ['coral', 1], ['gold', 1]),
};

export interface UnitDef {
  id: string;
  faction: FactionId;
  name: string;
  creature: string;
  step: number;
  shop?: boolean;
  /** Deepest tier it can enter. */
  range: number;
  home: number;
  native?: boolean;
  atk: number;
  def: number;
  hp: number;
  cap: number;
  recruit: Cost;
  schooling?: number;
  weight?: number;
  slow?: boolean;
  cantHoldAlone?: boolean;
  bonus: string;
  penalty: string;
}

export interface StepDef { cost: Cost; authority: number }

export const STEPS: StepDef[] = [
  { cost: {}, authority: 0 },
  { cost: { seaweed: 3 }, authority: 1 },
  { cost: { coral: 3, seaweed: 1 }, authority: 1 },
  { cost: { coral: 2, seaweed: 2, gold: 1 }, authority: 2 },
  { cost: { rock: 3, coral: 1, gold: 1 }, authority: 2 },
];
export const STEP_OVERRIDES: Partial<Record<FactionId, Record<number, Cost>>> = {
  tidepool: { 4: { seaweed: 3, coral: 3, gold: 1 } },
};
export const unlockCost = (f: FactionId, step: number): Cost => STEP_OVERRIDES[f]?.[step] ?? STEPS[step].cost;

const R1: Cost = { coral: 1 };
const R2: Cost = { seaweed: 1, coral: 1 };
const R3: Cost = { coral: 1, gold: 1 };
const R4: Cost = { rock: 2 };

const defs: UnitDef[] = [
  // Swarming Tidepool
  { id: 'brood', faction: 'tidepool', name: 'Brood', creature: 'minnows', step: 0, range: 1, home: 1, atk: 0, def: 0, hp: 1, cap: 12, recruit: {}, schooling: 1, bonus: 'Schooling', penalty: '' },
  { id: 'shellhost', faction: 'tidepool', name: 'Shell Host', creature: 'giant hermit crab', step: 1, range: 2, home: 2, atk: 0, def: 2, hp: 2, cap: 6, recruit: R1, bonus: 'On a reef tile: once per round, place 1 Brood at any of your buildings.', penalty: '-1 Defense in open water' },
  { id: 'shoal', faction: 'tidepool', name: 'Silver Shoal', creature: 'sardines', step: 2, range: 3, home: 3, atk: 1, def: 0, hp: 1, cap: 8, recruit: { seaweed: 1 }, schooling: 1, cantHoldAlone: true, bonus: 'Schooling', penalty: "Can't hold a tile alone" },
  { id: 'choir', faction: 'tidepool', name: 'Drift Choir', creature: 'firefly squid', step: 3, range: 4, home: 4, native: true, atk: 1, def: 1, hp: 2, cap: 2, recruit: R3, bonus: 'In Twilight: once per round, place 1 Silver Shoal at Sunlight depth in its hex.', penalty: '-1 Attack in Shallows and Reef' },
  { id: 'greatshoal', faction: 'tidepool', name: 'The Great Shoal', creature: 'thousands of minnows swimming as one', step: 4, range: 3, home: 3, atk: 2, def: 2, hp: 4, cap: 1, recruit: { seaweed: 2, coral: 2 }, schooling: 3, weight: 3, slow: true, bonus: 'Counts as 3 schooling units, and as 3 units toward the 6-unit limit.', penalty: 'Never moves more than 1 hex' },
  { id: 'slugnurse', faction: 'tidepool', name: 'Slug Nurse', creature: 'sea slug', step: 1, shop: true, range: 2, home: 2, atk: 0, def: 2, hp: 2, cap: 1, recruit: {}, bonus: 'Your units in its space take 1 less damage in each battle.', penalty: '' },
  { id: 'queen', faction: 'tidepool', name: 'Minnow Queen', creature: 'minnow', step: 2, shop: true, range: 3, home: 3, atk: 1, def: 0, hp: 2, cap: 1, recruit: {}, schooling: 1, bonus: "Schooling. When she moves, up to 3 Brood in her space can move with her, even to Reef or Sunlight depth. They aren't Out of Depth while they share her space.", penalty: '' },
  { id: 'giant', faction: 'tidepool', name: 'Drifting Giant', creature: 'sunfish', step: 3, shop: true, range: 3, home: 3, atk: 1, def: 2, hp: 4, cap: 1, recruit: {}, bonus: 'If it holds a tile, loot that tile without counting it toward your limit.', penalty: '' },
  // Living Reef
  { id: 'polyp', faction: 'reef', name: 'Polypbound', creature: 'young urchins and shrimp', step: 0, range: 1, home: 1, atk: 0, def: 1, hp: 1, cap: 12, recruit: {}, bonus: '', penalty: '' },
  { id: 'mason', faction: 'reef', name: 'Mantis Mason', creature: 'mantis shrimp', step: 1, range: 2, home: 2, atk: 2, def: 0, hp: 2, cap: 6, recruit: R1, bonus: 'On a reef tile: your first Living Coral each round is free if grown next to it.', penalty: '-1 Attack in open water' },
  { id: 'gardener', faction: 'reef', name: 'Reef Gardener', creature: 'parrotfish', step: 2, range: 3, home: 3, atk: 1, def: 1, hp: 2, cap: 4, recruit: R2, cantHoldAlone: true, bonus: 'At Sunlight depth: you can grow Living Coral directly below it.', penalty: "Can't hold a tile alone" },
  { id: 'nautilus', faction: 'reef', name: 'Nautilus Warden', creature: 'nautilus', step: 3, range: 4, home: 4, native: true, atk: 1, def: 2, hp: 2, cap: 2, recruit: R3, bonus: "Living Coral in its hex or next to it can't be cleared.", penalty: '-1 Defense in Shallows' },
  { id: 'bonewhale', faction: 'reef', name: 'The Bone Whale', creature: 'a whale skeleton grown over with coral', step: 4, range: 5, home: 5, native: true, atk: 2, def: 2, hp: 3, cap: 1, recruit: R4, slow: true, bonus: 'Once per round, up to 3 of your units in its space move with it, through any tier except the Abyss.', penalty: 'Never moves more than 1 hex' },
  { id: 'keeper', faction: 'reef', name: 'Anemone Keeper', creature: 'clownfish', step: 1, shop: true, range: 2, home: 2, atk: 1, def: 1, hp: 2, cap: 1, recruit: {}, bonus: 'On a tile with an anemone, it gets +1 Attack and +1 Defense. Once per round, in Develop, place 1 anemone for free on a Living Coral tile it holds.', penalty: '' },
  { id: 'manta', faction: 'reef', name: 'Manta Elder', creature: 'manta ray', step: 2, shop: true, range: 3, home: 3, atk: 0, def: 2, hp: 3, cap: 1, recruit: {}, bonus: 'In End, heal 1 HP from one of your units in its space.', penalty: '' },
  { id: 'cathedral', faction: 'reef', name: 'Walking Cathedral', creature: 'spider crab', step: 3, shop: true, range: 4, home: 4, native: true, atk: 1, def: 2, hp: 3, cap: 1, recruit: {}, bonus: 'Its tile counts as Living Coral for Full Bloom, in any tier.', penalty: '' },
  // The Current
  { id: 'frenzied', faction: 'current', name: 'Frenzied', creature: 'dogfish, bonito and remora', step: 0, range: 1, home: 1, atk: 1, def: 0, hp: 1, cap: 12, recruit: {}, bonus: '', penalty: '' },
  { id: 'lurker', faction: 'current', name: 'Reef Lurker', creature: 'moray eel', step: 1, range: 2, home: 2, atk: 2, def: 0, hp: 1, cap: 6, recruit: R1, bonus: 'On a reef tile: +1 Attack in an Ambush.', penalty: '-1 Attack in open water' },
  { id: 'sailfin', faction: 'current', name: 'Sailfin Herald', creature: 'sailfish', step: 2, range: 3, home: 3, atk: 2, def: 0, hp: 1, cap: 4, recruit: R2, cantHoldAlone: true, bonus: 'From Sunlight depth: moves 3 hexes instead of 2.', penalty: "Can't hold a tile alone" },
  { id: 'reaver', faction: 'current', name: 'Goblin Reaver', creature: 'goblin shark', step: 3, range: 4, home: 4, native: true, atk: 2, def: 0, hp: 2, cap: 2, recruit: R3, bonus: 'In Twilight: once per round, takes no damage from a battle you win.', penalty: '-1 Attack in Shallows' },
  { id: 'kraken', faction: 'current', name: 'Kraken-Breaker', creature: 'sperm whale', step: 4, range: 5, home: 5, native: true, atk: 3, def: 1, hp: 3, cap: 1, recruit: R4, bonus: 'After a win, drags the losing units 1 level up or down.', penalty: '-1 Defense in Shallows and Reef' },
  { id: 'needle', faction: 'current', name: 'Needle Volley', creature: 'needlefish', step: 1, shop: true, range: 2, home: 1, atk: 1, def: 0, hp: 1, cap: 1, recruit: {}, bonus: 'Can start a battle with a space 1 level above or below it.', penalty: '' },
  { id: 'courier', faction: 'current', name: 'Swift Courier', creature: 'barracuda', step: 2, shop: true, range: 3, home: 3, atk: 2, def: 0, hp: 2, cap: 1, recruit: {}, bonus: 'When it uses the Current slide, it can bring units from one other space in its hex.', penalty: '' },
  { id: 'hammerhead', faction: 'current', name: 'Hammerhead Raider', creature: 'hammerhead shark', step: 3, shop: true, range: 4, home: 4, native: true, atk: 2, def: 0, hp: 2, cap: 1, recruit: {}, bonus: 'When it helps win a battle, take 1 extra resource from the loser, once per round.', penalty: '' },
  // Midnight Lantern
  { id: 'acolyte', faction: 'lantern', name: 'Acolyte', creature: 'moon jellies and glass squid', step: 0, range: 1, home: 1, atk: 1, def: 0, hp: 1, cap: 12, recruit: {}, bonus: 'Can be offered with Vigil.', penalty: '' },
  { id: 'cuttle', faction: 'lantern', name: 'Veiled Cuttle', creature: 'cuttlefish', step: 1, range: 2, home: 2, atk: 0, def: 1, hp: 2, cap: 6, recruit: R1, bonus: "On a reef tile: once per round, look at one rival's facedown order.", penalty: '' },
  { id: 'velvet', faction: 'lantern', name: 'Velvet Shade', creature: 'vampire squid', step: 2, range: 4, home: 4, native: true, atk: 1, def: 1, hp: 2, cap: 4, recruit: R2, bonus: 'When attacked, may slip 1 hex away before the dice, once per round.', penalty: '-1 Defense above Twilight' },
  { id: 'angler', faction: 'lantern', name: 'Angler Prophet', creature: 'anglerfish', step: 3, range: 5, home: 4, native: true, atk: 1, def: 1, hp: 2, cap: 2, recruit: R3, bonus: 'Lure reaches 3 hexes when measured from it.', penalty: '-1 Attack above Twilight' },
  { id: 'gulper', faction: 'lantern', name: 'Gulper Oracle', creature: 'gulper eel', step: 4, range: 5, home: 5, native: true, atk: 2, def: 1, hp: 3, cap: 1, recruit: R4, bonus: 'Vigil needs only 3 Glow while it is on the board.', penalty: '-1 Defense in Shallows and Reef' },
  { id: 'fallenstar', faction: 'lantern', name: 'Fallen Star', creature: 'starfish', step: 1, shop: true, range: 2, home: 2, atk: 0, def: 1, hp: 2, cap: 1, recruit: {}, bonus: 'Once per round, if it is removed, it grows back at one of your buildings in End. The attacker still gains 1 Authority.', penalty: '' },
  { id: 'sirenbell', faction: 'lantern', name: 'Siren Bell', creature: "lion's mane jellyfish", step: 2, shop: true, range: 3, home: 3, atk: 1, def: 0, hp: 2, cap: 1, recruit: {}, bonus: 'While it is at Sunlight depth, enemies it lures give you 1 Glow as well.', penalty: '' },
  { id: 'deacon', faction: 'lantern', name: 'Dumbo Deacon', creature: 'dumbo octopus', step: 3, shop: true, range: 5, home: 5, native: true, atk: 0, def: 2, hp: 2, cap: 1, recruit: {}, bonus: 'An Acolyte offered in its hex gives 1 more Glow.', penalty: '' },
];

export const UNITS: Record<string, UnitDef> = Object.fromEntries(defs.map(d => [d.id, d]));
export const unitsOf = (f: FactionId) => defs.filter(d => d.faction === f);
export const stepUnit = (f: FactionId, step: number) => defs.find(d => d.faction === f && d.step === step && !d.shop)!;
export const starterOf = (f: FactionId) => stepUnit(f, 0);

// ------------------------------------------------------------------ factions

export interface FactionDef {
  id: FactionId;
  name: string;
  leader: string;
  title: string;
  style: string;
  scoring: string;
  building: string;
  color: string;
  accent: string;
  lore: string;
  /** Ability texts read their numbers from RULES, so they always match play. */
  abilities: () => { name: string; text: string }[];
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  tidepool: {
    id: 'tidepool', name: 'Swarming Tidepool', leader: 'Mother Ooloth', title: 'the Thousand-Mouthed Tide',
    style: 'Huge schools of minnows that attack and defend by numbers', scoring: 'Spreading across the upper three tiers',
    building: 'Spawning Pool', color: '#f2b632', accent: '#ffe08a',
    lore: 'Mother Ooloth wants every drop of the sea to hold something of hers.',
    abilities: () => [
      { name: 'Spawning Pool', text: 'Each pool adds 1 free Brood in End if fewer than 3 are there.' },
      { name: 'Schooling', text: 'Schooling units: 3 or more in one space get +1 Attack and +1 Defense in total. A full group of 6 gets +2 and +2 instead.' },
      { name: 'Many Waters', text: 'In End, gain 1 Authority if you hold tiles in 3 or more tiers, or 2 if you also hold 6 or more tiles in all.' },
      { name: 'Upper waters', text: 'None of its creatures enter the Abyss, and only its squid goes to Twilight.' },
    ],
  },
  reef: {
    id: 'reef', name: 'Living Reef', leader: 'Vhal-Keth', title: 'the Reef That Remembers',
    style: 'Growing coral and anemones', scoring: 'One large connected reef',
    building: 'Reef Altar', color: '#ff6f61', accent: '#ffb3a1',
    lore: 'Vhal-Keth is one mind spread through living coral, and it wants the whole ocean to be reef.',
    abilities: () => [
      { name: 'Living Coral', text: 'In Develop, pay 1 coral each to grow coral on Shallows, Reef or Sunlight tiles you hold or that are next to one you hold. Not on ruins or tiles with enemy pieces. It loots like a reef tile and opens the Reef Market for whoever holds it.' },
      { name: 'Anemones', text: 'In Develop, pay 1 coral and 1 seaweed to place one on Living Coral. Your units there get +1 Defense in total, and the first enemy unit to move onto the tile each round loses 1 HP.' },
      { name: 'First Growth', text: 'The first time you grow Living Coral in each of the three tiers, gain 1 Authority.' },
      { name: 'Full Bloom', text: 'In End, gain 1 Authority if 5 or more of your Living Coral tiles are connected, or 2 if that group includes 2 or more Sunlight tiles.' },
    ],
  },
  current: {
    id: 'current', name: 'The Current', leader: 'Duke Orrac', title: 'the Hunger Between',
    style: 'Hit and run', scoring: 'Winning battles and getting away',
    building: 'Blood Shrine', color: '#e0364f', accent: '#ff9aa6',
    lore: 'Duke Orrac has no body, only an appetite that swims from host to host.',
    abilities: () => [
      { name: 'Riders', text: 'Your free Current slide can go up to 2 hexes instead of 1, right before or right after one of your orders.' },
      { name: 'Hit and Run', text: `In End, gain ${RULES.hitAndRun} Authority if you won a battle you started this round and none of your units share a space with an enemy.` },
      { name: 'Red Water', text: `The first time you win a battle you started at each depth, gain ${RULES.redWater} Authority.` },
    ],
  },
  lantern: {
    id: 'lantern', name: 'Midnight Lantern', leader: 'Ishuun', title: 'the Lantern Below',
    style: 'Dragging enemies down', scoring: 'Lures and sacrifices',
    building: 'Lantern Buoy', color: '#8f6bff', accent: '#8ffcff',
    lore: 'Ishuun is a light at the bottom of the sea, and everything that follows it drowns happy.',
    abilities: () => [
      { name: 'Lure', text: 'Once per round, pull 1 enemy Starter, Reef or Sunlight unit within 2 hexes of your units 1 level deeper, into a neighboring hex if it is already on the floor. If it ends up Out of Depth or in a space with your units, gain 1 Authority. Groups of 3 or more can\'t be lured.' },
      { name: 'Vigil', text: `Once per round, let one of your Acolytes sink. Gain 2 Glow if it was above the Twilight Zone or the Abyss, or 1 anywhere else. At ${RULES.glowGoal} Glow, spend it all for ${RULES.glowAuthority} Authority.` },
    ],
  },
};
export const FACTION_IDS = Object.keys(FACTIONS) as FactionId[];

// -------------------------------------------------------------------- cards

export type CardType = 'unit' | 'upgrade' | 'tactic';
export interface CardDef {
  id: string;
  faction: FactionId;
  name: string;
  type: CardType;
  cost: Cost;
  text: string;
  /** Tactics: whether it is played before its order, after it, or either. */
  when?: 'before' | 'after' | 'either';
}

const U = (faction: FactionId, id: string, cost: Cost): CardDef =>
  ({ id, faction, name: UNITS[id].name, type: 'unit', cost, text: UNITS[id].bonus });
const G = (faction: FactionId, id: string, name: string, cost: Cost, text: string): CardDef =>
  ({ id, faction, name, type: 'upgrade', cost, text });
const T = (faction: FactionId, id: string, name: string, cost: Cost, text: string, when: CardDef['when'] = 'either'): CardDef =>
  ({ id, faction, name, type: 'tactic', cost, text, when });

const cards: CardDef[] = [
  U('tidepool', 'slugnurse', { seaweed: 2, coral: 1 }),
  U('tidepool', 'queen', { seaweed: 2, gold: 1 }),
  U('tidepool', 'giant', { seaweed: 1, coral: 1, gold: 1 }),
  G('tidepool', 'pools', 'Overflowing Pools', { seaweed: 2, coral: 1 }, 'Your Spawning Pools add 2 Brood each End instead of 1.'),
  G('tidepool', 'lungs', 'Salted Lungs', { coral: 3, gold: 1 }, 'Brood can swim at Reef and Sunlight depth.'),
  G('tidepool', 'schools', 'Tighter Schools', { coral: 2, gold: 1 }, 'Schooling needs only 2 units for +1, and 5 for +2.'),
  G('tidepool', 'mouths', 'Thousand Mouths', { seaweed: 2, gold: 1 }, 'In End, remove 1 enemy Starter, Reef or Sunlight unit sharing a space with 4 or more of your schooling units.'),
  G('tidepool', 'voice', "Mother's Voice", { seaweed: 3, coral: 2 }, 'Once per round, move every Brood you have 1 hex.'),
  T('tidepool', 'baitball', 'Bait Ball', { seaweed: 1 }, 'Your units in one space get +2 Defense in total this round.'),
  T('tidepool', 'split', 'Split the School', { seaweed: 1 }, 'Move your units in one space to neighboring spaces in their range, divided however you like.'),
  T('tidepool', 'eggraft', 'Egg Raft', { seaweed: 2 }, 'Place 2 Brood at Shallows depth within 2 hexes of any of your units.'),
  T('tidepool', 'redtide', 'Red Tide', { coral: 1, gold: 1 }, "Enemy units sharing one space with you can't move for the rest of this round or during the next one."),

  U('reef', 'keeper', { coral: 2, seaweed: 1 }),
  U('reef', 'manta', { coral: 2, gold: 1 }),
  U('reef', 'cathedral', { coral: 1, gold: 1, rock: 1 }),
  G('reef', 'polyps', 'Rich Polyps', { coral: 2 }, 'In Tide, gain 1 coral if 3 or more of your Living Coral tiles are connected.'),
  G('reef', 'tunnels', 'Hidden Tunnels', { coral: 2, seaweed: 1 }, 'Your units on Living Coral can use a Move to reach any Living Coral tile in their range that is connected to it.'),
  G('reef', 'stinging', 'Stinging Garden', { coral: 2, gold: 1 }, 'Your anemones sting the first two enemy units each round instead of one.'),
  G('reef', 'roots', 'Deep Roots', { coral: 1, gold: 1, rock: 1 }, 'Clearing your Living Coral or anemones takes 2 enemy units on the tile.'),
  G('reef', 'wakes', 'The Reef Wakes', { rock: 2, gold: 1 }, 'Your units on a Living Coral tile get +1 Attack in total.'),
  T('reef', 'spur', 'Coral Spur', { coral: 1 }, 'Grow 1 Living Coral now, following the normal rules.'),
  T('reef', 'bloom', 'Bloom', { seaweed: 1, coral: 1 }, 'Place 1 anemone now on any of your Living Coral tiles without enemy units.'),
  T('reef', 'bleach', 'Bleach', { seaweed: 1 }, 'Remove one of your Living Coral pieces to gain 2 coral and 1 gold.'),
  T('reef', 'creep', 'Creep', { seaweed: 1 }, 'Move your units on one tile to a neighboring reef or Living Coral tile in their range.'),

  U('current', 'needle', { seaweed: 2, coral: 1 }),
  U('current', 'courier', { seaweed: 1, coral: 1, gold: 1 }),
  U('current', 'hammerhead', { coral: 1, gold: 1, rock: 1 }),
  G('current', 'hunters', 'Open-Water Hunters', { seaweed: 2, coral: 1 }, 'Your units get +1 Attack in total when they start a battle in open water.'),
  G('current', 'scent', 'Blood Scent', { coral: 2, seaweed: 1 }, 'A Move that ends in a space with enemies can go 1 hex further.'),
  G('current', 'riders', 'Faster Riders', { coral: 2, gold: 1 }, 'Your Current slide can go up to 3 hexes.'),
  G('current', 'noshore', 'No Shore', { gold: 1, rock: 1 }, 'Your Current slide also works at Twilight depth.'),
  G('current', 'secondbite', 'Second Bite', { rock: 2, gold: 1 }, 'Once per round, after you win a battle you started, start another one for free.'),
  T('current', 'lunge', 'Lunge', { seaweed: 1 }, 'Get +1 Attack in total in the next battle you start this round.', 'before'),
  T('current', 'cutrun', 'Cut and Run', { seaweed: 1 }, 'After a battle you started, move those units up to 2 hexes.', 'after'),
  T('current', 'undertow', 'Undertow Strike', { coral: 1 }, 'If you win your next battle this round, the loser deals no damage back.', 'before'),
  T('current', 'maelstrom', 'Maelstrom', { coral: 1, gold: 1 }, 'Slide the enemy units in one space at Sunlight depth to a neighboring hex at the same depth.'),

  U('lantern', 'fallenstar', { seaweed: 1, coral: 2 }),
  U('lantern', 'sirenbell', { seaweed: 1, coral: 1, gold: 1 }),
  U('lantern', 'deacon', { gold: 1, rock: 2 }),
  G('lantern', 'shadow', 'Long Shadow', { coral: 2, seaweed: 1 }, 'Lure reaches 1 hex further.'),
  G('lantern', 'falsedawn', 'False Dawn', { coral: 2, gold: 1 }, 'Lure can pull 1 unit out of a group of 3 or more.'),
  G('lantern', 'blackwater', 'Black Water', { coral: 1, rock: 1 }, 'Your units in one space at Twilight depth get +1 Defense in total.'),
  G('lantern', 'candle', 'Candle for the Drowned', { gold: 1, rock: 1 }, 'In End, gain 1 Glow if any enemy unit is Out of Depth.'),
  G('lantern', 'drowned', 'Drowned Choir', { rock: 2, gold: 1 }, 'In End, remove 1 enemy Starter, Reef or Sunlight unit that is Out of Depth.'),
  T('lantern', 'glimmer', 'Glimmer', { seaweed: 1 }, 'Pull 1 enemy Starter, Reef or Sunlight unit next to your units 1 level deeper.'),
  T('lantern', 'dim', 'Dim the Light', { coral: 1 }, "Look at one rival's next facedown order, then swap two of your own if you like."),
  T('lantern', 'sleepers', 'Sleepers', { coral: 1 }, "One enemy unit that is Out of Depth can't move for the rest of this round or during the next one."),
  T('lantern', 'midnight', 'Midnight', { rock: 1 }, 'Pull any 1 enemy unit within 2 hexes of your units 1 level deeper.'),
];
export const CARDS: Record<string, CardDef> = Object.fromEntries(cards.map(c => [c.id, c]));
export const cardsOf = (f: FactionId) => cards.filter(c => c.faction === f);

// ------------------------------------------------------------------- relics

export interface RelicDef { id: string; name: string; when: string; text: string; battle?: boolean }
const relics: RelicDef[] = [
  { id: 'halberd', name: 'Barnacled Halberd', when: 'Attacking, after the dice', text: 'Roll a six-sided die and add it to your total.', battle: true },
  { id: 'shield', name: 'Turtleback Shield', when: 'In a battle', text: 'Your units take 2 less damage.', battle: true },
  { id: 'conch', name: 'War Conch', when: 'After one of your orders', text: 'Take 1 extra Move.' },
  { id: 'drum', name: 'High Tide Drum', when: 'After one of your orders', text: 'Take 1 extra Battle.' },
  { id: 'chariot', name: 'Sunken Chariot', when: 'After one of your orders', text: 'Place 1 Starter unit at each of your buildings.' },
  { id: 'chalice', name: 'Pearl Chalice', when: 'After one of your orders', text: 'Gain 1 gold, then search the relic deck: draw 3 and keep 1.' },
  { id: 'claw', name: "Fisherman's Claw", when: 'After one of your orders', text: 'Take 1 random resource from another player.' },
  { id: 'treatise', name: 'Drowned Treatise', when: 'Defending, after the dice', text: 'Roll a six-sided die and add it to your total.', battle: true },
  { id: 'statue', name: 'Statue of the Goddess', when: 'After one of your orders', text: 'Your units in one space get +1 Attack in total in their next battle, and can only move together until then.' },
  { id: 'bell', name: 'Diving Bell', when: 'After one of your orders', text: "Move one of your units 1 level below its range, except into the Abyss. It isn't Out of Depth until the round ends." },
];
export const RELICS: Record<string, RelicDef> = Object.fromEntries(relics.map(r => [r.id, r]));

export const ORDER_NAMES = { move: 'Move', battle: 'Battle', recruit: 'Recruit', ambush: 'Ambush' } as const;
export const ORDER_TEXT = {
  move: 'Move your units in one space.',
  battle: 'Fight one faction in a space you share, or clear an unguarded piece.',
  recruit: 'Place one unit at each of your buildings.',
  ambush: 'Choose a space with your units. The first enemy to enter it this round is attacked with +1 Attack.',
} as const;
export const ORDER_LIMIT = { move: 3, battle: 3, recruit: 3, ambush: 1 } as const;

export const CACHES = {
  riches: { name: 'Smuggled riches', text: '1 volcanic rock and 1 gold' },
  card: { name: 'Whispered favor', text: 'a free shop card' },
  omen: { name: 'Drowned omen', text: '1 Authority' },
} as const;
