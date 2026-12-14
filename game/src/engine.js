// Ashen Banner — rules engine: seeded RNG, movement ranges (Dijkstra over terrain
// costs), attack ranges with line of sight, damage forecasts, and the enemy AI planner.
// Pure functions over the game state; main.js owns mutation and animation.

import { COLS, ROWS, TERRAIN, CLASSES } from './data.js';

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (c, r) => c + ',' + r;
export const inBounds = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS;
export const dist = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
export const terrainAt = (map, c, r) => TERRAIN[map.rows[r][c]];
export const unitAt = (units, c, r) => units.find((u) => u.hp > 0 && u.col === c && u.row === r) || null;

/** Effective move points, after a Pinning Volley slow. */
export function movePoints(unit) {
  return Math.max(1, CLASSES[unit.cls].move - (unit.pinned ? 2 : 0));
}

/**
 * Dijkstra flood from the unit's tile. Returns a Map key-> {col,row,cost,prev}
 * for every tile the unit may END its move on (allies may be passed through,
 * enemies block, impassable terrain blocks). The start tile is included at cost 0.
 */
export function movementRange(map, units, unit) {
  const budget = movePoints(unit);
  const best = new Map();
  const start = { col: unit.col, row: unit.row, cost: 0, prev: null };
  best.set(key(unit.col, unit.row), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.col, cur.row)).cost) continue;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cur.col + dc, r = cur.row + dr;
      if (!inBounds(c, r)) continue;
      const step = terrainAt(map, c, r).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(units, c, r);
      if (occupant && occupant.side !== unit.side) continue; // enemies block the path
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(c, r);
      if (!best.has(k) || cost < best.get(k).cost) {
        const node = { col: c, row: r, cost, prev: cur };
        best.set(k, node);
        queue.push(node);
      }
    }
  }
  // Cannot stop on a tile another living unit occupies (own start tile excepted).
  for (const [k, node] of [...best]) {
    const occupant = unitAt(units, node.col, node.row);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

/** Reconstruct the tile-by-tile path to a movementRange node, start tile excluded. */
export function pathTo(node) {
  const path = [];
  for (let n = node; n && n.prev; n = n.prev) path.unshift({ col: n.col, row: n.row });
  return path;
}

/** Bresenham line of sight: only keep walls block a shot. */
export function hasLineOfSight(map, from, to) {
  let x0 = from.col, y0 = from.row;
  const x1 = to.col, y1 = to.row;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 64; guard++) {
    if (x0 === x1 && y0 === y1) return true;
    const isEndpoint = (x0 === from.col && y0 === from.row);
    if (!isEndpoint && map.rows[y0][x0] === '#') return false;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return true;
}

/** Weapon range of a unit standing on a tile (hill extends bows/spells by 1). */
export function rangeFrom(map, unit, col, row, rangeOverride) {
  const base = rangeOverride || CLASSES[unit.cls].range;
  const hillBonus = map.rows[row][col] === 'H' && base[1] >= 2 ? 1 : 0;
  return [base[0], base[1] + hillBonus];
}

export function canHitFrom(map, unit, col, row, target, rangeOverride) {
  const [lo, hi] = rangeFrom(map, unit, col, row, rangeOverride);
  const d = Math.abs(col - target.col) + Math.abs(row - target.row);
  if (d < lo || d > hi) return false;
  if (d > 1 && !hasLineOfSight(map, { col, row }, target)) return false;
  return true;
}

/** Every tile a unit could attack from its current position (for the red overlay). */
export function attackTiles(map, unit, rangeOverride) {
  const [lo, hi] = rangeFrom(map, unit, unit.col, unit.row, rangeOverride);
  const tiles = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const d = Math.abs(c - unit.col) + Math.abs(r - unit.row);
    if (d < lo || d > hi) continue;
    if (d > 1 && !hasLineOfSight(map, unit, { col: c, row: r })) continue;
    tiles.push({ col: c, row: r });
  }
  return tiles;
}

/**
 * Damage forecast for attacker striking defender (normal attack, or an ability
 * with fixed damage). Terrain defence and the defender's armour soak damage;
 * pinewood evade and high ground shift the hit chance. Returns everything the
 * forecast panel and the resolver need, including the counterattack if any.
 */
export function forecast(map, attacker, defender, ability) {
  const aCls = CLASSES[attacker.cls], dCls = CLASSES[defender.cls];
  const rawDmg = ability ? ability.dmg : aCls.dmg + (attacker.dmgBonus || 0);
  const soak = dCls.def + terrainAt(map, defender.col, defender.row).def;
  const dmg = Math.max(1, rawDmg - soak);
  let hit = aCls.hit - terrainAt(map, defender.col, defender.row).evade;
  if (map.rows[attacker.row][attacker.col] === 'H') hit += 10;
  hit = Math.max(50, Math.min(100, hit));
  const crit = aCls.crit;
  let counter = null;
  if (!ability && defender.hp > dmg && canHitFrom(map, defender, defender.col, defender.row, attacker)) {
    const cSoak = aCls.def + terrainAt(map, attacker.col, attacker.row).def;
    let cHit = dCls.hit - terrainAt(map, attacker.col, attacker.row).evade;
    if (map.rows[defender.row][defender.col] === 'H') cHit += 10;
    counter = {
      dmg: Math.max(1, dCls.dmg + (defender.dmgBonus || 0) - cSoak),
      hit: Math.max(50, Math.min(100, cHit)),
      crit: dCls.crit,
    };
  }
  return { dmg, hit, crit, counter, kills: dmg >= defender.hp };
}

/** Roll one strike. Returns {hit, crit, dmg} — dmg is 0 on a miss. */
export function rollStrike(rng, fc) {
  if (rng() * 100 >= fc.hit) return { hit: false, crit: false, dmg: 0 };
  const crit = rng() * 100 < fc.crit;
  return { hit: true, crit, dmg: crit ? Math.round(fc.dmg * 1.6) : fc.dmg };
}

/**
 * Enemy AI planner. For one enemy, consider every reachable tile and every hero
 * it could strike from there (normal attack, or its AoE ability when ready and
 * at least two heroes would burn, or a single hero is nearly dead). Score =
 * expected damage dealt (kills and wounded targets weigh extra) minus expected
 * counter damage, with small preferences for defensive terrain and closing in.
 * If nothing is in reach, advance toward the nearest hero along its best tile.
 * Returns {path, dest, target|null, ability|null, aoeCenter|null}.
 */
export function planEnemy(map, units, enemy) {
  const heroes = units.filter((u) => u.side === 'player' && u.hp > 0);
  const range = movementRange(map, units, enemy);
  const ability = CLASSES[enemy.cls].ability;
  const abilityReady = ability && enemy.cd <= 0;
  let best = null;

  const consider = (plan, score) => { if (!best || score > best.score) best = { ...plan, score }; };

  for (const node of range.values()) {
    const ghost = { ...enemy, col: node.col, row: node.row };
    const groundBonus = terrainAt(map, node.col, node.row).def * 1.5;
    for (const hero of heroes) {
      if (canHitFrom(map, ghost, node.col, node.row, hero)) {
        const fc = forecast(map, ghost, hero);
        let score = (fc.dmg * fc.hit) / 100 + groundBonus;
        if (fc.kills) score += 30;                       // finish them
        score += (1 - hero.hp / hero.maxHp) * 8;          // prefer wounded prey
        if (hero.cls === 'cleric' || hero.cls === 'mage') score += 3; // hunt the back line
        if (fc.counter) score -= (fc.counter.dmg * fc.counter.hit) / 100 * 0.8;
        consider({ path: pathTo(node), dest: node, target: hero, ability: null }, score);
      }
      if (abilityReady && ability.aoe) {
        // Centre the blast on the hero; count every hero caught in the 3x3.
        const d = Math.abs(node.col - hero.col) + Math.abs(node.row - hero.row);
        const [lo, hi] = rangeFrom(map, ghost, node.col, node.row, ability.range);
        if (d >= lo && d <= hi && hasLineOfSight(map, ghost, hero)) {
          const caught = heroes.filter((h) => Math.abs(h.col - hero.col) <= 1 && Math.abs(h.row - hero.row) <= 1);
          if (caught.length >= 2 || hero.hp <= ability.dmg) {
            const total = caught.reduce((s, h) => s + Math.min(ability.dmg, h.hp), 0);
            consider(
              { path: pathTo(node), dest: node, target: hero, ability, aoeCenter: { col: hero.col, row: hero.row } },
              total * 1.15 + groundBonus + (caught.some((h) => h.hp <= ability.dmg) ? 25 : 0),
            );
          }
        }
      }
    }
    // Advance option: end closer to the nearest hero, favouring cover.
    const nearest = Math.min(...heroes.map((h) => Math.abs(node.col - h.col) + Math.abs(node.row - h.row)));
    consider({ path: pathTo(node), dest: node, target: null, ability: null },
      -nearest * 2 + groundBonus - node.cost * 0.05);
  }
  return best;
}

/** Turn-order strip: living units by speed, heroes first on ties. */
export function turnOrder(units) {
  return units
    .filter((u) => u.hp > 0)
    .slice()
    .sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed ||
      (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1));
}
