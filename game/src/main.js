// Ashen Banner — game state, turn flow, input (mouse + keyboard), combat
// resolution with animation, the enemy phase, and deterministic screenshot
// staging (?shot=cover|title|ability|victory&seed=1). Rules live in engine.js,
// content in data.js, drawing in render.js, sound in audio.js.

import { COLS, ROWS, CLASSES, MAPS, DIFFICULTIES, TERRAIN } from './data.js';
import {
  makeRng, key, unitAt, movementRange, pathTo, attackTiles, canHitFrom,
  forecast, rollStrike, planEnemy, hasLineOfSight, rangeFrom,
} from './engine.js';
import { render, layoutButtons, tileCenter, TILE, OX, OY, W, H } from './render.js';
import { Sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const sfx = new Sfx();

const G = {
  screen: 'title', phase: 'player', mode: 'idle', busy: false,
  map: MAPS[0], mapIndex: 0, units: [], turn: 1,
  selected: null, hoverUnit: null, cursor: { col: 1, row: 4 },
  moveTiles: null, atkTiles: null, pathPreview: null,
  forecast: null, healPreview: null, abilityAim: null,
  log: [], floaters: [], particles: [], shake: 0, time: 0,
  difficulty: DIFFICULTIES[1], muted: false, hoverButton: null,
  stats: { turns: 0, kills: 0 }, rating: 'S', ratingText: '',
  banner: null, preMove: null, rng: makeRng(seed), nextId: 1,
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = Math.floor(W * scale) + 'px';
  canvas.style.height = Math.floor(H * scale) + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const heroes = () => G.units.filter((u) => u.side === 'player');
const enemies = () => G.units.filter((u) => u.side === 'enemy');
const alive = (list) => list.filter((u) => u.hp > 0);

function log(line) {
  G.log.push(line);
  if (G.log.length > 30) G.log.shift();
  if (statusEl) statusEl.textContent = line;
}

function banner(text, sub = '', secs = 1.6) {
  G.banner = { text, sub, until: G.time + secs };
}

function floater(col, row, text, color = '#ffd977', size = 26) {
  const { x, y } = tileCenter(col, row);
  G.floaters.push({ x, y: y - 34, text, color, size, life: 1.15 });
}

function burst(col, row, color, n = 16, speed = 130) {
  const { x, y } = tileCenter(col, row);
  for (let i = 0; i < n; i++) {
    const a = G.rng() * Math.PI * 2, v = speed * (0.35 + G.rng() * 0.85);
    G.particles.push({
      x, y: y - 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70,
      size: 2 + G.rng() * 3.4, color, life: 0.55 + G.rng() * 0.4, maxLife: 0.95,
    });
  }
}

// ------------------------------------------------------------------ setup
function makeUnit(cls, col, row, hpOverride) {
  const C = CLASSES[cls];
  let maxHp = C.hp, dmgBonus = 0, name = C.title.split(' ')[0];
  if (C.side === 'enemy') {
    maxHp = Math.max(8, C.hp + G.difficulty.enemyHp);
    dmgBonus = G.difficulty.enemyDmg;
    name = C.name;
  }
  const u = {
    id: G.nextId++, cls, side: C.side, col, row, name,
    maxHp, hp: hpOverride != null ? Math.min(maxHp, hpOverride) : maxHp,
    dmgBonus, acted: false, cd: 0, stunned: false, pinned: false,
    px: 0, py: 0, flash: 0, deathT: 0, isChief: false,
  };
  return u;
}

function loadMap(index, heroHp = {}) {
  G.mapIndex = index;
  G.map = MAPS[index];
  G.units = [];
  G.turn = 1;
  G.phase = 'player';
  G.mode = 'idle';
  G.selected = null; G.hoverUnit = null; G.forecast = null;
  G.healPreview = null; G.abilityAim = null; G.pathPreview = null;
  G.moveTiles = null; G.atkTiles = null; G.preMove = null;
  for (const [cls, c, r] of G.map.heroes) G.units.push(makeUnit(cls, c, r, heroHp[cls]));
  for (const [cls, c, r] of G.map.enemies) {
    const u = makeUnit(cls, c, r);
    if (G.map.chief && c === G.map.chief.col && r === G.map.chief.row) {
      u.isChief = true;
      u.name = G.map.chief.name;
      u.maxHp += G.map.chief.hpBonus;
      u.hp = u.maxHp;
      u.dmgBonus += G.map.chief.dmgBonus;
    }
    G.units.push(u);
  }
  G.cursor = { col: G.map.heroes[0][1], row: G.map.heroes[0][2] };
  log(G.map.name + ' — ' + G.map.objective + '.');
}

function startCampaign() {
  G.rng = makeRng(seed);
  G.nextId = 1;
  G.stats = { turns: 0, kills: 0 };
  G.log = [];
  loadMap(0);
  G.screen = 'battle';
  banner(G.map.name.toUpperCase(), G.map.intro, 2.2);
  selectUnit(alive(heroes())[0]);
  sfx.turn();
}

// ------------------------------------------------------------------ selection & overlays
function refreshOverlays() {
  const sel = G.selected;
  G.moveTiles = null; G.atkTiles = null; G.pathPreview = null;
  if (!sel || sel.hp <= 0 || sel.acted || G.phase !== 'player' || G.screen !== 'battle') return;
  if (G.mode === 'idle') G.moveTiles = movementRange(G.map, G.units, sel);
  const ability = CLASSES[sel.cls].ability;
  if (G.mode === 'ability' && ability) {
    G.atkTiles = attackTiles(G.map, sel, ability.range);
  } else if (G.mode !== 'ability') {
    G.atkTiles = attackTiles(G.map, sel);
  }
}

function selectUnit(unit) {
  G.selected = unit;
  G.mode = 'idle';
  G.preMove = null;
  G.abilityAim = null;
  if (unit) {
    G.cursor = { col: unit.col, row: unit.row };
    sfx.select();
  }
  refreshOverlays();
  updateHover();
}

function abilityOf(unit) { return unit ? CLASSES[unit.cls].ability : null; }

function canUseAbilityOn(unit, target) {
  const ability = abilityOf(unit);
  if (!ability || unit.cd > 0 || ability.aoe) return false;
  if (ability.heal) {
    if (target.side !== 'player' || target.hp <= 0) return false;
    const d = Math.abs(unit.col - target.col) + Math.abs(unit.row - target.row);
    return d >= ability.range[0] && d <= ability.range[1];
  }
  return target.side !== unit.side && target.hp > 0 &&
    canHitFrom(G.map, unit, unit.col, unit.row, target, ability.range);
}

function updateHover() {
  const { col, row } = G.cursor;
  G.hoverUnit = unitAt(G.units, col, row);
  G.forecast = null; G.healPreview = null; G.abilityAim = null; G.pathPreview = null;
  const sel = G.selected;
  if (!sel || G.phase !== 'player' || G.screen !== 'battle' || sel.acted) return;
  const ability = abilityOf(sel);
  if (G.mode === 'ability' && ability && ability.aoe) {
    const d = Math.abs(sel.col - col) + Math.abs(sel.row - row);
    const [lo, hi] = rangeFrom(G.map, sel, sel.col, sel.row, ability.range);
    if (d >= lo && d <= hi && hasLineOfSight(G.map, sel, { col, row })) {
      G.abilityAim = { col, row };
    }
    return;
  }
  if (G.hoverUnit && G.hoverUnit.side === 'enemy' && G.hoverUnit.hp > 0) {
    if (G.mode === 'ability' && canUseAbilityOn(sel, G.hoverUnit)) {
      G.forecast = { attacker: sel, defender: G.hoverUnit, fc: forecast(G.map, sel, G.hoverUnit, ability) };
    } else if (G.mode !== 'ability' && canHitFrom(G.map, sel, sel.col, sel.row, G.hoverUnit)) {
      G.forecast = { attacker: sel, defender: G.hoverUnit, fc: forecast(G.map, sel, G.hoverUnit) };
    }
  }
  if (G.mode === 'ability' && ability && ability.heal && G.hoverUnit &&
      canUseAbilityOn(sel, G.hoverUnit)) {
    G.healPreview = {
      target: G.hoverUnit,
      amount: Math.min(ability.heal, G.hoverUnit.maxHp - G.hoverUnit.hp),
    };
  }
  if (G.mode === 'idle' && G.moveTiles) {
    const node = G.moveTiles.get(key(col, row));
    if (node && node.cost > 0) G.pathPreview = pathTo(node);
  }
}

// ------------------------------------------------------------------ animation helpers
async function animateMove(unit, path) {
  for (const step of path) {
    const from = tileCenter(unit.col, unit.row);
    const to = tileCenter(step.col, step.row);
    const t0 = performance.now(), dur = 105;
    sfx.step();
    while (true) {
      const t = Math.min(1, (performance.now() - t0) / dur);
      unit.px = (to.x - from.x) * t;
      unit.py = (to.y - from.y) * t - Math.sin(t * Math.PI) * 7;
      if (t >= 1) break;
      await sleep(16);
    }
    unit.col = step.col; unit.row = step.row;
    unit.px = 0; unit.py = 0;
  }
}

async function animateStrike(attacker, defender, ranged) {
  if (ranged) {
    sfx.shoot();
    const a = tileCenter(attacker.col, attacker.row);
    const b = tileCenter(defender.col, defender.row);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      G.particles.push({
        x: a.x + (b.x - a.x) * t, y: a.y - 30 + (b.y - a.y) * t - Math.sin(t * Math.PI) * 34,
        vx: 0, vy: 0, size: 3.2, color: '#ffe9a3', life: 0.22, maxLife: 0.22,
      });
      await sleep(18);
    }
  } else {
    sfx.swing();
    const dx = Math.sign(defender.col - attacker.col) * 15;
    const dy = Math.sign(defender.row - attacker.row) * 10;
    attacker.px = dx; attacker.py = dy;
    await sleep(130);
    attacker.px = 0; attacker.py = 0;
    await sleep(60);
  }
}

function applyDamage(target, dmg, sourceName) {
  target.hp = Math.max(0, target.hp - dmg);
  target.flash = 0.9;
  if (target.hp <= 0) {
    target.deathT = 1;
    burst(target.col, target.row, target.side === 'player' ? '#ffd977' : '#ff8a70', 26, 170);
    floater(target.col, target.row, '💀 FALLEN', '#ff9a8a', 24);
    sfx.death();
    log(`${target.name} falls${sourceName ? ' to ' + sourceName : ''}!`);
    if (target.side === 'enemy') G.stats.kills++;
  }
}

async function resolveStrike(attacker, defender, ability) {
  const fc = forecast(G.map, attacker, defender, ability);
  const ranged = Math.abs(attacker.col - defender.col) + Math.abs(attacker.row - defender.row) > 1;
  await animateStrike(attacker, defender, ranged);
  const roll = rollStrike(G.rng, fc);
  if (!roll.hit) {
    floater(defender.col, defender.row, 'MISS', '#cfd6e4', 24);
    log(`${attacker.name} misses ${defender.name} (${fc.hit}% hit — ` +
      `${TERRAIN[G.map.rows[defender.row][defender.col]].name} cover).`);
    sfx.miss();
  } else {
    applyDamage(defender, roll.dmg, attacker.name);
    floater(defender.col, defender.row, (roll.crit ? 'CRIT ' : '') + '-' + roll.dmg,
      roll.crit ? '#ffd23e' : '#ff6b57', roll.crit ? 34 : 28);
    burst(defender.col, defender.row, '#ffb347', roll.crit ? 22 : 12);
    G.shake = roll.crit ? 7 : 4;
    if (roll.crit) sfx.crit(); else sfx.hit();
    log(`${attacker.name} hits ${defender.name} for ${roll.dmg}${roll.crit ? ' (crit!)' : ''}.`);
  }
  await sleep(320);
  // Counterattack, only against a plain attack the defender survived.
  if (!ability && defender.hp > 0 && fc.counter) {
    const cRoll = rollStrike(G.rng, fc.counter);
    await animateStrike(defender, attacker,
      Math.abs(attacker.col - defender.col) + Math.abs(attacker.row - defender.row) > 1);
    if (!cRoll.hit) {
      floater(attacker.col, attacker.row, 'MISS', '#cfd6e4', 22);
      log(`${defender.name}'s counter misses.`);
      sfx.miss();
    } else {
      applyDamage(attacker, cRoll.dmg, defender.name);
      floater(attacker.col, attacker.row, '-' + cRoll.dmg, '#ff6b57', 26);
      sfx.hit();
      log(`${defender.name} counters for ${cRoll.dmg}.`);
    }
    await sleep(300);
  }
}

async function resolveAbility(unit, target, aimTile) {
  const ability = abilityOf(unit);
  unit.cd = ability.cd;
  if (ability.aoe) {
    sfx.fire();
    G.shake = 8;
    const caught = alive(G.units).filter((u) => u.side !== unit.side &&
      Math.abs(u.col - aimTile.col) <= 1 && Math.abs(u.row - aimTile.row) <= 1);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const c = aimTile.col + dc, r = aimTile.row + dr;
      if (c >= 0 && r >= 0 && c < COLS && r < ROWS) burst(c, r, '#ff8a3d', 10, 120);
    }
    floater(aimTile.col, aimTile.row, '✦ ' + ability.name, '#ffb347', 26);
    await sleep(280);
    if (!caught.length) log(`${unit.name}'s ${ability.name} scorches empty ground.`);
    for (const victim of caught) {
      const fc = forecast(G.map, unit, victim, ability);
      const roll = rollStrike(G.rng, { ...fc, crit: 0 });
      if (!roll.hit) {
        floater(victim.col, victim.row, 'MISS', '#cfd6e4', 22);
        log(`${victim.name} dodges the flames.`);
      } else {
        applyDamage(victim, roll.dmg, unit.name);
        floater(victim.col, victim.row, '-' + roll.dmg, '#ff9a3d', 28);
        log(`${ability.name} burns ${victim.name} for ${roll.dmg}.`);
      }
    }
    await sleep(380);
  } else if (ability.heal) {
    sfx.heal();
    const amount = Math.min(ability.heal, target.maxHp - target.hp);
    target.hp += amount;
    burst(target.col, target.row, '#8df58a', 20, 90);
    floater(target.col, target.row, '+' + amount + ' HP', '#8df58a', 28);
    log(`${unit.name} mends ${target.name} for ${amount} HP.`);
    await sleep(420);
  } else {
    await resolveStrike(unit, target, ability);
    if (target.hp > 0 && ability.id === 'slam') {
      target.stunned = true;
      floater(target.col, target.row, '💫 STUNNED', '#ffd23e', 23);
      log(`${target.name} is stunned and will lose its next turn.`);
      sfx.stun();
    }
    if (target.hp > 0 && ability.id === 'volley') {
      target.pinned = true;
      floater(target.col, target.row, '📌 PINNED', '#ffd23e', 23);
      log(`${target.name} is pinned (−2 move next turn).`);
    }
    await sleep(220);
  }
}

// ------------------------------------------------------------------ turn flow
function checkBattleEnd() {
  if (alive(enemies()).length === 0) {
    G.stats.turns += G.turn;
    if (G.mapIndex === 0) {
      G.screen = 'mapclear';
      sfx.victory();
    } else {
      const standing = alive(heroes()).length;
      const hpFrac = alive(heroes()).reduce((s, u) => s + u.hp / u.maxHp, 0) / 4;
      const score = standing * 25 + hpFrac * 30 - Math.max(0, G.stats.turns - 12) * 2;
      G.rating = score >= 105 ? 'S' : score >= 82 ? 'A' : score >= 58 ? 'B' : 'C';
      G.ratingText = { S: 'a flawless banner!', A: 'a proud victory.', B: 'hard-won.', C: 'barely standing.' }[G.rating];
      G.screen = 'victory';
      sfx.victory();
    }
    log('Victory on ' + G.map.name + '!');
    return true;
  }
  if (alive(heroes()).length === 0) {
    G.stats.turns += G.turn;
    G.screen = 'defeat';
    sfx.defeat();
    log('The squad has fallen.');
    return true;
  }
  return false;
}

function finishUnitTurn(unit) {
  unit.acted = true;
  unit.pinned = false;
  if (G.selected === unit) { G.selected = null; G.mode = 'idle'; }
  G.moveTiles = null; G.atkTiles = null; G.forecast = null; G.abilityAim = null;
  if (checkBattleEnd()) return;
  const next = alive(heroes()).find((u) => !u.acted);
  if (next && G.phase === 'player') selectUnit(next);
  else if (G.phase === 'player') {
    log('All heroes have acted — ending turn.');
    endTurn();
  }
}

async function heroAttack(target, ability) {
  const unit = G.selected;
  G.busy = true;
  G.forecast = null; G.abilityAim = null;
  if (ability) await resolveAbility(unit, target, null);
  else await resolveStrike(unit, target, null);
  G.busy = false;
  finishUnitTurn(unit);
}

async function heroAbilityTile(aimTile) {
  const unit = G.selected;
  G.busy = true;
  await resolveAbility(unit, null, aimTile);
  G.busy = false;
  finishUnitTurn(unit);
}

async function heroMove(node) {
  const unit = G.selected;
  G.busy = true;
  G.preMove = { col: unit.col, row: unit.row };
  await animateMove(unit, pathTo(node));
  G.busy = false;
  G.mode = 'moved';
  G.cursor = { col: unit.col, row: unit.row };
  refreshOverlays();
  updateHover();
  const targets = alive(enemies()).filter((e) => canHitFrom(G.map, unit, unit.col, unit.row, e));
  log(targets.length
    ? `${unit.name} moves — ${targets.length} foe${targets.length > 1 ? 's' : ''} in range. Click to attack, or Wait.`
    : `${unit.name} moves. No foe in range — Wait, or Undo.`);
}

function villageHeal(side) {
  for (const u of alive(G.units).filter((x) => x.side === side)) {
    if (G.map.rows[u.row][u.col] === 'V' && u.hp < u.maxHp) {
      const amount = Math.min(3, u.maxHp - u.hp);
      u.hp += amount;
      floater(u.col, u.row, '+' + amount, '#8df58a', 20);
      log(`${u.name} rests in the village (+${amount} HP).`);
    }
  }
}

async function enemyPhase() {
  G.phase = 'enemy';
  G.selected = null; G.moveTiles = null; G.atkTiles = null; G.forecast = null;
  banner('ENEMY TURN', '', 1.1);
  sfx.turn();
  await sleep(750);
  villageHeal('enemy');
  for (const e of alive(enemies())) if (e.cd > 0) e.cd--;
  const order = alive(enemies()).slice()
    .sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed);
  for (const enemy of order) {
    if (enemy.hp <= 0 || G.screen !== 'battle') continue;
    if (enemy.stunned) {
      enemy.stunned = false;
      enemy.acted = true;
      floater(enemy.col, enemy.row, '💫 STUNNED', '#ffd23e', 22);
      log(`${enemy.name} is stunned and loses its turn.`);
      await sleep(650);
      continue;
    }
    G.cursor = { col: enemy.col, row: enemy.row };
    const plan = planEnemy(G.map, G.units, enemy);
    if (plan && plan.path.length) await animateMove(enemy, plan.path);
    await sleep(160);
    if (plan && plan.ability && plan.aoeCenter) {
      await resolveAbility(enemy, null, plan.aoeCenter);
    } else if (plan && plan.target && plan.target.hp > 0) {
      await resolveStrike(enemy, plan.target, null);
    } else {
      log(`${enemy.name} advances.`);
      await sleep(220);
    }
    enemy.acted = true;
    enemy.pinned = false;
    if (checkBattleEnd()) return;
    await sleep(240);
  }
  // Back to the player.
  G.turn++;
  G.phase = 'player';
  for (const h of heroes()) { h.acted = false; if (h.cd > 0) h.cd--; }
  for (const e of enemies()) e.acted = false;
  villageHeal('player');
  banner('YOUR TURN', `Turn ${G.turn} — ${alive(enemies()).length} foes remain`, 1.2);
  sfx.turn();
  const first = alive(heroes())[0];
  if (first) selectUnit(first);
}

function endTurn() {
  if (G.phase !== 'player' || G.busy || G.screen !== 'battle') return;
  for (const h of heroes()) h.acted = true;
  enemyPhase();
}

// ------------------------------------------------------------------ input
function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = (ev.clientX - rect.left) * (W / rect.width);
  const y = (ev.clientY - rect.top) * (H / rect.height);
  return { x, y, col: Math.floor((x - OX) / TILE), row: Math.floor((y - OY) / TILE) };
}

function buttonAt(x, y) {
  return layoutButtons(G).find((b) => b.enabled !== false &&
    x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
}

function handleButton(id) {
  sfx.ensure();
  if (id === 'mute') { G.muted = sfx.toggleMute(); return; }
  if (id.startsWith('diff:')) {
    G.difficulty = DIFFICULTIES.find((d) => d.id === id.slice(5)) || G.difficulty;
    sfx.select();
    return;
  }
  if (id === 'start' || id === 'again') { startCampaign(); return; }
  if (id === 'title') { G.screen = 'title'; return; }
  if (id === 'next') {
    const carry = {};
    for (const h of heroes()) {
      carry[h.cls] = h.hp > 0 ? Math.min(h.maxHp, h.hp + Math.round(h.maxHp * 0.4)) : Math.round(h.maxHp * 0.5);
    }
    loadMap(1, carry);
    G.screen = 'battle';
    banner(G.map.name.toUpperCase(), G.map.intro, 2.2);
    selectUnit(alive(heroes())[0]);
    sfx.turn();
    return;
  }
  if (G.screen !== 'battle' || G.phase !== 'player' || G.busy) return;
  if (id === 'endturn') endTurn();
  else if (id === 'restart') startCampaign();
  else if (id === 'wait' && G.selected) { log(`${G.selected.name} waits.`); finishUnitTurn(G.selected); }
  else if (id === 'undo' && G.selected && G.preMove) {
    G.selected.col = G.preMove.col; G.selected.row = G.preMove.row;
    G.mode = 'idle'; G.preMove = null;
    G.cursor = { col: G.selected.col, row: G.selected.row };
    refreshOverlays(); updateHover(); sfx.cursor();
  } else if (id === 'ability') toggleAbility();
}

function toggleAbility() {
  const sel = G.selected;
  if (!sel || sel.acted || G.phase !== 'player' || G.busy) return;
  const ability = abilityOf(sel);
  if (!ability || sel.cd > 0) { sfx.deny(); return; }
  G.mode = G.mode === 'ability' ? (G.preMove ? 'moved' : 'idle') : 'ability';
  if (G.mode === 'ability') log(`${sel.name}: ${ability.name} — ${ability.text}`);
  refreshOverlays();
  updateHover();
  sfx.select();
}

function clickTile(col, row) {
  if (G.screen !== 'battle' || G.busy || G.phase !== 'player') return;
  if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return;
  G.cursor = { col, row };
  updateHover();
  const clicked = unitAt(G.units, col, row);
  const sel = G.selected;
  const ability = abilityOf(sel);

  if (sel && !sel.acted && G.mode === 'ability' && ability) {
    if (ability.aoe && G.abilityAim) { heroAbilityTile(G.abilityAim); return; }
    if (clicked && canUseAbilityOn(sel, clicked)) { heroAttack(clicked, ability); return; }
    if (clicked === sel && ability.heal) { heroAttack(sel, ability); return; }
  }
  if (sel && !sel.acted && G.mode !== 'ability' && clicked && clicked.side === 'enemy' &&
      canHitFrom(G.map, sel, sel.col, sel.row, clicked)) {
    heroAttack(clicked, null);
    return;
  }
  if (clicked && clicked.side === 'player' && !clicked.acted && clicked.hp > 0) {
    if (clicked !== sel) selectUnit(clicked);
    return;
  }
  if (sel && !sel.acted && G.mode === 'idle' && G.moveTiles) {
    const node = G.moveTiles.get(key(col, row));
    if (node && node.cost > 0) { heroMove(node); return; }
  }
  if (clicked) { G.hoverUnit = clicked; sfx.cursor(); }
}

canvas.addEventListener('mousemove', (ev) => {
  const { x, y, col, row } = tileFromEvent(ev);
  const btn = buttonAt(x, y);
  G.hoverButton = btn ? btn.id : null;
  canvas.style.cursor = btn ? 'pointer' : 'default';
  if (G.screen === 'battle' && col >= 0 && row >= 0 && col < COLS && row < ROWS) {
    if (col !== G.cursor.col || row !== G.cursor.row) {
      G.cursor = { col, row };
      updateHover();
    }
  }
});

canvas.addEventListener('click', (ev) => {
  sfx.ensure();
  const { x, y, col, row } = tileFromEvent(ev);
  const btn = buttonAt(x, y);
  if (btn) { handleButton(btn.id); return; }
  clickTile(col, row);
});

addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab', ' '].includes(k)) ev.preventDefault();
  sfx.ensure();
  if (k === 'm') { G.muted = sfx.toggleMute(); return; }
  if (G.screen === 'title' && (k === 'enter' || k === ' ')) { startCampaign(); return; }
  if ((G.screen === 'victory' || G.screen === 'defeat') && k === 'enter') { startCampaign(); return; }
  if (G.screen === 'mapclear' && k === 'enter') { handleButton('next'); return; }
  if (G.screen !== 'battle') return;

  const moves = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
  };
  if (moves[k]) {
    G.cursor = {
      col: Math.max(0, Math.min(COLS - 1, G.cursor.col + moves[k][0])),
      row: Math.max(0, Math.min(ROWS - 1, G.cursor.row + moves[k][1])),
    };
    updateHover(); sfx.cursor();
  } else if (k === 'enter' || k === ' ') {
    clickTile(G.cursor.col, G.cursor.row);
  } else if (k === 'tab') {
    const ready = alive(heroes()).filter((u) => !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(G.selected);
      selectUnit(ready[(idx + 1) % ready.length]);
    }
  } else if (['1', '2', '3', '4'].includes(k)) {
    const unit = alive(heroes())[Number(k) - 1];
    if (unit && !unit.acted) selectUnit(unit);
  } else if (k === 'e') {
    endTurn();
  } else if (k === 'f') {
    toggleAbility();
  } else if (k === 'escape') {
    if (G.mode === 'ability') toggleAbility();
    else if (G.mode === 'moved') handleButton('undo');
    else if (G.selected) { G.selected = null; refreshOverlays(); updateHover(); }
  }
});

// ------------------------------------------------------------------ screenshot staging
// Deterministic scenes for the entry screenshots; also handy for playtesting.
function place(cls, col, row, hp) {
  const u = G.units.find((x) => x.cls === cls && x.hp > 0 && !x._placed) ||
    G.units.find((x) => x.cls === cls);
  u.col = col; u.row = row; u._placed = true;
  if (hp != null) u.hp = hp;
  return u;
}

function stageShot(name) {
  if (name === 'title' || name === 'start') { G.screen = 'title'; return; }
  startCampaign();
  G.banner = null;
  if (name === 'cover' || name === 'play') {
    G.turn = 3;
    place('knight', 6, 4, 24);
    const archer = place('archer', 5, 3);
    place('mage', 5, 5);
    place('cleric', 4, 6);
    place('raider', 8, 3, 15);
    place('brute', 9, 4, 31);
    place('wolf', 9, 5);
    place('crossbow', 10, 2);
    place('hexer', 9, 6);
    place('raider', 10, 5);
    G.log = [
      'Bram holds the bridge against the Brute.',
      'Wren lines up a shot from the pinewood edge.',
      'Sable: Ember Burst ready. Mira: Mend ready.',
    ];
    selectUnit(archer);
    G.cursor = { col: 8, row: 3 };   // hover the wounded raider: forecast shows
    updateHover();
  } else if (name === 'ability') {
    loadMap(1);
    G.screen = 'battle';
    G.turn = 2;
    G.stats = { turns: 5, kills: 6 };
    place('knight', 5, 4, 26);
    place('archer', 4, 3);
    const mage = place('mage', 6, 4);
    place('cleric', 4, 5);
    place('raider', 8, 3, 18);
    place('raider', 8, 5);
    place('wolf', 9, 6);
    place('crossbow', 11, 1);
    place('hexer', 9, 2);
    place('crossbow', 11, 7);
    G.log = [
      'The keep wall blocks Wren — flank through the gap!',
      'Two raiders bunch up in the gate road…',
      'Sable: Ember Burst will catch them both.',
    ];
    selectUnit(mage);
    G.mode = 'ability';
    refreshOverlays();
    G.cursor = { col: 8, row: 4 };
    updateHover();
  } else if (name === 'victory' || name === 'end') {
    loadMap(1);
    G.screen = 'battle';
    G.stats = { turns: 13, kills: 13 };
    place('knight', 8, 4, 19);
    place('archer', 7, 3, 23);
    place('mage', 7, 5, 14);
    place('cleric', 8, 6, 24);
    for (const e of enemies()) { e.hp = 0; e.deathT = 0; }
    G.rating = 'S';
    G.ratingText = 'a flawless banner!';
    G.screen = 'victory';
    G.log = ['Chief Gorvath falls. The vale is free!'];
  }
}

// ------------------------------------------------------------------ main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.time += dt;
  G.shake = Math.max(0, G.shake - dt * 26);
  for (const f of G.floaters) { f.y -= dt * 42; f.life -= dt; }
  G.floaters = G.floaters.filter((f) => f.life > 0);
  for (const p of G.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt;
  }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const u of G.units) {
    u.flash = Math.max(0, (u.flash || 0) - dt * 3.2);
    if (u.hp <= 0 && u.deathT > 0) u.deathT = Math.max(0, u.deathT - dt * 0.8);
  }
  render(ctx, G);
  requestAnimationFrame(frame);
}

// Playtest / automation hook: a plain snapshot of the live state.
window.__game = () => ({
  screen: G.screen, phase: G.phase, mode: G.mode, busy: G.busy,
  turn: G.turn, mapIndex: G.mapIndex, mapName: G.map.name,
  selected: G.selected ? G.selected.cls : null,
  heroesAlive: alive(heroes()).length, enemiesAlive: alive(enemies()).length,
  stats: { ...G.stats }, rating: G.rating, muted: G.muted,
  units: G.units.map((u) => ({
    cls: u.cls, side: u.side, name: u.name, col: u.col, row: u.row,
    hp: u.hp, maxHp: u.maxHp, acted: u.acted, cd: u.cd,
  })),
});

const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);
