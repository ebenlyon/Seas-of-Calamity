import type { Cost, FactionId, ResId, Role } from './types';

// ---------------------------------------------------------------------------
// Every number a designer might want to tune lives in this file.
// ---------------------------------------------------------------------------

export const RULES = {
  winAt: 30,
  /** Safety net so a game can't run forever; not a rule of the board game. */
  maxRounds: 40,
  startUnits: 4,
  comebackUnits: 2,
  lootBase: 4,
  lootMax: 6,
  buildingCost: { seaweed: 1, coral: 1 } as Cost,
  buildingSupply: 5,
  hexCap: 12,
  hexCapPerFaction: 6,
  keepResources: 8,
  keepRelics: 3,
  marketRate: 2,
  swapRate: 3,
  shopSize: 3,
  refreshCost: { gold: 1 } as Cost,
  maxTactics: 2,
  relicCopies: 2,
  /** Points toward Dominion: each Sunlight tile counts 1, each Twilight tile 2. */
  dominionMin: 4,
  dominionTwilight: 2,
  coralSupply: 12,
  coralCost: { coral: 1 } as Cost,
  anemoneSupply: 6,
  anemoneCost: { coral: 1, seaweed: 1 } as Cost,
  bloomSize: 5,
  glowGoal: 4,
  glowGoalOracle: 3,
  glowAuthority: 2,
  hitAndRun: 3,
  redWater: 3,
  manyWaters: [9, 14],
  /** More tiles needed for Many Waters for each power missing from the game, because the sea is emptier. */
  emptySeat: 2,
  /** Hexes a Move covers: from the home depth, from anywhere else, and extra for the Sailfin. */
  homePace: 3,
  pace: 2,
  commands: 4,
  extraCommand: { gold: 1 } as Cost,
  secondRecruit: { seaweed: 2 } as Cost,
  pledge: 3,
  lanes: 3,
  crampedLanes: 2,
  clashes: 3,
  helpers: 2,
  /** Computer turns run faster while no rivals are this close. */
  quiet: 3,
  /** One for every Twilight tile. */
  caches: { riches: 10, card: 8, omen: 8 },
};

/**
 * Rule sets to choose from when starting a game. "tuned" is the default and
 * matches RULES above; "designed" has the first draft's scoring numbers.
 */
export type RuleSet = 'tuned' | 'designed';
export const RULE_SETS: Record<RuleSet, Pick<typeof RULES, 'hitAndRun' | 'glowAuthority'>> = {
  tuned: { hitAndRun: RULES.hitAndRun, glowAuthority: RULES.glowAuthority },
  designed: { hitAndRun: 1, glowAuthority: 3 },
};
export const useRules = (set: RuleSet) => { Object.assign(RULES, RULE_SETS[set]); };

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
  role: Role;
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

/** Each role adds a speed and one job in battle. */
export const ROLES: Record<Role, { name: string; speed: number; text: string }> = {
  follower: { name: 'Follower', speed: 1, text: 'Cheap and free to recruit. Fills lanes.' },
  vanguard: { name: 'Vanguard', speed: 2, text: 'Charge: +1 Attack in the first clash of a battle you started.' },
  guardian: { name: 'Guardian', speed: 1, text: 'Shield: flanking enemies must hit it first.' },
  scout: { name: 'Scout', speed: 3, text: 'Strikes first, and enemies can\'t stop its Moves.' },
  support: { name: 'Support', speed: 1, text: 'While one is in reserve, one of your lanes gets +1 Attack each clash.' },
  commander: { name: 'Commander', speed: 2, text: 'Gives 1 more Command each round, and 1 more pledge when it fights.' },
};
export const roleOf = (id: string) => ROLES[UNITS[id].role];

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
  { id: 'brood', faction: 'tidepool', name: 'Brood', creature: 'minnows', role: 'follower', step: 0, range: 1, home: 1, atk: 0, def: 0, hp: 1, cap: 12, recruit: {}, schooling: 1, bonus: 'Schooling', penalty: '' },
  { id: 'shellhost', faction: 'tidepool', name: 'Shell Host', creature: 'giant hermit crab', role: 'guardian', step: 1, range: 2, home: 2, atk: 0, def: 2, hp: 2, cap: 6, recruit: R1, bonus: 'On a reef tile: once per round, place 1 Brood at any of your buildings.', penalty: '-1 Defense in open water' },
  { id: 'shoal', faction: 'tidepool', name: 'Silver Shoal', creature: 'sardines', role: 'vanguard', step: 2, range: 3, home: 3, atk: 1, def: 0, hp: 1, cap: 8, recruit: { seaweed: 1 }, schooling: 1, cantHoldAlone: true, bonus: 'Schooling', penalty: "Can't hold a tile alone" },
  { id: 'choir', faction: 'tidepool', name: 'Drift Choir', creature: 'firefly squid', role: 'support', step: 3, range: 4, home: 4, native: true, atk: 1, def: 1, hp: 2, cap: 4, recruit: R3, bonus: 'In Twilight: once per round, place 1 Silver Shoal at Sunlight depth in its hex.', penalty: '-1 Attack in Shallows and Reef' },
  { id: 'greatshoal', faction: 'tidepool', name: 'The Great Shoal', creature: 'thousands of minnows swimming as one', role: 'commander', step: 4, range: 3, home: 3, atk: 2, def: 2, hp: 4, cap: 1, recruit: { seaweed: 2, coral: 2 }, schooling: 3, weight: 3, slow: true, bonus: 'Fights alone in its lane. Counts as 3 units toward the 6-unit limit.', penalty: 'Never moves more than 2 hexes' },
  { id: 'slugnurse', faction: 'tidepool', name: 'Slug Nurse', creature: 'sea slug', role: 'support', step: 1, shop: true, range: 2, home: 2, atk: 0, def: 2, hp: 2, cap: 1, recruit: {}, bonus: 'Your units in its space ignore the first damage they take in each battle.', penalty: '' },
  { id: 'queen', faction: 'tidepool', name: 'Minnow Queen', creature: 'minnow', role: 'scout', step: 2, shop: true, range: 3, home: 3, atk: 1, def: 0, hp: 2, cap: 1, recruit: {}, schooling: 1, bonus: "Schooling. When she moves, up to 3 Brood in her space can move with her, even to Reef or Sunlight depth. They aren't Out of Depth while they share her space.", penalty: '' },
  { id: 'giant', faction: 'tidepool', name: 'Drifting Giant', creature: 'sunfish', role: 'guardian', step: 3, shop: true, range: 3, home: 3, atk: 1, def: 2, hp: 4, cap: 1, recruit: {}, bonus: 'If it holds a tile, loot that tile without counting it toward your limit.', penalty: '' },
  // Living Reef
  { id: 'polyp', faction: 'reef', name: 'Polypbound', creature: 'young urchins and shrimp', role: 'follower', step: 0, range: 1, home: 1, atk: 0, def: 1, hp: 1, cap: 12, recruit: {}, bonus: '', penalty: '' },
  { id: 'mason', faction: 'reef', name: 'Mantis Mason', creature: 'mantis shrimp', role: 'vanguard', step: 1, range: 2, home: 2, atk: 2, def: 0, hp: 2, cap: 6, recruit: R1, bonus: 'On a reef tile: your first Living Coral each round is free if grown next to it.', penalty: '-1 Attack in open water' },
  { id: 'gardener', faction: 'reef', name: 'Reef Gardener', creature: 'parrotfish', role: 'support', step: 2, range: 3, home: 3, atk: 1, def: 1, hp: 2, cap: 4, recruit: R2, cantHoldAlone: true, bonus: 'At Sunlight depth: you can grow Living Coral directly below it.', penalty: "Can't hold a tile alone" },
  { id: 'nautilus', faction: 'reef', name: 'Nautilus Warden', creature: 'nautilus', role: 'guardian', step: 3, range: 4, home: 4, native: true, atk: 1, def: 2, hp: 2, cap: 4, recruit: R3, bonus: "Living Coral in its hex or next to it can't be cleared.", penalty: '-1 Defense in Shallows' },
  { id: 'bonewhale', faction: 'reef', name: 'The Bone Whale', creature: 'a whale skeleton grown over with coral', role: 'commander', step: 4, range: 5, home: 5, native: true, atk: 2, def: 2, hp: 3, cap: 1, recruit: R4, slow: true, bonus: 'Once per round, up to 3 of your units in its space move with it, through any tier except the Abyss.', penalty: 'Never moves more than 2 hexes' },
  { id: 'keeper', faction: 'reef', name: 'Anemone Keeper', creature: 'clownfish', role: 'guardian', step: 1, shop: true, range: 2, home: 2, atk: 1, def: 1, hp: 2, cap: 1, recruit: {}, bonus: 'On a tile with an anemone, it gets +1 Attack and +1 Defense. Once per round, in Develop, place 1 anemone for free on a Living Coral tile it holds.', penalty: '' },
  { id: 'manta', faction: 'reef', name: 'Manta Elder', creature: 'manta ray', role: 'support', step: 2, shop: true, range: 3, home: 3, atk: 0, def: 2, hp: 3, cap: 1, recruit: {}, bonus: 'In End, heal 1 HP from one of your units in its space.', penalty: '' },
  { id: 'cathedral', faction: 'reef', name: 'Walking Cathedral', creature: 'spider crab', role: 'guardian', step: 3, shop: true, range: 4, home: 4, native: true, atk: 1, def: 2, hp: 3, cap: 1, recruit: {}, bonus: 'Its tile counts as Living Coral for Full Bloom, in any tier.', penalty: '' },
  // The Current
  { id: 'frenzied', faction: 'current', name: 'Frenzied', creature: 'dogfish, bonito and remora', role: 'follower', step: 0, range: 1, home: 1, atk: 1, def: 0, hp: 1, cap: 12, recruit: {}, bonus: '', penalty: '' },
  { id: 'lurker', faction: 'current', name: 'Reef Lurker', creature: 'moray eel', role: 'vanguard', step: 1, range: 2, home: 2, atk: 2, def: 0, hp: 1, cap: 6, recruit: R1, bonus: 'On a reef tile: it also charges when it defends.', penalty: '-1 Attack in open water' },
  { id: 'sailfin', faction: 'current', name: 'Sailfin Herald', creature: 'sailfish', role: 'scout', step: 2, range: 3, home: 3, atk: 2, def: 0, hp: 1, cap: 4, recruit: R2, cantHoldAlone: true, bonus: 'From Sunlight depth: moves 4 hexes instead of 3.', penalty: "Can't hold a tile alone" },
  { id: 'reaver', faction: 'current', name: 'Goblin Reaver', creature: 'goblin shark', role: 'vanguard', step: 3, range: 4, home: 4, native: true, atk: 2, def: 0, hp: 2, cap: 4, recruit: R3, bonus: 'In Twilight: ignores the first damage it takes each round.', penalty: '-1 Attack in Shallows' },
  { id: 'kraken', faction: 'current', name: 'Kraken-Breaker', creature: 'sperm whale', role: 'commander', step: 4, range: 5, home: 5, native: true, atk: 3, def: 1, hp: 3, cap: 1, recruit: R4, bonus: 'After a win, drags the losing units 1 level up or down from where they flee to.', penalty: '-1 Defense in Shallows and Reef' },
  { id: 'needle', faction: 'current', name: 'Needle Volley', creature: 'needlefish', role: 'scout', step: 1, shop: true, range: 2, home: 1, atk: 1, def: 0, hp: 1, cap: 1, recruit: {}, bonus: 'Can join your battle 1 level above or below it without using a Command.', penalty: '' },
  { id: 'courier', faction: 'current', name: 'Swift Courier', creature: 'barracuda', role: 'scout', step: 2, shop: true, range: 3, home: 3, atk: 2, def: 0, hp: 2, cap: 1, recruit: {}, bonus: 'When it uses the Current slide, it can bring units from one other space in its hex.', penalty: '' },
  { id: 'hammerhead', faction: 'current', name: 'Hammerhead Raider', creature: 'hammerhead shark', role: 'vanguard', step: 3, shop: true, range: 4, home: 4, native: true, atk: 2, def: 0, hp: 2, cap: 1, recruit: {}, bonus: 'When it helps win a battle, take 1 extra resource from the loser, once per round.', penalty: '' },
  // Midnight Lantern
  { id: 'acolyte', faction: 'lantern', name: 'Acolyte', creature: 'moon jellies and glass squid', role: 'follower', step: 0, range: 1, home: 1, atk: 1, def: 0, hp: 1, cap: 12, recruit: {}, bonus: 'Can be offered with Vigil.', penalty: '' },
  { id: 'cuttle', faction: 'lantern', name: 'Veiled Cuttle', creature: 'cuttlefish', role: 'support', step: 1, range: 2, home: 2, atk: 0, def: 1, hp: 2, cap: 6, recruit: R1, bonus: "On a reef tile: once per round, look at an enemy's pledge before you lock yours.", penalty: '' },
  { id: 'velvet', faction: 'lantern', name: 'Velvet Shade', creature: 'vampire squid', role: 'scout', step: 2, range: 4, home: 4, native: true, atk: 1, def: 1, hp: 2, cap: 4, recruit: R2, bonus: 'Once per round, when attacked, it may slip 1 hex away before the battle, even if it is spent.', penalty: '-1 Defense above Twilight' },
  { id: 'angler', faction: 'lantern', name: 'Angler Prophet', creature: 'anglerfish', role: 'support', step: 3, range: 5, home: 4, native: true, atk: 1, def: 1, hp: 2, cap: 4, recruit: R3, bonus: 'Lure reaches 3 hexes when measured from it.', penalty: '-1 Attack above Twilight' },
  { id: 'gulper', faction: 'lantern', name: 'Gulper Oracle', creature: 'gulper eel', role: 'commander', step: 4, range: 5, home: 5, native: true, atk: 2, def: 1, hp: 3, cap: 1, recruit: R4, bonus: 'Vigil needs only 3 Glow while it is on the board.', penalty: '-1 Defense in Shallows and Reef' },
  { id: 'fallenstar', faction: 'lantern', name: 'Fallen Star', creature: 'starfish', role: 'guardian', step: 1, shop: true, range: 2, home: 2, atk: 0, def: 1, hp: 2, cap: 1, recruit: {}, bonus: 'Once per round, if it is removed, it grows back at one of your buildings in End. The attacker still gains 1 Authority.', penalty: '' },
  { id: 'sirenbell', faction: 'lantern', name: 'Siren Bell', creature: "lion's mane jellyfish", role: 'support', step: 2, shop: true, range: 3, home: 3, atk: 1, def: 0, hp: 2, cap: 1, recruit: {}, bonus: 'While it is at Sunlight depth, enemies it lures give you 1 Glow as well.', penalty: '' },
  { id: 'deacon', faction: 'lantern', name: 'Dumbo Deacon', creature: 'dumbo octopus', role: 'guardian', step: 3, shop: true, range: 5, home: 5, native: true, atk: 0, def: 2, hp: 2, cap: 1, recruit: {}, bonus: 'An Acolyte offered in its hex gives 1 more Glow.', penalty: '' },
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
      { name: 'Schooling', text: 'Up to 3 schooling units share a lane as one fighter, with the best Attack and Defense among them and all their HP. 2 or more get +1 Attack, and 3 also get +1 Defense. One Command brings up to 3 of them as reinforcements.' },
      { name: 'Many Waters', text: `In End, gain 1 Authority if you hold ${RULES.manyWaters[0]} or more tiles spread over 3 or more tiers, or 2 if you hold ${RULES.manyWaters[1]} or more. With fewer than four powers in the game, each missing one adds ${RULES.emptySeat} to both numbers.` },
      { name: 'Upper waters', text: 'None of its creatures enter the Abyss, and only its squid goes to Twilight.' },
    ],
  },
  reef: {
    id: 'reef', name: 'Living Reef', leader: 'Vhal-Keth', title: 'the Reef That Remembers',
    style: 'Growing coral and anemones', scoring: 'One large connected reef',
    building: 'Reef Altar', color: '#ff6f61', accent: '#ffb3a1',
    lore: 'Vhal-Keth is one mind spread through living coral, and it wants the whole ocean to be reef.',
    abilities: () => [
      { name: 'Living Coral', text: 'In Develop, pay 1 coral each to grow coral on Shallows, Reef or Sunlight tiles you hold or that are next to one you hold. Not on ruins or tiles with enemy pieces. It gives cover and loots like a reef tile, and opens the Reef Market for whoever holds it.' },
      { name: 'Anemones', text: 'In Develop, pay 1 coral and 1 seaweed to place one on Living Coral. It adds a second Brace token when you defend there, and the first enemy unit to move onto the tile each round loses 1 HP.' },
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
      { name: 'Riders', text: 'Your free Current slide can go up to 2 hexes instead of 1, right before or right after one of your Commands, even with spent units.' },
      { name: 'Ambush speed', text: 'In a battle you start, your units strike 1 speed faster than usual.' },
      { name: 'No easy exit', text: 'Enemies that withdraw from you take a parting hit. Your own units can withdraw even when they are spent, though not when braced.' },
      { name: 'Hit and Run', text: `In End, gain ${RULES.hitAndRun} Authority if you won a battle you started this round, or an enemy withdrew from you, and none of your units share a space with an enemy.` },
      { name: 'Red Water', text: `The first time you win a battle you started at each depth, gain ${RULES.redWater} Authority.` },
    ],
  },
  lantern: {
    id: 'lantern', name: 'Midnight Lantern', leader: 'Ishuun', title: 'the Lantern Below',
    style: 'Dragging enemies down', scoring: 'Lures and sacrifices',
    building: 'Lantern Buoy', color: '#8f6bff', accent: '#8ffcff',
    lore: 'Ishuun is a light at the bottom of the sea, and everything that follows it drowns happy.',
    abilities: () => [
      { name: 'Lure', text: 'Once per round, pull 1 enemy Starter, Reef or Sunlight unit within 2 hexes of your units 1 level deeper, into a neighboring hex if it is already on the floor. If it ends up Out of Depth or in a space with your units, gain 1 Authority. Groups of 3 or more can\'t be lured. It works on spent and braced units.' },
      { name: 'False light', text: 'Once per battle, after both sides place, swap two enemy lanes.' },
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
  /** Tactics: played on your turn in Maneuver, or in the Spend step of a battle. */
  when?: 'turn' | 'battle' | 'after';
}

const U = (faction: FactionId, id: string, cost: Cost): CardDef =>
  ({ id, faction, name: UNITS[id].name, type: 'unit', cost, text: UNITS[id].bonus });
const G = (faction: FactionId, id: string, name: string, cost: Cost, text: string): CardDef =>
  ({ id, faction, name, type: 'upgrade', cost, text });
const T = (faction: FactionId, id: string, name: string, cost: Cost, text: string, when: CardDef['when'] = 'turn'): CardDef =>
  ({ id, faction, name, type: 'tactic', cost, text, when });

const cards: CardDef[] = [
  U('tidepool', 'slugnurse', { seaweed: 2, coral: 1 }),
  U('tidepool', 'queen', { seaweed: 2, gold: 1 }),
  U('tidepool', 'giant', { seaweed: 1, coral: 1, gold: 1 }),
  G('tidepool', 'pools', 'Overflowing Pools', { seaweed: 2, coral: 1 }, 'Your Spawning Pools add 2 Brood each End instead of 1.'),
  G('tidepool', 'lungs', 'Salted Lungs', { coral: 3, gold: 1 }, 'Brood can swim at Reef and Sunlight depth.'),
  G('tidepool', 'schools', 'Tighter Schools', { coral: 2, gold: 1 }, 'Schools of 2 also get +1 Defense, and schools of 3 get +2 Attack instead of +1.'),
  G('tidepool', 'mouths', 'Thousand Mouths', { seaweed: 2, gold: 1 }, 'In End, remove 1 enemy Starter, Reef or Sunlight unit sharing a space with 4 or more of your schooling units.'),
  G('tidepool', 'voice', "Mother's Voice", { seaweed: 3, coral: 2 }, 'Once per round, move every Brood you have 1 hex.'),
  T('tidepool', 'baitball', 'Bait Ball', { seaweed: 1 }, 'In a battle: every lane of yours gets +1 Defense this clash.', 'battle'),
  T('tidepool', 'split', 'Split the School', { seaweed: 1 }, 'Move your units in one space to neighboring spaces in their range, divided however you like.'),
  T('tidepool', 'eggraft', 'Egg Raft', { seaweed: 2 }, 'Place 2 Brood at Shallows depth within 2 hexes of any of your units.'),
  T('tidepool', 'redtide', 'Red Tide', { coral: 1, gold: 1 }, "Enemy units sharing one space with you can't Move or withdraw for the rest of this round or during the next one."),

  U('reef', 'keeper', { coral: 2, seaweed: 1 }),
  U('reef', 'manta', { coral: 2, gold: 1 }),
  U('reef', 'cathedral', { coral: 1, gold: 1, rock: 1 }),
  G('reef', 'polyps', 'Rich Polyps', { coral: 2 }, 'In Tide, gain 1 coral if 3 or more of your Living Coral tiles are connected.'),
  G('reef', 'tunnels', 'Hidden Tunnels', { coral: 2, seaweed: 1 }, 'Your units on Living Coral can use a Move to reach any Living Coral tile in their range that is connected to it.'),
  G('reef', 'stinging', 'Stinging Garden', { coral: 2, gold: 1 }, 'Your anemones sting the first two enemy units each round instead of one.'),
  G('reef', 'roots', 'Deep Roots', { coral: 1, gold: 1, rock: 1 }, 'Clearing your Living Coral or anemones takes 2 enemy units on the tile.'),
  G('reef', 'wakes', 'The Reef Wakes', { rock: 2, gold: 1 }, 'On a Living Coral tile, one of your lanes gets +1 Attack each clash.'),
  T('reef', 'spur', 'Coral Spur', { coral: 1 }, 'Grow 1 Living Coral now, following the normal rules.'),
  T('reef', 'bloom', 'Bloom', { seaweed: 1, coral: 1 }, 'Place 1 anemone now on any of your Living Coral tiles without enemy units.'),
  T('reef', 'bleach', 'Bleach', { seaweed: 1 }, 'Remove one of your Living Coral pieces to gain 2 coral and 1 gold.'),
  T('reef', 'creep', 'Creep', { seaweed: 1 }, 'Move your units on one tile to a neighboring reef or Living Coral tile in their range.'),

  U('current', 'needle', { seaweed: 2, coral: 1 }),
  U('current', 'courier', { seaweed: 1, coral: 1, gold: 1 }),
  U('current', 'hammerhead', { coral: 1, gold: 1, rock: 1 }),
  G('current', 'hunters', 'Open-Water Hunters', { seaweed: 2, coral: 1 }, 'In a battle you start in open water, one of your lanes gets +1 Attack each clash.'),
  G('current', 'scent', 'Blood Scent', { coral: 2, seaweed: 1 }, 'A Move that ends in a space with enemies can go 1 hex further.'),
  G('current', 'riders', 'Faster Riders', { coral: 2, gold: 1 }, 'Your Current slide can go up to 3 hexes.'),
  G('current', 'noshore', 'No Shore', { gold: 1, rock: 1 }, 'Your Current slide also works at Twilight depth.'),
  G('current', 'secondbite', 'Second Bite', { rock: 2, gold: 1 }, 'Once per round, after you win a battle you started, those units may swim 1 hex, even into another fight.'),
  T('current', 'lunge', 'Lunge', { seaweed: 1 }, 'In a battle you started: one of your lanes gets +2 Attack this clash.', 'battle'),
  T('current', 'cutrun', 'Cut and Run', { seaweed: 1 }, 'After a battle you started, move those units up to 2 hexes.', 'after'),
  T('current', 'undertow', 'Undertow Strike', { coral: 1 }, "In a battle: the enemy in one lane doesn't strike this clash.", 'battle'),
  T('current', 'maelstrom', 'Maelstrom', { coral: 1, gold: 1 }, 'Slide the enemy units in one space at Sunlight depth to a neighboring hex at the same depth.'),

  U('lantern', 'fallenstar', { seaweed: 1, coral: 2 }),
  U('lantern', 'sirenbell', { seaweed: 1, coral: 1, gold: 1 }),
  U('lantern', 'deacon', { gold: 1, rock: 2 }),
  G('lantern', 'shadow', 'Long Shadow', { coral: 2, seaweed: 1 }, 'Lure reaches 1 hex further.'),
  G('lantern', 'falsedawn', 'False Dawn', { coral: 2, gold: 1 }, 'Lure can pull 1 unit out of a group of 3 or more.'),
  G('lantern', 'blackwater', 'Black Water', { coral: 1, rock: 1 }, 'At Twilight depth, one of your lanes gets +1 Defense each clash.'),
  G('lantern', 'candle', 'Candle for the Drowned', { gold: 1, rock: 1 }, 'In End, gain 1 Glow if any enemy unit is Out of Depth.'),
  G('lantern', 'drowned', 'Drowned Choir', { rock: 2, gold: 1 }, 'In End, remove 1 enemy Starter, Reef or Sunlight unit that is Out of Depth.'),
  T('lantern', 'glimmer', 'Glimmer', { seaweed: 1 }, 'Pull 1 enemy Starter, Reef or Sunlight unit next to your units 1 level deeper.'),
  T('lantern', 'dim', 'Dim the Light', { coral: 1 }, 'In a battle: put out 1 resource the enemy pledged. It is lost.', 'battle'),
  T('lantern', 'sleepers', 'Sleepers', { coral: 1 }, "One enemy unit that is Out of Depth can't Move or withdraw for the rest of this round or during the next one."),
  T('lantern', 'midnight', 'Midnight', { rock: 1 }, 'Pull any 1 enemy unit within 2 hexes of your units 1 level deeper.'),
];
export const CARDS: Record<string, CardDef> = Object.fromEntries(cards.map(c => [c.id, c]));
export const cardsOf = (f: FactionId) => cards.filter(c => c.faction === f);

// ------------------------------------------------------------------- relics

export interface RelicDef { id: string; name: string; when: string; text: string; battle?: boolean }
const relics: RelicDef[] = [
  { id: 'halberd', name: 'Barnacled Halberd', when: 'In a battle', text: 'Roll a six-sided die. One of your lanes gets half of it, rounded up, as Attack this clash.', battle: true },
  { id: 'shield', name: 'Turtleback Shield', when: 'In a battle', text: 'One of your lanes takes 2 less damage this clash.', battle: true },
  { id: 'conch', name: 'War Conch', when: 'On your turn', text: 'Gain 1 extra Command.' },
  { id: 'drum', name: 'High Tide Drum', when: 'On your turn', text: 'One of your spent groups becomes fresh again.' },
  { id: 'chariot', name: 'Sunken Chariot', when: 'On your turn', text: 'Place 1 Starter unit at each of your buildings.' },
  { id: 'chalice', name: 'Pearl Chalice', when: 'On your turn', text: 'Gain 1 gold, then search the relic deck: draw 3 and keep 1.' },
  { id: 'claw', name: "Fisherman's Claw", when: 'On your turn', text: 'Take 1 random resource from another player.' },
  { id: 'treatise', name: 'Drowned Treatise', when: 'In a battle', text: 'Roll a six-sided die. One of your lanes gets half of it, rounded up, as Defense this clash.', battle: true },
  { id: 'statue', name: 'Statue of the Goddess', when: 'On your turn', text: 'Your units in one space get +1 Attack in one lane each clash of their next battle, and can only move together until then.' },
  { id: 'bell', name: 'Diving Bell', when: 'On your turn', text: "Move one of your units 1 level below its range, except into the Abyss. It isn't Out of Depth until the round ends." },
];
export const RELICS: Record<string, RelicDef> = Object.fromEntries(relics.map(r => [r.id, r]));

export const COMMANDS = {
  move: { name: 'Move', text: 'Move any of your fresh units in one space together. They are spent where they end.' },
  brace: { name: 'Brace', text: 'A fresh group digs in. It is spent, but gets +1 Defense in one lane each clash.' },
  clear: { name: 'Clear', text: 'A fresh group removes an unguarded enemy building, coral or anemone from its tile. Gain 1 Authority.' },
  pass: { name: 'Pass', text: 'Stop for the round. Each Command you kept can bring reinforcements to a battle.' },
} as const;

/** What each resource does when pledged to a battle. */
export const PLEDGES: Record<ResId, { name: string; text: string }> = {
  seaweed: { name: 'Kelp cover', text: 'Retreat without a parting hit' },
  coral: { name: 'Shell', text: '+1 Defense in one lane this clash' },
  rock: { name: 'Surge', text: '+2 Attack in one lane this clash' },
  gold: { name: 'Bribe', text: 'Swap two of your own lanes' },
};
export const TOKENS: Record<string, { name: string; text: string }> = {
  brace: { name: 'Brace token', text: '+1 Defense' },
  cover: { name: 'Anemone', text: '+1 Defense, in a different lane' },
  support: { name: 'Support in reserve', text: '+1 Attack' },
  wakes: { name: 'The Reef Wakes', text: '+1 Attack' },
  blackwater: { name: 'Black Water', text: '+1 Defense' },
  hunters: { name: 'Open-Water Hunters', text: '+1 Attack' },
  statue: { name: 'Statue of the Goddess', text: '+1 Attack' },
};

export const CACHES = {
  riches: { name: 'Smuggled riches', text: '1 volcanic rock and 1 gold' },
  card: { name: 'Whispered favor', text: 'a free shop card' },
  omen: { name: 'Drowned omen', text: '1 Authority' },
} as const;
