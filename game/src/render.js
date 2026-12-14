// Ashen Banner — all drawing: terrain tiles, hand-drawn vector unit sprites,
// overlays (move / attack / AoE), the turn-order strip, side panel with unit
// cards and damage forecasts, and the title / victory / defeat screens.
// Pure presentation: it reads the state object main.js maintains, never mutates it.

import { COLS, ROWS, TERRAIN, CLASSES, DIFFICULTIES } from './data.js';
import { turnOrder } from './engine.js';

export const W = 1280, H = 720;
export const TILE = 64, OX = 24, OY = 104;          // board origin; board is 768x576
export const PANEL_X = 808, PANEL_W = 448;

const INK = '#f3e9d2', DIM = '#b8ab8d', GOLD = '#e0aa4e', PANEL = '#1d1a24';
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

// Deterministic per-tile hash so terrain decoration never shimmers between frames.
function hash(c, r, salt = 0) {
  let n = (c * 374761393 + r * 668265263 + salt * 974634211) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export const tileCenter = (c, r) => ({ x: OX + c * TILE + TILE / 2, y: OY + r * TILE + TILE / 2 });

function rr(ctx, x, y, w, h, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function text(ctx, str, x, y, { font = `16px ${SANS}`, color = INK, align = 'left', weight = '' } = {}) {
  ctx.font = weight ? `${weight} ${font}` : font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxW, lineH, opts = {}) {
  const words = str.split(' ');
  let line = '', yy = y;
  ctx.font = opts.font || `15px ${SANS}`;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, opts); line = word; yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, opts);
  return yy + lineH;
}

/** Buttons for the current screen; main.js hit-tests clicks against the same list. */
export function layoutButtons(G) {
  const btns = [];
  const add = (id, label, x, y, w, h, opts = {}) => btns.push({ id, label, x, y, w, h, ...opts });
  if (G.screen === 'title') {
    add('start', '⚔  BEGIN THE CAMPAIGN', 440, 556, 400, 58, { primary: true, big: true });
    DIFFICULTIES.forEach((d, i) => add('diff:' + d.id, d.name, 470 + i * 118, 500, 108, 38,
      { selected: G.difficulty.id === d.id }));
    add('mute', G.muted ? '🔇 Sound off' : '🔊 Sound on', 1116, 24, 140, 38);
  } else if (G.screen === 'battle') {
    const sel = G.selected;
    const canAct = G.phase === 'player' && sel && !sel.acted && sel.hp > 0;
    const ability = sel ? CLASSES[sel.cls].ability : null;
    add('ability', ability ? `✦ ${ability.name}${sel.cd > 0 ? ` (${sel.cd})` : ''}` : '✦ Ability',
      PANEL_X + 16, 556, 200, 46, { enabled: !!(canAct && ability && sel.cd <= 0), primary: G.mode === 'ability' });
    add('wait', '⏳ Wait', PANEL_X + 228, 556, 96, 46, { enabled: !!canAct });
    add('undo', '↩ Undo', PANEL_X + 336, 556, 96, 46, { enabled: !!(canAct && G.mode === 'moved') });
    add('endturn', G.phase === 'player' ? '▶  END TURN  (E)' : '… Enemy turn …',
      PANEL_X + 16, 612, 308, 52, { enabled: G.phase === 'player', primary: true, big: true });
    add('mute', G.muted ? '🔇' : '🔊', PANEL_X + 336, 612, 44, 52);
    add('restart', '⟲', PANEL_X + 388, 612, 44, 52);
  } else if (G.screen === 'mapclear') {
    add('next', '⚔  MARCH TO THE HOLLOW KEEP', 415, 470, 450, 58, { primary: true, big: true });
  } else if (G.screen === 'victory' || G.screen === 'defeat') {
    add('again', '⟲  PLAY AGAIN', 440, 540, 190, 54, { primary: true, big: true });
    add('title', 'Title screen', 650, 540, 190, 54, { big: true });
  }
  return btns;
}

function drawButtons(ctx, G) {
  for (const b of layoutButtons(G)) {
    const enabled = b.enabled !== false;
    const hover = G.hoverButton === b.id && enabled;
    ctx.save();
    if (!enabled) ctx.globalAlpha = 0.42;
    const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (b.primary) { grad.addColorStop(0, hover ? '#c0392b' : '#a93226'); grad.addColorStop(1, '#7b241c'); }
    else if (b.selected) { grad.addColorStop(0, '#8a6a2f'); grad.addColorStop(1, '#6b5223'); }
    else { grad.addColorStop(0, hover ? '#3a3548' : '#2c2838'); grad.addColorStop(1, '#211e2c'); }
    rr(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = b.primary || b.selected ? GOLD : '#574f6e';
    ctx.lineWidth = b.primary ? 2 : 1.4; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + (b.big ? 8 : 6),
      { font: `${b.big ? 21 : 17}px ${SANS}`, weight: '700', align: 'center', color: '#fff6e0' });
    ctx.restore();
  }
}

// ---------------------------------------------------------------- terrain
function drawTile(ctx, G, c, r) {
  const ch = G.map.rows[r][c];
  const x = OX + c * TILE, y = OY + r * TILE;
  const v = hash(c, r);
  const base = {
    '.': ['#7fae56', '#74a24e'], '=': ['#c2a878', '#b89d6c'], 'F': ['#5d8f4c', '#548544'],
    'H': ['#a8a06b', '#9c945f'], 'V': ['#b5a06e', '#aa9663'], '~': ['#3d7ea6', '#357293'],
    '#': ['#6e6a78', '#625e6e'],
  }[ch];
  ctx.fillStyle = (c + r) % 2 ? base[0] : base[1];
  ctx.fillRect(x, y, TILE, TILE);
  for (let i = 0; i < 7; i++) {
    const sx = x + 6 + hash(c, r, i + 1) * (TILE - 12);
    const sy = y + 6 + hash(c, r, i + 11) * (TILE - 12);
    ctx.fillStyle = ch === '~' ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(sx, sy, 3, 2);
  }
  if (ch === '.') {
    ctx.strokeStyle = 'rgba(46,94,42,0.55)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const gx = x + 10 + hash(c, r, i + 21) * 44, gy = y + 16 + hash(c, r, i + 31) * 40;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 7);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 8); ctx.stroke();
    }
  } else if (ch === '=') {
    ctx.fillStyle = 'rgba(120,98,64,0.5)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(x + 10 + hash(c, r, i + 41) * 44, y + 10 + hash(c, r, i + 51) * 44, 6, 4, v, 0, 7);
      ctx.fill();
    }
  } else if (ch === 'F') {
    const trees = [[18, 40, 1], [44, 34, 0.85], [31, 52, 1.1]];
    for (const [tx, ty, s] of trees) {
      ctx.fillStyle = '#5a4028'; ctx.fillRect(x + tx - 2, y + ty - 4, 4, 8);
      for (let tier = 0; tier < 3; tier++) {
        const wdt = (22 - tier * 5) * s, top = y + ty - 8 - tier * 11 * s;
        ctx.fillStyle = ['#2e5d3a', '#356b42', '#3e7a4b'][tier];
        ctx.beginPath();
        ctx.moveTo(x + tx - wdt / 2, top + 14 * s);
        ctx.lineTo(x + tx, top);
        ctx.lineTo(x + tx + wdt / 2, top + 14 * s);
        ctx.closePath(); ctx.fill();
      }
    }
  } else if (ch === 'H') {
    ctx.strokeStyle = 'rgba(110,100,58,0.8)'; ctx.lineWidth = 2;
    for (const rad of [26, 18, 10]) {
      ctx.beginPath(); ctx.arc(x + 32, y + 44, rad, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    }
    ctx.fillStyle = '#8d8557';
    ctx.beginPath(); ctx.moveTo(x + 18, y + 46); ctx.lineTo(x + 32, y + 18); ctx.lineTo(x + 46, y + 46);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e2cc';
    ctx.beginPath(); ctx.moveTo(x + 27, y + 28); ctx.lineTo(x + 32, y + 18); ctx.lineTo(x + 37, y + 28);
    ctx.lineTo(x + 32, y + 24); ctx.closePath(); ctx.fill();
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(210,240,255,0.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = y + 16 + i * 16 + Math.sin(G.time * 2 + c + i * 2) * 2;
      ctx.beginPath();
      for (let px = 0; px <= TILE; px += 8) {
        const py = wy + Math.sin(px / 9 + G.time * 3 + r) * 2.2;
        if (px === 0) ctx.moveTo(x + px, py); else ctx.lineTo(x + px, py);
      }
      ctx.stroke();
    }
  } else if (ch === '#') {
    ctx.fillStyle = '#7c7789'; ctx.fillRect(x + 3, y + 14, TILE - 6, TILE - 17);
    ctx.fillStyle = '#8d889c';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 5 + i * 15, y + 5, 10, 12);
    ctx.strokeStyle = 'rgba(40,38,52,0.55)'; ctx.lineWidth = 1.4;
    for (const ly of [30, 44]) { ctx.beginPath(); ctx.moveTo(x + 3, y + ly); ctx.lineTo(x + TILE - 3, y + ly); ctx.stroke(); }
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(x + 12 + i * 14, y + 16); ctx.lineTo(x + 12 + i * 14, y + 30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 19 + i * 14, y + 30); ctx.lineTo(x + 19 + i * 14, y + 44); ctx.stroke();
    }
    ctx.fillStyle = '#a93226';
    ctx.beginPath(); ctx.moveTo(x + 27, y + 17); ctx.lineTo(x + 37, y + 17); ctx.lineTo(x + 37, y + 34);
    ctx.lineTo(x + 32, y + 29); ctx.lineTo(x + 27, y + 34); ctx.closePath(); ctx.fill();
  } else if (ch === 'V') {
    ctx.fillStyle = '#e6d7b8'; ctx.fillRect(x + 16, y + 30, 32, 24);
    ctx.fillStyle = '#9c4a2f';
    ctx.beginPath(); ctx.moveTo(x + 12, y + 32); ctx.lineTo(x + 32, y + 15); ctx.lineTo(x + 52, y + 32);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5a4028'; ctx.fillRect(x + 28, y + 40, 9, 14);
    ctx.fillStyle = '#ffd977'; ctx.fillRect(x + 19, y + 37, 6, 6); ctx.fillRect(x + 40, y + 37, 6, 6);
  }
  ctx.strokeStyle = 'rgba(30,40,25,0.28)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
}

// ---------------------------------------------------------------- unit sprites
// Each class is drawn from primitives with a distinct silhouette: tower shield,
// longbow, pointed hat + staff, lantern robe, axe, crossbow, hulking brute,
// masked hexer, quadruped wolf. `flip` mirrors enemies to face the heroes.
export function drawUnitSprite(ctx, cls, x, y, s, { flip = false, acted = false, flash = 0, bob = 0 } = {}) {
  const C = CLASSES[cls];
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale((flip ? -1 : 1) * s, s);
  if (acted) ctx.globalAlpha = 0.55;
  const skin = '#e8b98d';
  const body = (w, h, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0); ctx.lineTo(-w / 2 + 3, -h); ctx.quadraticCurveTo(0, -h - 6, w / 2 - 3, -h);
    ctx.lineTo(w / 2, 0); ctx.closePath(); ctx.fill();
  };
  const head = (hy, r = 8) => {
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, hy, r, 0, 7); ctx.fill();
  };
  if (cls === 'wolf') {
    ctx.fillStyle = '#6b7280';
    ctx.beginPath(); ctx.ellipse(0, -18, 22, 11, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7d8590';
    ctx.beginPath(); ctx.ellipse(4, -22, 16, 9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5b626c';
    for (const lx of [-14, -6, 10, 17]) ctx.fillRect(lx, -14, 5, 14);
    ctx.strokeStyle = '#5b626c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, -24); ctx.quadraticCurveTo(-30, -18, -28, -6); ctx.stroke();
    ctx.fillStyle = '#8a929d';
    ctx.beginPath(); ctx.arc(20, -27, 9, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(24, -30); ctx.lineTo(36, -24); ctx.lineTo(24, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3d434c';
    ctx.beginPath(); ctx.moveTo(14, -34); ctx.lineTo(17, -43); ctx.lineTo(21, -34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(23, -29, 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(30, -22); ctx.lineTo(32, -17); ctx.lineTo(34, -22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a93226'; ctx.fillRect(11, -30, 7, 5);
  } else if (cls === 'knight') {
    body(30, 34, C.cloak);
    ctx.fillStyle = '#c8ccd4'; ctx.fillRect(-11, -40, 22, 26);
    ctx.fillStyle = '#a9aeb9'; ctx.fillRect(-11, -40, 22, 5);
    head(-47);
    ctx.fillStyle = '#d5d9e0';
    ctx.beginPath(); ctx.arc(0, -49, 9.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-9.5, -50, 19, 4);
    ctx.fillStyle = '#a93226';
    ctx.beginPath(); ctx.moveTo(-3, -58); ctx.quadraticCurveTo(8, -66, 14, -56);
    ctx.quadraticCurveTo(6, -55, -1, -52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a6a2f';
    rr(ctx, 8, -42, 17, 34, 4); ctx.fill();
    ctx.fillStyle = '#a93226'; rr(ctx, 11, -39, 11, 28, 3); ctx.fill();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(16.5, -25, 4.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-13, -30); ctx.lineTo(-24, -52); ctx.stroke();
    ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-17, -36); ctx.lineTo(-10, -31); ctx.stroke();
  } else if (cls === 'archer') {
    body(26, 34, C.cloak);
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(-9, -38, 18, 5);
    head(-46);
    ctx.fillStyle = C.cloak;
    ctx.beginPath(); ctx.arc(0, -47, 10.5, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(9, -38); ctx.lineTo(-9, -38); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d3a1e';
    ctx.beginPath(); ctx.arc(1, -49, 7.5, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(14, -32, 24, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(14 + Math.cos(-1.25) * 24, -32 + Math.sin(-1.25) * 24);
    ctx.lineTo(14 + Math.cos(1.25) * 24, -32 + Math.sin(1.25) * 24); ctx.stroke();
    ctx.strokeStyle = '#d8c9a3'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(6, -32); ctx.lineTo(34, -32); ctx.stroke();
    ctx.fillStyle = '#e8ecf2';
    ctx.beginPath(); ctx.moveTo(34, -35); ctx.lineTo(40, -32); ctx.lineTo(34, -29); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6b4a26'; ctx.fillRect(-16, -44, 6, 16);
    ctx.strokeStyle = '#d8c9a3'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-14, -44); ctx.lineTo(-16, -52); ctx.moveTo(-11, -44); ctx.lineTo(-11, -53); ctx.stroke();
  } else if (cls === 'mage') {
    body(30, 36, C.cloak);
    ctx.fillStyle = '#e06a3b'; ctx.fillRect(-12, -16, 24, 4);
    head(-46);
    ctx.fillStyle = '#3a2450';
    ctx.beginPath(); ctx.moveTo(-13, -50); ctx.quadraticCurveTo(0, -86, 13, -50);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -50, 15, 4.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = GOLD; ctx.fillRect(-8, -55, 16, 4);
    ctx.strokeStyle = '#6b4a26'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(19, -58); ctx.stroke();
    const glow = ctx.createRadialGradient(20, -63, 1, 20, -63, 15);
    glow.addColorStop(0, 'rgba(255,220,150,0.95)');
    glow.addColorStop(0.4, 'rgba(240,120,50,0.75)');
    glow.addColorStop(1, 'rgba(240,120,50,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(20, -63, 15, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(20, -63, 5.5, 0, 7); ctx.fill();
  } else if (cls === 'cleric') {
    body(28, 36, '#e8e0c8');
    ctx.fillStyle = C.cloak;
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-8, -38); ctx.lineTo(0, -30);
    ctx.lineTo(8, -38); ctx.lineTo(14, 0); ctx.lineTo(6, 0); ctx.lineTo(0, -24);
    ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
    head(-46);
    ctx.fillStyle = '#c9a24b';
    ctx.beginPath(); ctx.arc(0, -48, 9, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
    ctx.fillRect(-9, -48, 4, 14); ctx.fillRect(5, -48, 4, 14);
    ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(13, -34); ctx.lineTo(19, -44); ctx.stroke();
    const glow = ctx.createRadialGradient(20, -36, 1, 20, -36, 17);
    glow.addColorStop(0, 'rgba(255,240,180,0.9)');
    glow.addColorStop(1, 'rgba(255,210,90,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(20, -36, 17, 0, 7); ctx.fill();
    ctx.fillStyle = '#5a4a26'; rr(ctx, 15, -44, 10, 15, 2); ctx.fill();
    ctx.fillStyle = '#ffe9a3'; ctx.fillRect(17.5, -41, 5, 9);
  } else if (cls === 'raider') {
    body(28, 34, C.cloak);
    ctx.fillStyle = '#6e5540'; ctx.fillRect(-10, -38, 20, 18);
    ctx.strokeStyle = '#4a3826'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-10, -30); ctx.lineTo(10, -30); ctx.stroke();
    head(-46);
    ctx.fillStyle = '#3a2e28';
    ctx.beginPath(); ctx.arc(0, -48, 9.5, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#c8ccd4';
    for (const sx of [-6, 0, 6]) {
      ctx.beginPath(); ctx.moveTo(sx - 2.4, -55); ctx.lineTo(sx, -63); ctx.lineTo(sx + 2.4, -55);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#7a5a36'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, -14); ctx.lineTo(20, -44); ctx.stroke();
    ctx.fillStyle = '#b9bec9';
    ctx.beginPath(); ctx.moveTo(18, -46); ctx.quadraticCurveTo(32, -44, 31, -32);
    ctx.quadraticCurveTo(24, -36, 19, -34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a4a3a'; ctx.beginPath(); ctx.arc(-13, -26, 8, 0, 7); ctx.fill();
    ctx.fillStyle = '#5d382a'; ctx.beginPath(); ctx.arc(-13, -26, 3.4, 0, 7); ctx.fill();
  } else if (cls === 'crossbow') {
    body(26, 33, C.cloak);
    ctx.fillStyle = '#5d5040'; ctx.fillRect(-9, -37, 18, 16);
    head(-45);
    ctx.fillStyle = '#4a4238';
    ctx.beginPath(); ctx.arc(0, -47, 9, Math.PI, 0); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -47, 13, 3.6, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7a5a36'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, -32); ctx.lineTo(24, -34); ctx.stroke();
    ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(20, -46); ctx.quadraticCurveTo(27, -34, 20, -22); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.8)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(20, -46); ctx.lineTo(12, -33); ctx.lineTo(20, -22); ctx.stroke();
    ctx.strokeStyle = '#d8c9a3'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, -33.4); ctx.lineTo(28, -34.4); ctx.stroke();
  } else if (cls === 'brute') {
    body(40, 40, C.cloak);
    ctx.fillStyle = '#5d4a6e'; ctx.fillRect(-16, -44, 32, 26);
    ctx.fillStyle = '#4a3a58'; ctx.fillRect(-16, -44, 32, 7);
    ctx.fillStyle = '#c8ccd4';
    for (const sx of [-12, -4, 4, 12]) { ctx.beginPath(); ctx.arc(sx, -30, 2.2, 0, 7); ctx.fill(); }
    head(-52, 9.5);
    ctx.fillStyle = '#2c2433';
    ctx.beginPath(); ctx.arc(0, -54, 10.5, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#d8d2c2'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-9, -58); ctx.quadraticCurveTo(-20, -62, -21, -50); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9, -58); ctx.quadraticCurveTo(20, -62, 21, -50); ctx.stroke();
    ctx.strokeStyle = '#6b4a26'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(16, -8); ctx.lineTo(26, -44); ctx.stroke();
    ctx.fillStyle = '#8d889c'; rr(ctx, 17, -58, 19, 17, 3); ctx.fill();
    ctx.fillStyle = '#6e6a7c'; ctx.fillRect(17, -52, 19, 4);
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(-19, -24, 6.5, 0, 7); ctx.fill();
  } else if (cls === 'hexer') {
    body(27, 36, C.cloak);
    ctx.fillStyle = '#2a4a4e'; ctx.fillRect(-10, -20, 20, 4);
    head(-46);
    ctx.fillStyle = '#e8e2d2';
    ctx.beginPath(); ctx.ellipse(0, -46, 7.5, 9.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#1c2226';
    ctx.beginPath(); ctx.arc(-3, -48, 1.9, 0, 7); ctx.arc(3, -48, 1.9, 0, 7); ctx.fill();
    ctx.fillRect(-3.4, -40, 6.8, 1.8);
    ctx.strokeStyle = '#d8d2c2'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6, -54); ctx.quadraticCurveTo(-13, -66, -9, -74); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -54); ctx.quadraticCurveTo(13, -66, 9, -74); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, -64); ctx.lineTo(-16, -68); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(10, -64); ctx.lineTo(16, -68); ctx.stroke();
    ctx.strokeStyle = '#3d3230'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(18, -52); ctx.stroke();
    const glow = ctx.createRadialGradient(19, -57, 1, 19, -57, 14);
    glow.addColorStop(0, 'rgba(180,255,240,0.95)');
    glow.addColorStop(0.45, 'rgba(60,200,180,0.7)');
    glow.addColorStop(1, 'rgba(60,200,180,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(19, -57, 14, 0, 7); ctx.fill();
    ctx.fillStyle = '#a7f3e8'; ctx.beginPath(); ctx.arc(19, -57, 4.6, 0, 7); ctx.fill();
  }
  if (flash > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, flash)})`;
    ctx.fillRect(-42, -92, 84, 92);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

function drawUnitOnBoard(ctx, G, u) {
  const { x, y } = tileCenter(u.col, u.row);
  const px = x + (u.px || 0), py = y + 24 + (u.py || 0);
  ctx.save();
  if (u.hp <= 0) ctx.globalAlpha = Math.max(0, u.deathT ?? 0);
  ctx.beginPath(); ctx.ellipse(px, py + 2, 24, 8, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = u.side === 'player' ? '#ffd977' : '#ff7a66';
  ctx.beginPath(); ctx.ellipse(px, py + 2, 23, 7.6, 0, 0, 7); ctx.stroke();
  const bob = u.hp > 0 && !u.acted ? Math.sin(G.time * 2.4 + u.id * 1.7) * 1.6 : 0;
  drawUnitSprite(ctx, u.cls, px, py, u.cls === 'brute' ? 0.98 : 0.86,
    { flip: u.side === 'enemy', acted: u.acted && u.side === 'player', flash: u.flash || 0, bob });
  if (u.hp > 0) {
    const w = 46, frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(10,10,14,0.72)'; rr(ctx, px - w / 2 - 1, py - 66, w + 2, 8, 3); ctx.fill();
    ctx.fillStyle = frac > 0.5 ? '#6fce62' : frac > 0.25 ? '#e8b84b' : '#e05252';
    if (frac > 0) { rr(ctx, px - w / 2, py - 65, w * frac, 6, 3); ctx.fill(); }
    text(ctx, `${u.hp}`, px + w / 2 + 4, py - 58, { font: `bold 12px ${SANS}`, color: '#fff' });
    if (u.stunned) text(ctx, '💫', px - 8, py - 72, { font: '15px sans-serif' });
    if (u.pinned) text(ctx, '📌', px + 2, py - 72, { font: '13px sans-serif' });
    if (u.isChief) text(ctx, '👑', px - 9, py - 76, { font: '16px sans-serif' });
    if (u.side === 'player' && !u.acted && G.phase === 'player') {
      const pulse = 3 + Math.sin(G.time * 5) * 1.4;
      ctx.fillStyle = '#ffd977';
      ctx.beginPath(); ctx.arc(px + 20, py - 62, pulse, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- board scene
function drawBoard(ctx, G) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#241f31'); bg.addColorStop(1, '#17141f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#3a2c1e';
  rr(ctx, OX - 10, OY - 10, COLS * TILE + 20, ROWS * TILE + 20, 12); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
  rr(ctx, OX - 10, OY - 10, COLS * TILE + 20, ROWS * TILE + 20, 12); ctx.stroke();

  ctx.save();
  if (G.shake > 0) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) drawTile(ctx, G, c, r);

  if (G.atkTiles && G.phase === 'player') {
    for (const t of G.atkTiles) {
      ctx.fillStyle = 'rgba(224,60,50,0.30)';
      ctx.fillRect(OX + t.col * TILE + 2, OY + t.row * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,120,100,0.75)'; ctx.lineWidth = 1.6;
      ctx.strokeRect(OX + t.col * TILE + 3, OY + t.row * TILE + 3, TILE - 6, TILE - 6);
    }
  }
  if (G.moveTiles && G.phase === 'player' && G.mode !== 'ability') {
    for (const node of G.moveTiles.values()) {
      if (node.cost === 0) continue;
      ctx.fillStyle = 'rgba(70,150,255,0.34)';
      ctx.fillRect(OX + node.col * TILE + 2, OY + node.row * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(160,205,255,0.8)'; ctx.lineWidth = 1.4;
      ctx.strokeRect(OX + node.col * TILE + 3, OY + node.row * TILE + 3, TILE - 6, TILE - 6);
    }
  }
  if (G.abilityAim) {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const c = G.abilityAim.col + dc, r = G.abilityAim.row + dr;
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
      ctx.fillStyle = 'rgba(255,130,30,0.42)';
      ctx.fillRect(OX + c * TILE + 1, OY + r * TILE + 1, TILE - 2, TILE - 2);
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
      ctx.strokeRect(OX + c * TILE + 2, OY + r * TILE + 2, TILE - 4, TILE - 4);
    }
    const { x, y } = tileCenter(G.abilityAim.col, G.abilityAim.row);
    text(ctx, '✦', x, y + 10, { font: '30px sans-serif', align: 'center', color: '#fff2cf' });
  }
  if (G.pathPreview && G.pathPreview.length && G.selected) {
    ctx.strokeStyle = 'rgba(255,240,190,0.95)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.setLineDash([1, 9]);
    ctx.beginPath();
    const s = tileCenter(G.selected.col, G.selected.row);
    ctx.moveTo(s.x, s.y);
    for (const p of G.pathPreview) { const q = tileCenter(p.col, p.row); ctx.lineTo(q.x, q.y); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (G.selected && G.selected.hp > 0) {
    const { x, y } = tileCenter(G.selected.col, G.selected.row);
    ctx.strokeStyle = '#ffd977'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y + 26, 27 + Math.sin(G.time * 5) * 2, 9.5, 0, 0, 7); ctx.stroke();
  }
  if (G.cursor && G.screen === 'battle') {
    const x = OX + G.cursor.col * TILE, y = OY + G.cursor.row * TILE;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    const L = 15;
    for (const [cx, cy, dx, dy] of [[x + 3, y + 3, 1, 1], [x + TILE - 3, y + 3, -1, 1],
      [x + 3, y + TILE - 3, 1, -1], [x + TILE - 3, y + TILE - 3, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L); ctx.stroke();
    }
  }
  const sorted = G.units.slice().sort((a, b) => a.row - b.row || a.col - b.col);
  for (const u of sorted) if (u.hp > 0 || (u.deathT ?? 0) > 0) drawUnitOnBoard(ctx, G, u);

  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.min(1, f.life / 0.35);
    ctx.font = `900 ${f.size || 26}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,12,8,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  const vg = ctx.createRadialGradient(408, 392, 260, 408, 392, 620);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,6,16,0.35)');
  ctx.fillStyle = vg; ctx.fillRect(OX - 10, OY - 10, COLS * TILE + 20, ROWS * TILE + 20);
}

// ---------------------------------------------------------------- top bar
function drawTopBar(ctx, G) {
  ctx.fillStyle = 'rgba(20,17,28,0.92)'; ctx.fillRect(0, 0, W, 92);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 92, W, 2);
  text(ctx, 'ASHEN BANNER', 24, 38, { font: `700 27px ${SERIF}`, color: '#ffd977' });
  text(ctx, G.map.name, 24, 64, { font: `16px ${SANS}`, color: DIM });
  text(ctx, `TURN ${G.turn}`, 24, 86, { font: `700 15px ${SANS}`, color: INK });
  const heroes = G.units.filter((u) => u.side === 'player' && u.hp > 0).length;
  const foes = G.units.filter((u) => u.side === 'enemy' && u.hp > 0).length;
  text(ctx, `⚔ ${heroes} heroes · ${foes} foes left`, 128, 86, { font: `15px ${SANS}`, color: DIM });

  text(ctx, 'TURN ORDER — fastest first', 330, 24, { font: `700 12px ${SANS}`, color: DIM });
  const order = turnOrder(G.units);
  const chipW = Math.min(56, 560 / Math.max(1, order.length));
  order.forEach((u, i) => {
    const x = 330 + i * chipW;
    ctx.save();
    if (u.acted) ctx.globalAlpha = 0.38;
    rr(ctx, x + 2, 30, chipW - 5, 54, 8);
    ctx.fillStyle = u.side === 'player' ? '#2c3550' : '#4a2c30'; ctx.fill();
    ctx.strokeStyle = (G.phase === u.side && !u.acted) ? GOLD : '#574f6e';
    ctx.lineWidth = (G.phase === u.side && !u.acted) ? 2.4 : 1.2; ctx.stroke();
    drawUnitSprite(ctx, u.cls, x + chipW / 2 - 1, 76, 0.52, { flip: u.side === 'enemy' });
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x + 6, 78, chipW - 13, 4);
    ctx.fillStyle = frac > 0.5 ? '#6fce62' : frac > 0.25 ? '#e8b84b' : '#e05252';
    ctx.fillRect(x + 6, 78, (chipW - 13) * frac, 4);
    ctx.restore();
  });

  const label = G.screen !== 'battle' ? '' :
    G.phase === 'player' ? '● YOUR TURN' : G.phase === 'enemy' ? '● ENEMY TURN' : '● …';
  if (label) {
    rr(ctx, 1052, 22, 204, 44, 22);
    ctx.fillStyle = G.phase === 'player' ? '#2e6b3a' : '#8c2f28'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, label, 1154, 51, { font: `800 19px ${SANS}`, align: 'center', color: '#fff6e0' });
  }
  text(ctx, G.difficulty.name + ' difficulty', 1256, 86,
    { font: `13px ${SANS}`, color: DIM, align: 'right' });
}

// ---------------------------------------------------------------- side panel
function statBox(ctx, x, y, label, value) {
  rr(ctx, x, y, 98, 44, 8);
  ctx.fillStyle = '#292440'; ctx.fill();
  ctx.strokeStyle = '#453d63'; ctx.lineWidth = 1; ctx.stroke();
  text(ctx, label, x + 49, y + 17, { font: `700 11px ${SANS}`, color: DIM, align: 'center' });
  text(ctx, value, x + 49, y + 37, { font: `800 18px ${SANS}`, color: INK, align: 'center' });
}

function drawPanel(ctx, G) {
  const x = PANEL_X;
  rr(ctx, x, OY - 10, PANEL_W, ROWS * TILE + 20, 12);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = '#574f6e'; ctx.lineWidth = 1.6; ctx.stroke();

  text(ctx, '🎯 ' + G.map.objective, x + 16, OY + 22, { font: `700 17px ${SANS}`, color: '#ffd977' });

  const focus = G.hoverUnit || G.selected;
  let y = OY + 38;
  if (focus) {
    const C = CLASSES[focus.cls];
    rr(ctx, x + 14, y, PANEL_W - 28, 196, 10);
    ctx.fillStyle = focus.side === 'player' ? '#232c47' : '#3d2429'; ctx.fill();
    ctx.strokeStyle = focus.side === 'player' ? '#4a6db3' : '#b35a4a'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.save();
    rr(ctx, x + 26, y + 14, 86, 104, 8); ctx.clip();
    const pg = ctx.createLinearGradient(0, y, 0, y + 118);
    pg.addColorStop(0, '#4a5878'); pg.addColorStop(1, '#2c3550');
    ctx.fillStyle = pg; ctx.fillRect(x + 26, y + 14, 86, 104);
    drawUnitSprite(ctx, focus.cls, x + 69, y + 112, 1.25, { flip: focus.side === 'enemy' });
    ctx.restore();
    text(ctx, focus.name, x + 126, y + 40, { font: `700 23px ${SERIF}`, color: INK });
    text(ctx, `${C.name} · ${focus.side === 'player' ? 'Hero' : 'Enemy'}${focus.acted ? ' · acted ✓' : ''}`,
      x + 126, y + 64, { font: `15px ${SANS}`, color: DIM });
    const bw = 272, frac = Math.max(0, focus.hp / focus.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(ctx, x + 126, y + 76, bw, 20, 6); ctx.fill();
    ctx.fillStyle = frac > 0.5 ? '#6fce62' : frac > 0.25 ? '#e8b84b' : '#e05252';
    if (frac > 0) { rr(ctx, x + 126, y + 76, bw * frac, 20, 6); ctx.fill(); }
    text(ctx, `HP ${focus.hp} / ${focus.maxHp}`, x + 126 + bw / 2, y + 91,
      { font: `800 14px ${SANS}`, align: 'center', color: '#14101c' });
    text(ctx, '🗡 ' + C.weapon, x + 126, y + 118, { font: `14px ${SANS}`, color: DIM });
    const statuses = [focus.stunned && '💫 stunned', focus.pinned && '📌 pinned (−2 move)'].filter(Boolean);
    if (statuses.length) text(ctx, statuses.join('  '), x + 126, y + 140,
      { font: `700 14px ${SANS}`, color: '#ffb347' });
    const sy = y + 128;
    statBox(ctx, x + 26, sy, 'MOVE', String(C.move - (focus.pinned ? 2 : 0)));
    statBox(ctx, x + 132, sy, 'RANGE', C.range[0] === C.range[1] ? String(C.range[0]) : `${C.range[0]}–${C.range[1]}`);
    statBox(ctx, x + 238, sy, 'DAMAGE', String(C.dmg + (focus.dmgBonus || 0)));
    statBox(ctx, x + 344, sy, 'DEFENCE', String(C.def));
    y += 208;
    if (C.ability) {
      const ready = focus.cd <= 0;
      text(ctx, `✦ ${C.ability.name}${ready ? ' — READY (F)' : ` — cooldown ${focus.cd}`}`,
        x + 16, y + 6, { font: `700 16px ${SANS}`, color: ready ? '#ffd977' : DIM });
      y = wrap(ctx, C.ability.text, x + 16, y + 28, PANEL_W - 32, 19,
        { font: `14.5px ${SANS}`, color: DIM }) + 2;
    } else {
      y = wrap(ctx, C.blurb, x + 16, y + 8, PANEL_W - 32, 19, { font: `14.5px ${SANS}`, color: DIM }) + 4;
    }
  } else {
    y = wrap(ctx, 'Select a hero (click, Tab, or 1–4). Blue tiles are movement, ' +
      'red tiles are weapon range. Move, then attack, use an ability, or Wait.',
      x + 16, y + 24, PANEL_W - 32, 21, { font: `16px ${SANS}`, color: INK }) + 8;
  }

  if (G.forecast) {
    const f = G.forecast;
    rr(ctx, x + 14, y, PANEL_W - 28, 96, 10);
    ctx.fillStyle = '#3a1f22'; ctx.fill();
    ctx.strokeStyle = '#e05252'; ctx.lineWidth = 1.8; ctx.stroke();
    text(ctx, `⚔ FORECAST — ${f.attacker.name} → ${f.defender.name}`,
      x + 28, y + 28, { font: `800 16.5px ${SANS}`, color: '#ffb3a3' });
    text(ctx, `${f.fc.dmg} damage · ${f.fc.hit}% hit · ${f.fc.crit}% crit${f.fc.kills ? ' · 💀 LETHAL' : ''}`,
      x + 28, y + 56, { font: `700 19px ${SANS}`, color: INK });
    text(ctx, f.fc.counter
      ? `Counter: ${f.fc.counter.dmg} dmg · ${f.fc.counter.hit}% hit`
      : 'No counterattack', x + 28, y + 82, { font: `15px ${SANS}`, color: DIM });
    y += 106;
  } else if (G.healPreview) {
    rr(ctx, x + 14, y, PANEL_W - 28, 64, 10);
    ctx.fillStyle = '#1f3527'; ctx.fill();
    ctx.strokeStyle = '#6fce62'; ctx.lineWidth = 1.8; ctx.stroke();
    text(ctx, `✚ Mend ${G.healPreview.target.name}: +${G.healPreview.amount} HP`,
      x + 28, y + 40, { font: `700 18px ${SANS}`, color: '#b8f0ae' });
    y += 74;
  } else if (G.cursor) {
    const t = TERRAIN[G.map.rows[G.cursor.row][G.cursor.col]];
    text(ctx, `▦ ${t.name} — ${t.blurb}`, x + 16, y + 18, { font: `14.5px ${SANS}`, color: DIM });
    y += 30;
  }

  const logY = Math.max(462, y + 8);
  const logLines = Math.max(0, Math.min(4, Math.floor((536 - logY - 22) / 19) + 1));
  if (logLines > 0) {
    text(ctx, 'BATTLE LOG', x + 16, logY, { font: `700 12px ${SANS}`, color: DIM });
    G.log.slice(-logLines).forEach((line, i, arr) => {
      text(ctx, '• ' + line, x + 16, logY + 22 + i * 19,
        { font: `14px ${SANS}`, color: i === arr.length - 1 ? INK : DIM });
    });
  }
  text(ctx, 'Click select/move/attack · Tab cycle · E end turn · F ability · Esc · M mute',
    x + 16, 548, { font: `12px ${SANS}`, color: '#7d7396' });

  drawButtons(ctx, G);
}

// ---------------------------------------------------------------- banners & overlays
function drawBanner(ctx, G) {
  if (!G.banner || G.time > G.banner.until) return;
  const t = G.banner.until - G.time;
  ctx.save();
  ctx.globalAlpha = Math.min(1, t / 0.4);
  ctx.fillStyle = 'rgba(16,12,22,0.78)';
  ctx.fillRect(0, 300, 800, 96);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 300, 800, 2); ctx.fillRect(0, 394, 800, 2);
  text(ctx, G.banner.text, 400, 352, { font: `700 44px ${SERIF}`, align: 'center', color: '#ffd977' });
  if (G.banner.sub) text(ctx, G.banner.sub, 400, 382, { font: `17px ${SANS}`, align: 'center', color: INK });
  ctx.restore();
}

function overlayCard(ctx, title, titleColor, lines, G) {
  ctx.fillStyle = 'rgba(10,8,16,0.66)'; ctx.fillRect(0, 0, W, H);
  rr(ctx, 340, 150, 600, 470, 18);
  const grad = ctx.createLinearGradient(0, 150, 0, 620);
  grad.addColorStop(0, '#2c263e'); grad.addColorStop(1, '#1d1a2a');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, title, 640, 238, { font: `700 58px ${SERIF}`, align: 'center', color: titleColor });
  let y = 292;
  for (const line of lines) {
    if (typeof line === 'object' && line.rank) {
      text(ctx, 'RANK', 640, y + 6, { font: `700 15px ${SANS}`, align: 'center', color: DIM });
      text(ctx, line.rank, 640, y + 82, { font: `900 92px ${SERIF}`, align: 'center', color: GOLD });
      y += 104;
    } else {
      text(ctx, line, 640, y, { font: `19px ${SANS}`, align: 'center', color: INK });
      y += 34;
    }
  }
  drawButtons(ctx, G);
}

// ---------------------------------------------------------------- title screen
function drawTitle(ctx, G) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1c1830'); sky.addColorStop(0.45, '#4a2c44');
  sky.addColorStop(0.72, '#b45a3c'); sky.addColorStop(1, '#2c1f26');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const sun = ctx.createRadialGradient(640, 430, 10, 640, 430, 240);
  sun.addColorStop(0, 'rgba(255,214,140,0.95)'); sun.addColorStop(0.25, 'rgba(240,150,80,0.55)');
  sun.addColorStop(1, 'rgba(240,150,80,0)');
  ctx.fillStyle = sun; ctx.fillRect(340, 130, 600, 560);
  ctx.fillStyle = '#ffd98c'; ctx.beginPath(); ctx.arc(640, 430, 52, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 90; i++) {
    const sx = hash(i, 7) * W, sy = hash(i, 13) * 300;
    ctx.globalAlpha = 0.25 + hash(i, 19) * 0.7;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  const ridge = (baseY, amp, color, seed) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let px = 0; px <= W; px += 32) {
      ctx.lineTo(px, baseY - Math.abs(Math.sin(px / 170 + seed)) * amp - hash(px, seed) * 18);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  };
  ridge(470, 90, '#3a2a44', 2);
  ridge(540, 70, '#2a2036', 5);
  ctx.fillStyle = '#1c1626';
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, 620);
  for (let px = 0; px <= W; px += 64) ctx.lineTo(px, 612 - hash(px, 3) * 26);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 26; i++) {
    const px = hash(i, 29) * W, ph = 46 + hash(i, 31) * 60, py = 668;
    ctx.fillStyle = '#14101e';
    for (let tier = 0; tier < 3; tier++) {
      const wdt = ph * (0.62 - tier * 0.15), top = py - ph + tier * ph * 0.3;
      ctx.beginPath(); ctx.moveTo(px - wdt / 2, top + ph * 0.42); ctx.lineTo(px, top);
      ctx.lineTo(px + wdt / 2, top + ph * 0.42); ctx.closePath(); ctx.fill();
    }
  }
  ctx.strokeStyle = '#0f0c18'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(196, 470); ctx.lineTo(196, 120); ctx.stroke();
  ctx.fillStyle = '#a93226';
  ctx.beginPath(); ctx.moveTo(196, 126); ctx.lineTo(292, 146); ctx.lineTo(196, 196); ctx.closePath(); ctx.fill();
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(222, 152, 11, 0, 7); ctx.fill();

  text(ctx, 'ASHEN BANNER', 640, 138, { font: `700 92px ${SERIF}`, align: 'center', color: '#ffe9b8' });
  text(ctx, 'T A C T I C S   O F   T H E   H O L L O W   V A L E', 640, 180,
    { font: `700 21px ${SANS}`, align: 'center', color: '#f0c9a0' });
  text(ctx, 'Four heroes. Two maps. Terrain, range and one good Ember Burst decide it.',
    640, 216, { font: `19px ${SANS}`, align: 'center', color: INK });

  const heroes = ['knight', 'archer', 'mage', 'cleric'];
  heroes.forEach((cls, i) => {
    const x = 238 + i * 208, y = 240;
    rr(ctx, x, y, 192, 196, 14);
    ctx.fillStyle = 'rgba(24,20,36,0.88)'; ctx.fill();
    ctx.strokeStyle = CLASSES[cls].color; ctx.lineWidth = 2; ctx.stroke();
    drawUnitSprite(ctx, cls, x + 96, y + 108, 1.18, { bob: Math.sin(G.time * 2.2 + i * 1.6) * 2 });
    text(ctx, CLASSES[cls].title.split(' ')[0], x + 96, y + 140,
      { font: `700 21px ${SERIF}`, align: 'center', color: INK });
    text(ctx, CLASSES[cls].name, x + 96, y + 164, { font: `15px ${SANS}`, align: 'center', color: DIM });
    text(ctx, `✦ ${CLASSES[cls].ability.name}`, x + 96, y + 186,
      { font: `700 14px ${SANS}`, align: 'center', color: '#ffd977' });
  });

  text(ctx, 'HOW TO PLAY — click a hero: blue = move, red = weapon range. Move, then attack, use an ability (F), or Wait.',
    640, 466, { font: `15.5px ${SANS}`, align: 'center', color: INK });
  text(ctx, 'Hills extend bows, pinewood hides you, villages heal. Clear both maps; keep everyone alive for an S rank.',
    640, 488, { font: `15.5px ${SANS}`, align: 'center', color: INK });
  text(ctx, 'Keyboard: arrows/WASD cursor · Enter confirm · Tab next hero · 1–4 select · E end turn · Esc cancel · M mute',
    640, 660, { font: `14.5px ${SANS}`, align: 'center', color: DIM });
  drawButtons(ctx, G);
}

// ---------------------------------------------------------------- entry point
export function render(ctx, G) {
  ctx.clearRect(0, 0, W, H);
  if (G.screen === 'title') { drawTitle(ctx, G); return; }
  drawBoard(ctx, G);
  drawTopBar(ctx, G);
  drawPanel(ctx, G);
  drawBanner(ctx, G);
  if (G.screen === 'mapclear') {
    overlayCard(ctx, 'MAP CLEARED!', '#ffd977', [
      'Ember Ford is yours. The heroes rest: +40% HP restored.',
      `Turns so far: ${G.stats.turns} · Foes defeated: ${G.stats.kills} · Heroes standing: ` +
        `${G.units.filter((u) => u.side === 'player' && u.hp > 0).length}/4`,
      'Chief Gorvath waits behind the keep walls…',
    ], G);
  } else if (G.screen === 'victory') {
    overlayCard(ctx, 'VICTORY!', '#ffd977', [
      'The Hollow Vale flies the Ashen Banner again.',
      { rank: G.rating },
      `Campaign turns: ${G.stats.turns} · Foes defeated: ${G.stats.kills} · ` +
        `Heroes standing: ${G.units.filter((u) => u.side === 'player' && u.hp > 0).length}/4`,
      `${G.difficulty.name} difficulty · Rank ${G.rating} — ${G.ratingText}`,
    ], G);
  } else if (G.screen === 'defeat') {
    overlayCard(ctx, 'THE BANNER FALLS', '#ff9a8a', [
      'Your squad was wiped out on ' + G.map.name + '.',
      `Survived ${G.stats.turns} turns · Foes defeated: ${G.stats.kills}`,
      'Tip: hold the bridge with Bram, shoot from hills,',
      'and never cluster where a Hexer can burn you all.',
    ], G);
  }
}
