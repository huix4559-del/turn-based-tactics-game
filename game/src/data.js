// Ashen Banner — static game data: terrain rules, unit classes and the two campaign maps.
// Everything here is declarative; engine.js interprets it and render.js draws it.

export const COLS = 12;
export const ROWS = 9;

// Terrain keyed by the single character used in the map strings below.
// cost: movement points to enter (Infinity = impassable). def: damage soaked by a
// defender standing there. evade: hit-chance penalty for attackers shooting into it.
export const TERRAIN = {
  '.': { name: 'Meadow',   cost: 1,        def: 0, evade: 0,  blurb: 'Open ground.' },
  '=': { name: 'Old Road', cost: 1,        def: 0, evade: 0,  blurb: 'Fast, but exposed.' },
  'F': { name: 'Pinewood', cost: 2,        def: 2, evade: 15, blurb: '+2 DEF, attackers −15% hit. Slow to cross.' },
  'H': { name: 'High Hill',cost: 2,        def: 1, evade: 0,  blurb: '+1 DEF, +10% hit and +1 range for bows & spells.' },
  'V': { name: 'Village',  cost: 1,        def: 2, evade: 0,  blurb: '+2 DEF. Restores 3 HP at turn start.' },
  '~': { name: 'River',    cost: Infinity, def: 0, evade: 0,  blurb: 'Impassable. Cross at the bridge.' },
  '#': { name: 'Keep Wall',cost: Infinity, def: 0, evade: 0,  blurb: 'Impassable. Blocks line of sight.' },
};

// Unit classes. range is [min, max] in Manhattan tiles. ability describes the
// cooldown special each hero (and the hexer) can fire instead of a normal attack.
export const CLASSES = {
  knight: {
    name: 'Knight', title: 'Bram the Standard-Bearer', side: 'player',
    hp: 32, move: 5, dmg: 11, def: 3, hit: 92, range: [1, 1], speed: 6, crit: 10,
    weapon: 'Oathblade & tower shield', color: '#d9a441', cloak: '#7a2e2e',
    ability: { id: 'slam', name: 'Shield Slam', cd: 3, range: [1, 1], dmg: 7,
      text: 'Slam an adjacent foe for 7 and STUN it for its next turn.' },
    blurb: 'Armoured anchor. Holds the bridge while the others shoot.',
  },
  archer: {
    name: 'Archer', title: 'Wren of the Pinewood', side: 'player',
    hp: 23, move: 5, dmg: 10, def: 1, hit: 88, range: [2, 3], speed: 9, crit: 18,
    weapon: 'Yew longbow', color: '#5da85f', cloak: '#2e5d3a',
    ability: { id: 'volley', name: 'Pinning Volley', cd: 3, range: [2, 4], dmg: 8,
      text: 'Loose at range 2–4 for 8; the target is PINNED (−2 move next turn).' },
    blurb: 'Long reach, high crit. Deadly from a hill, fragile up close.',
  },
  mage: {
    name: 'Pyromancer', title: 'Sable the Ashen Adept', side: 'player',
    hp: 21, move: 4, dmg: 12, def: 0, hit: 90, range: [1, 2], speed: 7, crit: 12,
    weapon: 'Cinder staff', color: '#e06a3b', cloak: '#4a2a5e',
    ability: { id: 'burst', name: 'Ember Burst', cd: 3, range: [1, 3], dmg: 9, aoe: 1,
      text: 'Detonate a 3×3 patch at range 1–3: 9 fire to every foe inside. No counter.' },
    blurb: 'Glass cannon. Ember Burst punishes enemies who bunch up.',
  },
  cleric: {
    name: 'Lantern Cleric', title: 'Mira of the Hollow Vale', side: 'player',
    hp: 24, move: 5, dmg: 7, def: 1, hit: 90, range: [1, 2], speed: 8, crit: 5,
    weapon: 'Dawn lantern', color: '#e8d27a', cloak: '#2e6b7a',
    ability: { id: 'mend', name: 'Mend', cd: 2, range: [0, 3], heal: 13,
      text: 'Restore 13 HP to an ally within 3 tiles (or herself).' },
    blurb: 'Keeps the banner standing. Her lantern also smites at range 2.',
  },
  raider: {
    name: 'Raider', title: 'Vale Raider', side: 'enemy',
    hp: 24, move: 5, dmg: 10, def: 1, hit: 88, range: [1, 1], speed: 7, crit: 10,
    weapon: 'Notched axe', color: '#b0483e', cloak: '#3d3230',
    blurb: 'Fast axe-man. Rushes whoever looks weakest.',
  },
  crossbow: {
    name: 'Crossbowman', title: 'Crossbowman', side: 'enemy',
    hp: 20, move: 4, dmg: 9, def: 0, hit: 86, range: [2, 3], speed: 5, crit: 12,
    weapon: 'Heavy crossbow', color: '#8a6d4f', cloak: '#33302a',
    blurb: 'Plinks from behind the raiders. Corner him up close.',
  },
  brute: {
    name: 'Brute', title: 'Hollow Brute', side: 'enemy',
    hp: 40, move: 4, dmg: 13, def: 3, hit: 84, range: [1, 1], speed: 4, crit: 8,
    weapon: 'Gate maul', color: '#7d4a8c', cloak: '#2c2433',
    blurb: 'A walking wall. Kite him; never trade blows fairly.',
  },
  hexer: {
    name: 'Hexer', title: 'Ash Hexer', side: 'enemy',
    hp: 19, move: 4, dmg: 11, def: 0, hit: 90, range: [1, 2], speed: 8, crit: 10,
    weapon: 'Hexbrand', color: '#4fb3a9', cloak: '#1f3336',
    ability: { id: 'hexburst', name: 'Hex Burst', cd: 3, range: [1, 3], dmg: 7, aoe: 1,
      text: 'Cursed fire over a 3×3 patch.' },
    blurb: 'Burns clustered heroes. Spread out when she glows.',
  },
  wolf: {
    name: 'War Wolf', title: 'War Wolf', side: 'enemy',
    hp: 18, move: 7, dmg: 9, def: 0, hit: 92, range: [1, 1], speed: 11, crit: 15,
    weapon: 'Fangs', color: '#9aa3ad', cloak: '#4a4f57',
    blurb: 'Seven move. It will reach your back line — screen for it.',
  },
};

// The two campaign maps. Rows are strings of terrain characters, 12 wide, 9 tall.
// spawns list [classId, col, row]; heroes keep their HP between maps (healed 40%).
export const MAPS = [
  {
    name: 'Map 1 — Ember Ford',
    intro: 'Raiders hold the far bank. Cross the bridge, use the pinewood, break them.',
    objective: 'Defeat all 6 raiders',
    rows: [
      '..FF...~..H.',
      '.F....H~.F..',
      '...==..~..F.',
      'H..==.F~....',
      'V...====..H.',
      '....==..~.F.',
      '.FF.==.H~...',
      '....==..~.F.',
      '..H...F.~..V',
    ],
    heroes: [['knight', 1, 4], ['archer', 0, 3], ['mage', 0, 5], ['cleric', 1, 6]],
    enemies: [
      ['raider', 9, 3], ['raider', 10, 5], ['wolf', 9, 6],
      ['crossbow', 11, 2], ['hexer', 10, 7], ['brute', 9, 4],
    ],
  },
  {
    name: 'Map 2 — The Hollow Keep',
    intro: 'Their chief waits behind keep walls. Walls block shots — flank through the gaps.',
    objective: 'Defeat all 7 defenders, chief included',
    rows: [
      '..F..##...H.',
      '.H...#...F..',
      '....F#..==..',
      '.FF..##.==V.',
      '.....H..==..',
      '.V...##.==F.',
      '...F.#..==..',
      '.H...#...F..',
      '..F..##..H..',
    ],
    heroes: [['knight', 1, 4], ['archer', 0, 2], ['mage', 0, 6], ['cleric', 1, 5]],
    enemies: [
      ['raider', 8, 3], ['wolf', 9, 6], ['crossbow', 11, 1], ['hexer', 9, 2],
      ['raider', 8, 5], ['crossbow', 11, 7], ['brute', 10, 4],
    ],
    chief: { col: 10, row: 4, hpBonus: 14, dmgBonus: 3, name: 'Chief Gorvath' },
  },
];

export const DIFFICULTIES = [
  { id: 'story', name: 'Story', enemyHp: -4, enemyDmg: -2, blurb: 'Gentler raiders.' },
  { id: 'normal', name: 'Normal', enemyHp: 0, enemyDmg: 0, blurb: 'The intended fight.' },
  { id: 'hard', name: 'Hard', enemyHp: 6, enemyDmg: 2, blurb: 'For banner veterans.' },
];
