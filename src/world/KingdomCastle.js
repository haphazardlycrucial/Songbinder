/**
 * KingdomCastle.js — Crownmere Castle: the great keep on the plateau with its
 * furnished ground floor, upper floor and dungeon. All pieces are baked into
 * the shared kingdom batches; walk surfaces and colliders line up with the
 * furniture and walls that are drawn here.
 */
import * as THREE from 'three';
import { KINGDOM as K, THRONES, DUNGEON_CELLS } from './KingdomData.js';
import { beamBetween, COLORS, pick, keepRoof } from './KingdomGeo.js';
import { buildInteriorWalls, buildGroundRooms } from './KingdomRooms.js';
import { buildUpperRooms } from './KingdomUpper.js';
import { buildDungeon } from './KingdomDungeon.js';

const { G, F2, D, C, inW, inD, halfW, halfD, ceilG, ceilF2, upperSouth, stairHalf, stairNorth, stairSouth } = K;
const T = 0.45; // interior wall thickness
const WALL = '#cfc6b3';
const WALL_HI = '#ddd5c4';
const TRIM = '#a89066';
const GOLD = '#c9a44b';
const WOOD = '#6b4d31';
const DARKWOOD = '#46311f';
const IRON = '#3c3a38';

/* -------------------------------------------------------------------------- */
/*  Shared helpers                                                             */

export function addCollider(collision, lx, lz, hx, hz, tag, blocksCamera, top, bottom) {
  return collision.addBox(K.x + lx, K.z + lz, hx, hz, tag, blocksCamera, top, bottom);
}

/** A horizontal floor overlay (thin, colour-blocked). */
export function carpet(b, bucket, x0, x1, z0, z1, y, color, border = null) {
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  if (border) {
    b.box(bucket, w, 0.022, d, border, cx, y + 0.006, cz);
    b.box(bucket, Math.max(0.1, w - 0.24), 0.026, Math.max(0.1, d - 0.24), color, cx, y + 0.012, cz);
  } else {
    b.box(bucket, w, 0.024, d, color, cx, y + 0.008, cz);
  }
}

/** A framed banner in a child batch. Local +Z is the visible face. */
export function addBanner(b, bucket, x, y, z, ry, w, h, color, accent = GOLD, style = 0) {
  const c = b.child();
  c.box(bucket, w, h, 0.05, color, 0, 0, 0.03);
  // A second cloth panel gives a two-tone field.
  c.box(bucket, w * 0.7, h * 0.44, 0.065, color, 0, h * 0.07, 0.05);
  c.box(bucket, 0.3, 0.3, 0.08, accent, 0, h * 0.07, 0.075, { rz: Math.PI / 4 });
  if (style === 1) {
    c.cyl(bucket, 0.12, 0.12, 0.08, 8, accent, 0, h * 0.07, 0.085, { rx: Math.PI / 2 });
  } else {
    c.box(bucket, 0.1, 0.32, 0.08, accent, 0, h * 0.08, 0.085);
    c.box(bucket, 0.28, 0.1, 0.08, accent, 0, h * 0.1, 0.085);
  }
  c.box(bucket, w * 0.86, 0.13, 0.07, accent, 0, -h * 0.46, 0.055);
  c.box(bucket, w + 0.36, 0.09, 0.1, GOLD, 0, h / 2 + 0.06, 0.06);
  for (const sx of [-1, 1]) {
    c.ico(bucket, 0.08, GOLD, sx * (w / 2 + 0.2), h / 2 + 0.06, 0.08);
    // hanging swallow-tail points
    c.box(bucket, w * 0.2, h * 0.16, 0.05, color, sx * w * 0.36, -h / 2 - h * 0.05, 0.03);
  }
  b.addLocal(c, { x, y, z, ry });
}

/** A framed portrait. Local +Z is the visible face. */
export function addPortrait(b, bucket, x, y, z, ry, w = 1.1, h = 1.45, frame = GOLD, mood = 0) {
  const c = b.child();
  c.box(bucket, w + 0.22, h + 0.22, 0.09, frame, 0, 0, 0.02);
  c.box(bucket, w + 0.1, h + 0.1, 0.1, '#3a2a1b', 0, 0, 0.035);
  const fields = ['#41536d', '#5d3c3c', '#3d5546', '#4c3d5e', '#5a4a32'];
  c.box(bucket, w, h, 0.06, fields[mood % fields.length], 0, 0, 0.075);
  const skin = ['#d5a57c', '#c9956e', '#e0b48d'][mood % 3];
  c.box(bucket, w * 0.56, h * 0.36, 0.07, ['#5c2632', '#243a5e', '#3d4a2d', '#5e4b24'][mood % 4], 0, -h * 0.2, 0.105);
  c.sphere(bucket, Math.min(w, h) * 0.15, skin, 0, h * 0.15, 0.09);
  b.addLocal(c, { x, y, z, ry });
}

/** A gold chandelier with candle rings, hanging from a ceiling. */
export function addChandelier(b, x, ceilingY, z, radius = 1.3, drop = 1.15, tiers = 2, tint = '#c9a44b') {
  const y = ceilingY - drop;
  b.cyl('interior', 0.035, 0.035, drop, 6, '#5a5046', x, ceilingY - drop / 2, z);
  b.cyl('interior', 0.3, 0.42, 0.16, 10, tint, x, ceilingY - 0.08, z);
  b.add('interior', new THREE.TorusGeometry(radius, 0.065, 6, 18), tint, { x, y, z, rx: Math.PI / 2 });
  b.add('interior', new THREE.TorusGeometry(radius * 0.58, 0.05, 6, 14), tint, { x, y: y + 0.34, z, rx: Math.PI / 2 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    beamBetween(
      b,
      'interior',
      { x, y: y + 0.02, z },
      { x: x + Math.cos(a) * radius, y, z: z + Math.sin(a) * radius },
      0.045,
      tint
    );
  }
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const cx = x + Math.cos(a) * radius;
    const cz = z + Math.sin(a) * radius;
    b.cyl('interior', 0.035, 0.045, 0.24, 5, '#f3ead2', cx, y + 0.2, cz);
    b.box('glow', 0.1, 0.15, 0.1, '#ffdb8a', cx, y + 0.4, cz);
    if (tiers > 1 && i % 2 === 0) {
      const a2 = a + Math.PI / n;
      const cx2 = x + Math.cos(a2) * radius * 0.58;
      const cz2 = z + Math.sin(a2) * radius * 0.58;
      b.cyl('interior', 0.03, 0.04, 0.2, 5, '#f3ead2', cx2, y + 0.46, cz2);
      b.box('glow', 0.085, 0.13, 0.085, '#ffdb8a', cx2, y + 0.64, cz2);
    }
  }
  b.cone('interior', 0.16, 0.42, 8, tint, x, y - 0.38, z, { rx: Math.PI });
  b.ico('interior', 0.13, tint, x, y - 0.66, z);
}

/** A fireplace in a child batch, local front facing +Z, origin at floor. */
export function fireplace(c, bucket, width, height, depth, stone, chimneyH, fire = true) {
  const w = width;
  const h = height;
  const d = depth;
  c.box(bucket, w + 0.9, 0.13, d + 0.7, '#8d857a', 0, 0.065, d * 0.5 + 0.3);
  c.box(bucket, w * 0.58, h * 0.62, 0.22, '#201c19', 0, 0.13 + h * 0.31, 0.08);
  for (const sx of [-1, 1]) {
    c.box(bucket, w * 0.2, h * 0.72, d * 0.75, stone, sx * w * 0.39, 0.13 + h * 0.36, d * 0.38);
    c.box(bucket, w * 0.26, 0.2, d * 0.85, '#b9b1a1', sx * w * 0.39, 0.26, d * 0.42);
    c.box(bucket, w * 0.24, 0.18, d * 0.8, '#b9b1a1', sx * w * 0.39, h * 0.7, d * 0.4);
  }
  c.box(bucket, w + 0.55, 0.22, d + 0.3, '#6a4c31', 0, h * 0.79, d * 0.52);
  c.box(bucket, w + 0.8, 0.12, d + 0.44, '#b9b1a1', 0, h * 0.88, d * 0.56);
  // Mantel ornaments.
  for (const sx of [-1, 1]) {
    c.cyl(bucket, 0.12, 0.16, 0.34, 8, '#b08a3d', sx * w * 0.34, h * 0.88 + 0.25, d * 0.45);
    c.ico(bucket, 0.13, '#56704d', sx * w * 0.34, h * 0.88 + 0.5, d * 0.45);
  }
  c.box(bucket, 0.62, 0.5, 0.14, '#8f7642', 0, h * 0.88 + 0.34, d * 0.34);
  c.box(bucket, 0.4, 0.4, 0.16, GOLD, 0, h * 0.88 + 0.34, d * 0.36, { rz: Math.PI / 4 });
  // Chimney breast.
  const topY = chimneyH ?? h * 1.35;
  const startY = h * 0.94;
  c.box(bucket, w * 0.72, Math.max(0.4, topY - startY), d * 0.62, stone, 0, (startY + topY) / 2, d * 0.22);
  c.box(bucket, w * 0.8, 0.16, d * 0.74, '#b9b1a1', 0, startY + 0.08, d * 0.26);
  // Logs and flames.
  for (const sx of [-0.2, 0.0, 0.2]) {
    c.box(bucket, 0.55, 0.13, 0.15, '#3f2c1d', sx, 0.26, d * 0.52, { ry: sx === 0 ? 0.4 : -0.2 });
  }
  if (fire) {
    c.ico('glow', 0.3, '#ff9c3d', 0, 0.6, d * 0.5, { sx: 1.1, sy: 1.25, sz: 0.6 });
    c.ico('glow', 0.2, '#ffd76a', 0.04, 0.5, d * 0.58, { sx: 0.95, sy: 1.2, sz: 0.6 });
    c.ico('glow', 0.16, '#ff7a2e', -0.26, 0.48, d * 0.56, { sx: 1, sy: 1.2, sz: 0.6 });
  }
}

/** Wall helper: visual segments with door headers and a collision gap. */
export function wallRun(b, collision, opts) {
  const {
    bucket = 'interior',
    axis,
    fixed,
    from,
    to,
    floorY,
    topY,
    thickness = T,
    color = WALL,
    trim = TRIM,
    doors = [],
    collision: solid = true,
    colTop = topY - 0.02,
    colBottom = floorY - 0.3,
    tag = 'castle-wall',
    blocksCamera = true,
    headerColor = null,
  } = opts;
  const sorted = [...doors].sort((a, c) => a.c - c.c);
  let cursor = from;
  const pieces = [];
  for (const d of sorted) {
    const a = d.c - d.w / 2;
    const e = d.c + d.w / 2;
    if (a > cursor + 0.01) pieces.push([cursor, a]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < to - 0.01) pieces.push([cursor, to]);
  const put = (s0, s1, y0, y1, col, thick = thickness) => {
    if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
    const len = s1 - s0;
    const mid = (s0 + s1) / 2;
    const cy = (y0 + y1) / 2;
    const h = y1 - y0;
    if (axis === 'x') b.box(bucket, len, h, thick, col, mid, cy, fixed);
    else b.box(bucket, thick, h, len, col, fixed, cy, mid);
  };
  const addCol = (s0, s1) => {
    if (!solid || s1 - s0 < 0.02) return;
    const len = s1 - s0;
    const mid = (s0 + s1) / 2;
    if (axis === 'x') addCollider(collision, mid, fixed, len / 2, thickness / 2, tag, blocksCamera, colTop, colBottom);
    else addCollider(collision, fixed, mid, thickness / 2, len / 2, tag, blocksCamera, colTop, colBottom);
  };
  for (const [s0, s1] of pieces) {
    put(s0, s1, floorY, topY, color);
    addCol(s0, s1);
  }
  // Baseboard and cornice strips make the wall read as panelled masonry.
  for (const [s0, s1] of pieces) {
    put(s0, s1, floorY, floorY + 0.24, '#8b7b64', thickness + 0.08);
  }
  if (axis === 'x') b.box(bucket, to - from, 0.16, thickness + 0.12, trim, (from + to) / 2, topY - 0.1, fixed);
  else b.box(bucket, thickness + 0.12, 0.16, to - from, trim, fixed, topY - 0.1, (from + to) / 2);
  // Door headers and casings.
  for (const d of sorted) {
    const h = d.h ?? 2.6;
    const a = d.c - d.w / 2;
    const e = d.c + d.w / 2;
    put(a, e, floorY + h, topY, headerColor ?? color);
    const casing = d.trim ?? trim;
    if (axis === 'x') {
      b.box(bucket, d.w + 0.34, 0.2, thickness + 0.16, casing, d.c, floorY + h + 0.1, fixed);
      for (const sx of [a - 0.09, e + 0.09]) {
        b.box(bucket, 0.2, h, thickness + 0.14, casing, sx, floorY + h / 2, fixed);
      }
      if (d.arch !== false) {
        b.box(bucket, 0.26, 0.36, thickness + 0.2, GOLD, d.c, floorY + h + 0.34, fixed);
      }
    } else {
      b.box(bucket, thickness + 0.16, 0.2, d.w + 0.34, casing, fixed, floorY + h + 0.1, d.c);
      for (const sz of [a - 0.09, e + 0.09]) {
        b.box(bucket, thickness + 0.14, h, 0.2, casing, fixed, floorY + h / 2, sz);
      }
      if (d.arch !== false) {
        b.box(bucket, thickness + 0.2, 0.36, 0.26, GOLD, fixed, floorY + h + 0.34, d.c);
      }
    }
  }
}

/** An open door leaf folded back against the wall next to an opening. */
export function openDoorLeaf(b, bucket, hingeX, hingeZ, ry, width, height, color = '#5a3d27', trim = GOLD) {
  const c = b.child();
  // local door runs along +X from the hinge, face toward +Z
  c.box(bucket, width, height, 0.09, color, width / 2, height / 2, 0);
  for (const yy of [height * 0.2, height * 0.78]) {
    c.box(bucket, width * 0.9, 0.12, 0.12, trim, width / 2, yy, 0.01);
  }
  c.box(bucket, 0.12, height * 0.9, 0.12, trim, width * 0.12, height / 2, 0.01);
  c.ico(bucket, 0.07, trim, width * 0.86, height * 0.48, 0.09);
  b.addLocal(c, { x: hingeX, y: G, z: hingeZ, ry });
}

/** Window with frame, pane and sill, local +Z facing outward. */
function windowUnit(c, bucket, w, h, opts = {}) {
  const { frame = '#b9b1a1', glow = true, pane = '#ffd58a', arch = true, dark = '#5c6672' } = opts;
  c.box(bucket, w + 0.4, h + 0.4, 0.18, frame, 0, 0, 0.02);
  c.box(glow ? 'glow' : bucket, w, h, 0.14, glow ? pane : dark, 0, 0, 0.09);
  c.box(bucket, 0.12, h + 0.1, 0.2, frame, 0, 0, 0.1);
  c.box(bucket, w + 0.1, 0.12, 0.2, frame, 0, 0.05, 0.1);
  c.box(bucket, w + 0.7, 0.18, 0.45, '#a59d8d', 0, -h / 2 - 0.24, 0.16);
  if (arch) {
    c.box(bucket, (w + 0.2) * 0.72, 0.2, 0.3, frame, 0, h / 2 + 0.3, 0.1, { rz: Math.PI / 4 });
    c.box(bucket, w + 0.24, 0.42, 0.26, frame, 0, h / 2 + 0.2, 0.06);
  }
}

function extWindow(b, side, along, y, w, h, opts = {}) {
  const c = b.child();
  windowUnit(c, 'castle', w, h, opts);
  if (side === 'S') b.addLocal(c, { x: along, y, z: halfD + 0.05, ry: 0 });
  else if (side === 'N') b.addLocal(c, { x: along, y, z: -halfD - 0.05, ry: Math.PI });
  else if (side === 'E') b.addLocal(c, { x: halfW + 0.05, y, z: along, ry: Math.PI / 2 });
  else b.addLocal(c, { x: -halfW - 0.05, y, z: along, ry: -Math.PI / 2 });
}

/** Interior glowing window panel (stained glass in royal colours). */
export function stainedPanel(b, bucket, x, y, z, ry, w, h, mood = 0) {
  const palettes = [
    ['#c9a44b', '#6d2b36', '#2c4f7c', '#e2c273', '#3f6a4d'],
    ['#2c4f7c', '#c9a44b', '#6d2b36', '#7a3f6a', '#e2c273'],
    ['#3f6a4d', '#c9a44b', '#6d2b36', '#2c4f7c', '#d9c9a1'],
  ];
  const cols = palettes[mood % palettes.length];
  const c = b.child();
  c.box(bucket, w + 0.4, h + 0.4, 0.16, '#6b5b42', 0, 0, 0.02);
  c.box(bucket, w + 0.16, h + 0.16, 0.1, GOLD, 0, 0, 0.05);
  c.box('glow', w, h, 0.12, cols[0], 0, 0, 0.09);
  const colsN = 3;
  const rowsN = 5;
  for (let i = 0; i < colsN; i++) {
    for (let j = 0; j < rowsN; j++) {
      if ((i + j) % 2 === 0) continue;
      const pw = (w * 0.86) / colsN;
      const ph = (h * 0.84) / rowsN;
      c.box('glow', pw - 0.04, ph - 0.04, 0.13, cols[(i + j + mood) % cols.length], -w * 0.43 + pw * (i + 0.5), -h * 0.42 + ph * (j + 0.5), 0.095);
    }
  }
  for (const sx of [-1 / 3, 0, 1 / 3]) c.box(bucket, 0.08, h, 0.15, '#5b4a35', w * sx, 0, 0.11);
  for (const yy of [-h * 0.22, h * 0.06, h * 0.3]) c.box(bucket, w, 0.08, 0.15, '#5b4a35', 0, yy, 0.11);
  c.box(bucket, w + 0.8, 0.2, 0.5, '#a59d8d', 0, -h / 2 - 0.25, 0.14);
  b.addLocal(c, { x, y, z, ry });
}

/* -------------------------------------------------------------------------- */
/*  Exterior keep                                                              */

function towerPiece(b, cx, cz, baseY, topY, r, body, trim, roofColor, opts = {}) {
  const { peakScale = 1.85, finial = true, windows = 3, cxBanner = null } = opts;
  // Flared corbel, shaft, string courses.
  b.cyl('castle', r * 0.58, r * 0.58, 0.8, 14, trim, cx, baseY + 0.4, cz);
  b.cyl('castle', r, r * 0.58, 0.9, 14, body, cx, baseY + 1.25, cz);
  b.cyl('castle', r, r * 0.97, topY - baseY - 1.7, 14, body, cx, (baseY + 1.7 + topY) / 2, cz);
  b.cyl('castle', r + 0.14, r + 0.14, 0.26, 14, trim, cx, baseY + (topY - baseY) * 0.42, cz);
  b.cyl('castle', r + 0.3, r + 0.18, 0.5, 14, trim, cx, topY - 1.2, cz);
  b.cyl('castle', r + 0.32, r + 0.32, 0.5, 14, body, cx, topY - 0.25, cz);
  const n = Math.max(8, Math.round(r * 3.4));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r + 0.12;
    b.box('castle', 0.7, 0.62, 0.34, body, cx + Math.sin(a) * rr, topY + 0.3, cz + Math.cos(a) * rr, { ry: a });
    if (i % 2 === 1) {
      b.cyl('castle', 0.2, 0.24, 0.58, 8, body, cx + Math.sin(a) * (rr + 0.1), topY + 0.28, cz + Math.cos(a) * (rr + 0.1));
      b.cone('castle', 0.26, 0.6, 8, roofColor, cx + Math.sin(a) * (rr + 0.1), topY + 0.87, cz + Math.cos(a) * (rr + 0.1));
    }
  }
  const coneH = r * peakScale;
  b.cyl('castle', r + 0.36, r + 0.46, 0.34, 14, '#3a475c', cx, topY + 0.16, cz);
  b.cone('castle', r + 0.34, coneH, 14, roofColor, cx, topY + 0.3 + coneH / 2, cz);
  if (finial) {
    const fy = topY + 0.5 + coneH;
    b.cyl('castle', 0.06, 0.06, 1.5, 6, GOLD, cx, fy + 0.65, cz);
    b.ico('glow', 0.26, '#e7c463', cx, fy + 1.35, cz);
    b.box('castle', 0.9, 0.5, 0.05, cxBanner ?? '#6d2b36', cx + 0.5, fy + 0.95, cz);
    b.box('castle', 0.2, 0.2, 0.07, GOLD, cx + 0.5, fy + 0.95, cz, { rz: Math.PI / 4 });
  }
  // Glowing arrow-slit windows on the outward face.
  for (let k = 0; k < windows; k++) {
    const a = (cx >= 0 ? 0.55 : -0.55) + (k % 2 ? 0.35 : -0.15);
    const yy = baseY + (topY - baseY) * (0.35 + 0.22 * k);
    for (const aa of [a, a + (cx >= 0 ? 1 : -1) * 0.5]) {
      b.box('glow', 0.3, 0.72, 0.1, '#ffd58a', cx + Math.sin(aa) * (r + 0.01), yy, cz + Math.cos(aa) * (r + 0.01), { ry: aa });
      b.box('castle', 0.48, 0.9, 0.08, trim, cx + Math.sin(aa) * (r - 0.02), yy, cz + Math.cos(aa) * (r - 0.02), { ry: aa });
    }
  }
}

function buildExterior(b, rng) {
  const eave = K.roofEave;
  const baseY = C - 0.35;
  const body = '#cfc5b0';
  const bodyDark = '#b8ae9a';
  const stone = '#a79f8e';
  const slate = '#3f4e64';

  // Main wall masses.
  // West and east.
  b.box('castle', 1.5, eave - baseY, 2 * halfD, body, -halfW + 0.35, (baseY + eave) / 2, 0);
  b.box('castle', 1.5, eave - baseY, 2 * halfD, body, halfW - 0.35, (baseY + eave) / 2, 0);
  // North.
  b.box('castle', 2 * halfW, eave - baseY, 1.5, body, 0, (baseY + eave) / 2, -halfD + 0.35);
  // South sides + door header.
  const doorHalf = 2.2;
  const doorTop = G + 4.7;
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -halfW : doorHalf;
    const x1 = sx < 0 ? -doorHalf : halfW;
    b.box('castle', x1 - x0, eave - baseY, 1.5, body, (x0 + x1) / 2, (baseY + eave) / 2, halfD - 0.35);
  }
  b.box('castle', doorHalf * 2, eave - doorTop, 1.5, body, 0, (doorTop + eave) / 2, halfD - 0.35);

  // Plinth, string courses and cornice wrap the outside.
  const bands = [
    { y: (baseY + C + 1.1) / 2, h: C + 1.1 - baseY, over: 0.34, col: '#8f8778' },
    { y: F2 - 0.25, h: 0.3, over: 0.22, col: '#d8d0bd' },
    { y: eave - 0.35, h: 0.42, over: 0.42, col: '#bdb4a1' },
  ];
  for (const bd of bands) {
    b.box('castle', 0.5, bd.h, 2 * halfD + bd.over * 2 + 1.2, bd.col, -halfW - bd.over + 0.15, bd.y, 0);
    b.box('castle', 0.5, bd.h, 2 * halfD + bd.over * 2 + 1.2, bd.col, halfW + bd.over - 0.15, bd.y, 0);
    b.box('castle', 2 * halfW + bd.over * 2 + 1.2, bd.h, 0.5, bd.col, 0, bd.y, -halfD - bd.over + 0.15);
    // south band, split around the doorway
    const sw = halfW - doorHalf - 0.1;
    for (const sx of [-1, 1]) {
      b.box('castle', sw, bd.h, 0.5, bd.col, sx * (doorHalf + 0.1 + sw / 2), bd.y, halfD + bd.over - 0.15);
    }
  }

  // Buttresses give the long walls a strong vertical rhythm.
  for (const sx of [-1, 1]) {
    for (const z of [-20.2, -10.4, 0, 10.4, 20.2]) {
      b.box('castle', 0.85, 10.6, 1.35, bodyDark, sx * (halfW + 0.25), C + 5.3, z);
      b.box('castle', 1.05, 0.42, 1.6, '#d5ccb9', sx * (halfW + 0.3), C + 10.55, z);
      b.box('castle', 1.15, 1.0, 1.7, '#948c7d', sx * (halfW + 0.3), C + 0.5, z);
    }
  }
  for (const z of [-1, 1]) {
    for (const x of [-16.2, -10.4, 10.4, 16.2]) {
      b.box('castle', 1.35, 10.6, 0.85, bodyDark, x, C + 5.3, z * (halfD + 0.25));
      b.box('castle', 1.6, 0.42, 1.05, '#d5ccb9', x, C + 10.55, z * (halfD + 0.3));
      b.box('castle', 1.7, 1.0, 1.15, '#948c7d', x, C + 0.5, z * (halfD + 0.3));
    }
  }
  // South face buttresses clear of the doorway.
  for (const x of [-15.8, -9.2, 9.2, 15.8]) {
    b.box('castle', 1.35, 10.6, 0.85, bodyDark, x, C + 5.3, halfD + 0.25);
    b.box('castle', 1.6, 0.42, 1.05, '#d5ccb9', x, C + 10.55, halfD + 0.3);
    b.box('castle', 1.7, 1.0, 1.15, '#948c7d', x, C + 0.5, halfD + 0.3);
  }

  // Corner bartizan turrets rising above the eaves.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      towerPiece(b, sx * 18.9, sz * 23.9, eave - 0.45, K.towerTop, 2.55, body, '#d7cfbc', slate, {
        peakScale: 1.95,
        windows: 2,
        cxBanner: sz < 0 ? '#243a5e' : '#6d2b36',
      });
    }
  }
  // Central spire on the ridge.
  towerPiece(b, 0, -11.5, 29.5, 38.4, 3.0, '#d6cdb9', '#e2dac8', '#34455c', {
    peakScale: 2.05,
    windows: 3,
    cxBanner: '#6d2b36',
  });
  // Small ridge turrets flank the spire like a fairy-tale skyline.
  for (const sx of [-1, 1]) {
    towerPiece(b, sx * 11.2, -9.0, 27.6, 33.0, 1.35, body, '#d7cfbc', '#3b4c63', {
      peakScale: 2.2,
      finial: true,
      windows: 1,
      cxBanner: sx < 0 ? '#6d2b36' : '#243a5e',
    });
  }

  // Keep roof (ridge along Z).
  keepRoof(b, 'castle', 2 * halfW + 0.4, 2 * halfD + 0.4, eave, K.roofRidge, '#3c4c63', '#2b3749', 0.95);
  // Roof ribs / battens and snow-catching seams.
  for (const zz of [-21, -14, -7, 0, 7, 14, 21]) {
    for (const sx of [-1, 1]) {
      const slope = Math.atan2(K.roofRidge - eave, halfW + 0.95);
      const len = Math.hypot(halfW + 0.95, K.roofRidge - eave);
      const mx = sx * (halfW + 0.95) * 0.5;
      const my = (K.roofRidge + eave) / 2 + 0.11;
      b.box('castle', len, 0.1, 0.34, '#4d5e77', mx, my, zz, { rz: -sx * slope });
    }
  }
  // Gable ends: rose windows and gold trim.
  for (const sz of [-1, 1]) {
    const zFace = sz * (halfD + 0.14);
    const ry = sz > 0 ? 0 : Math.PI;
    const c = b.child();
    c.cyl('castle', 2.25, 2.25, 0.22, 24, '#d8d0bd', 0, 0, 0, { rx: Math.PI / 2 });
    c.cyl('castle', 1.85, 1.85, 0.26, 24, GOLD, 0, 0, 0.02, { rx: Math.PI / 2 });
    c.cyl('glow', 1.55, 1.55, 0.16, 24, '#ffd58a', 0, 0, 0.06, { rx: Math.PI / 2 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.box('castle', 0.14, 1.55, 0.14, '#6b5b42', Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.08, { rz: a + Math.PI / 2 });
      c.box('castle', 0.16, 3.2, 0.16, '#6b5b42', 0, 0, 0.12, { rz: a });
    }
    c.cyl('castle', 0.44, 0.44, 0.16, 12, GOLD, 0, 0, 0.1, { rx: Math.PI / 2 });
    c.ico('glow', 0.26, '#ffe3a0', 0, 0, 0.2);
    // Shield crest above the rose window.
    c.box('castle', 1.5, 1.3, 0.2, '#6d2b36', 0, 4.9, 0.05);
    c.box('castle', 1.2, 0.36, 0.24, GOLD, 0, 5.05, 0.08);
    c.box('castle', 0.36, 1.0, 0.24, GOLD, 0, 4.95, 0.08);
    c.box('castle', 1.5, 0.2, 0.24, GOLD, 0, 5.55, 0.08);
    b.addLocal(c, { x: 0, y: eave + 2.0, z: zFace, ry });
  }

  // Exterior windows, ground and upper storeys.
  const wins = [
    // South
    ['S', -14.2, 17.3, 1.0, 2.1, true], ['S', -6.4, 17.3, 1.0, 2.1, true], ['S', 6.4, 17.3, 1.0, 2.1, true],
    ['S', 14.2, 17.3, 1.0, 2.1, true], ['S', -12.8, 23.1, 1.1, 2.3, true], ['S', -5.2, 23.1, 1.1, 2.3, false],
    ['S', 5.2, 23.1, 1.1, 2.3, true], ['S', 12.8, 23.1, 1.1, 2.3, true],
    // North
    ['N', -13.0, 17.3, 1.0, 2.1, false], ['N', -6.6, 17.3, 1.0, 2.1, true], ['N', 0.0, 17.3, 1.0, 2.1, true],
    ['N', 6.6, 17.3, 1.0, 2.1, false], ['N', 13.0, 17.3, 1.0, 2.1, true], ['N', -12.6, 23.1, 1.1, 2.3, true],
    ['N', -5.3, 23.1, 1.1, 2.3, true], ['N', 5.3, 23.1, 1.1, 2.3, false], ['N', 12.6, 23.1, 1.1, 2.3, true],
  ];
  for (const [side, along, y, w, h, lit] of wins) extWindow(b, side, along, y, w, h, { glow: lit });
  for (const sx of [-1, 1]) {
    const side = sx < 0 ? 'W' : 'E';
    for (const zz of [-19.5, -13.2, 0, 6.6, 13.4, 19.8]) {
      extWindow(b, side, zz, 17.3, 1.0, 2.1, { glow: rng() < 0.72 });
      extWindow(b, side, zz, 23.1, 1.1, 2.3, { glow: rng() < 0.78 });
    }
  }

  // Climbing banners on the south front and arrow slits between windows.
  addBanner(b, 'castle', -8.6, 23.0, halfD + 0.2, 0, 1.5, 4.4, '#6d2b36', GOLD, 1);
  addBanner(b, 'castle', 8.6, 23.0, halfD + 0.2, 0, 1.5, 4.4, '#6d2b36', GOLD, 1);
  addBanner(b, 'castle', 0, 23.6, halfD + 0.2, 0, 1.7, 4.9, '#243a5e', GOLD, 1);
  for (const sx of [-1, 1]) {
    addBanner(b, 'castle', sx * (halfW + 0.2), 23.0, 3.4, sx * Math.PI / 2, 1.35, 4.0, '#243a5e', GOLD, 1);
    addBanner(b, 'castle', sx * (halfW + 0.2), 23.0, -15.5, sx * Math.PI / 2, 1.35, 4.0, '#6d2b36', GOLD, 1);
  }

  // Grand south portal: stone arch, open doors, crest, lanterns.
  const p = b.child();
  for (const sx of [-1, 1]) {
    p.box('castle', 0.95, 5.6, 0.9, '#c8bfab', sx * 2.62, G + 2.65, 0.42);
    p.box('castle', 1.25, 0.6, 1.05, '#b0a793', sx * 2.62, C + 0.45, 0.45);
    p.box('castle', 1.15, 0.36, 0.95, GOLD, sx * 2.62, G + 2.5, 0.48);
    p.box('castle', 0.7, 0.55, 0.75, '#d6cdb8', sx * 2.62, G + 5.72, 0.44);
    p.ico('castle', 0.3, GOLD, sx * 2.62, G + 6.1, 0.5);
    // hanging lantern
    p.box('castle', 0.08, 0.5, 0.08, IRON, sx * 3.35, G + 4.4, 0.7);
    p.box('castle', 0.42, 0.52, 0.42, '#3a3229', sx * 3.35, G + 4.05, 0.7);
    p.box('glow', 0.3, 0.38, 0.3, '#ffd786', sx * 3.35, G + 4.05, 0.7);
  }
  // arch curve
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI;
    const ax = Math.cos(a) * 2.4;
    const ay = G + 4.7 + Math.sin(a) * 0.95;
    p.box('castle', 0.95, 0.62, 0.9, '#c8bfab', ax, ay, 0.5, { rz: a - Math.PI / 2 });
  }
  // keystone crest
  p.box('castle', 1.5, 1.35, 0.3, '#6d2b36', 0, G + 6.45, 0.72);
  p.box('castle', 1.78, 0.22, 0.36, GOLD, 0, G + 7.05, 0.74);
  p.box('castle', 0.24, 1.0, 0.36, GOLD, 0, G + 6.42, 0.78);
  p.box('castle', 1.2, 0.22, 0.36, GOLD, 0, G + 6.52, 0.78);
  p.ico('castle', 0.24, GOLD, 0, G + 6.45, 0.84);
  // Door leaves opened outward, one each side.
  for (const sx of [-1, 1]) {
    const lx = sx * 2.12;
    p.box('castle', 1.15, 4.45, 0.16, '#5a3c26', lx + sx * 0.56, G + 2.25, 0.78, { ry: sx * 1.12 });
    p.box('castle', 1.0, 0.16, 0.2, '#2f2a26', lx + sx * 0.6, G + 0.7, 0.82, { ry: sx * 1.12 });
    p.box('castle', 1.0, 0.16, 0.2, '#2f2a26', lx + sx * 0.6, G + 3.7, 0.82, { ry: sx * 1.12 });
    p.ico('castle', 0.11, GOLD, lx + sx * 0.5, G + 2.2, 0.98);
  }
  // Entrance steps and threshold.
  p.box('castle', 6.4, 0.3, 2.2, '#cfc7b6', 0, G - 0.15, 0.9);
  p.box('castle', 7.6, 0.16, 1.3, '#b9b1a0', 0, C + 0.08, 2.5);
  p.box('castle', 8.8, 0.14, 1.2, '#a9a191', 0, C + 0.04, 3.5);
  b.addLocal(p, { x: 0, y: 0, z: halfD - 0.2, ry: 0 });
  // Carpet through the doorway.
  b.box('interior', 2.2, 0.03, 1.6, '#6d2230', 0, G + 0.02, halfD - 0.9);

  // Chimneys and finials on the roof.
  for (const [x, z] of [[-13, -18], [-13, 14], [13, -18], [13, 14], [0, 16]]) {
    const roofY = K.roofRidge - Math.abs(x) * ((K.roofRidge - eave) / (halfW + 0.5));
    b.box('castle', 1.3, 3.4, 1.3, '#8f8677', x, roofY + 1.2, z);
    b.box('castle', 1.65, 0.32, 1.65, '#b5ac9b', x, roofY + 2.95, z);
    b.box('castle', 1.0, 0.42, 1.0, '#6c6255', x, roofY + 3.3, z);
    b.box('castle', 0.7, 0.25, 0.7, '#4b4339', x, roofY + 3.58, z);
    b.box('glow', 1.0, 0.22, 1.0, '#ffb45e', x, roofY + 2.82, z);
  }

}

function buildExteriorColliders(collision) {
  const top = 99;
  const bottom = C - 1.5;
  // West / east walls
  addCollider(collision, -halfW + 0.6, 0, 0.75, halfD, 'castle-wall', true, top, bottom);
  addCollider(collision, halfW - 0.6, 0, 0.75, halfD, 'castle-wall', true, top, bottom);
  // North wall
  addCollider(collision, 0, -halfD + 0.6, halfW, 0.75, 'castle-wall', true, top, bottom);
  // South wall, left and right of the doorway (gap x in [-2.2, 2.2])
  const doorHalf = 2.2;
  const sw = (halfW - doorHalf) / 2;
  addCollider(collision, -(doorHalf + sw), halfD - 0.6, sw, 0.75, 'castle-wall', true, top, bottom);
  addCollider(collision, doorHalf + sw, halfD - 0.6, sw, 0.75, 'castle-wall', true, top, bottom);
}

/* -------------------------------------------------------------------------- */
/*  Floors, ceilings, stairs                                                   */

function buildFloors(b, rng) {
  const X0 = -inW;
  const X1 = inW;
  const Z0 = -inD;
  const Z1 = inD;
  const slab = (x0, x1, z0, z1, yTop, thick, color) => {
    b.box('interior', x1 - x0, thick, z1 - z0, color, (x0 + x1) / 2, yTop - thick / 2, (z0 + z1) / 2);
  };
  const hx0 = K.dunStairX0 - 0.15;
  const hx1 = K.dunStairX1 + 0.15;
  const hz0 = K.dunStairNorth - 0.15;
  const hz1 = K.dunStairSouth + 0.15;
  // Ground floor slab (top at G) with the dungeon stair opening.
  const gThick = G - (C - 0.05);
  const gCol = '#b9b09d';
  slab(X0, hx0, Z0, Z1, G, gThick, gCol);
  slab(hx1, X1, Z0, Z1, G, gThick, gCol);
  slab(hx0, hx1, Z0, hz0, G, gThick, gCol);
  slab(hx0, hx1, hz1, Z1, G, gThick, gCol);
  // Threshold strip across the doorway.
  b.box('interior', 4.4, 0.06, 0.7, '#6b5a44', 0, G - 0.02, inD - 0.2);

  // Upper floor slab (top at F2) with the stairwell void.
  const sx0 = -stairHalf - 0.25;
  const sx1 = stairHalf + 0.25;
  const sz0 = stairNorth;
  const sz1 = upperSouth;
  const uThick = 0.3;
  const uCol = '#c4b9a3';
  slab(X0, sx0, Z0, sz1, F2, uThick, uCol);
  slab(sx1, X1, Z0, sz1, F2, uThick, uCol);
  slab(sx0, sx1, Z0, sz0, F2, uThick, uCol);
  // Roof-space floor south of the upper rooms (top at F2, visible ceiling below).
  slab(X0, X1, sz1, Z1, F2, uThick, uCol);
  // Ceiling timber beams across the upper rooms and foyer.
  for (const zz of [-21, -17, -13, -9.5, -6.5, -2, 2, 6, 10, 14, 18, 22]) {
    const startX = zz > 12 ? X0 : -inW;
    b.box('interior', 2 * inW - 0.4, 0.22, 0.26, '#5b422c', 0, F2 - (zz > 12 || zz < -5 ? 0.14 : 0.18), zz);
  }
  // Plaster ceiling underside strip for the foyer/kitchen (visible against slab).
  b.box('interior', 2 * inW, 0.05, 8.4, '#e6dfd0', 0, F2 - 0.33, 19.6);

  // Dungeon floor slab (top at D), ceiling slab with stair shaft opening.
  const dx0 = -K.dunW;
  const dx1 = K.dunW;
  const dz0 = K.dunNorth;
  const dz1 = K.dunSouth;
  b.box('interior', dx1 - dx0 + 0.6, 0.35, dz1 - dz0 + 0.6, '#6d675c', 0, D - 0.175, (dz0 + dz1) / 2);
  const cThick = 0.32;
  const cTop = D + K.dunCeil + cThick;
  const cCol = '#716b60';
  const shx0 = K.dunStairX0 - 0.3;
  const shx1 = K.dunStairX1 + 0.3;
  const shz0 = K.dunStairNorth - 0.35;
  const shz1 = K.dunStairSouth + 0.35;
  slab(dx0 - 0.3, shx0, dz0 - 0.3, dz1 + 0.3, cTop, cThick, cCol);
  slab(shx1, dx1 + 0.3, dz0 - 0.3, dz1 + 0.3, cTop, cThick, cCol);
  slab(shx0, shx1, dz0 - 0.3, shz0, cTop, cThick, cCol);
  slab(shx0, shx1, shz1, dz1 + 0.3, cTop, cThick, cCol);
  // Dungeon vault ribs.
  for (const zz of [-22.5, -18.5, -14.5, -10.4, -6.6]) {
    if (zz > -15.5 && zz < -10.5) continue;
    b.box('interior', 2 * K.dunW - 0.6, 0.2, 0.34, '#5b564d', 0, D + K.dunCeil - 0.1, zz);
  }
  for (const xx of [-8.0, 0.0, 8.0]) {
    // only draw ribs where they do not cross the stair opening
    const zA = dz0 + 0.3;
    const zB = shz0;
    if (zB > zA) b.box('interior', 0.3, 0.2, zB - zA, '#5b564d', xx, D + K.dunCeil - 0.1, (zA + zB) / 2);
  }
}

function buildGrandStair(b) {
  const n = 18;
  const z0 = stairSouth; // 6.0 low end
  const z1 = stairNorth; // -5.0 top
  const rise = F2 - G;
  const stepRise = rise / n;
  const run = (z0 - z1) / n;
  const wFull = 5.2;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const topY = G + rise * u;
    const z = z0 - (i + 0.5) * run;
    const h = stepRise + 0.24;
    b.box('interior', wFull, h, run + 0.05, i % 2 ? '#cfc5b0' : '#c2b8a2', 0, topY - h / 2, z);
    // crimson runner
    b.box('interior', 2.1, 0.03, run + 0.05, '#7a1f2d', 0, topY + 0.015, z);
    b.box('interior', 0.12, 0.035, run + 0.05, GOLD, -1.12, topY + 0.018, z);
    b.box('interior', 0.12, 0.035, run + 0.05, GOLD, 1.12, topY + 0.018, z);
  }
  // Landing trim at the top and bottom.
  b.box('interior', wFull + 0.2, 0.12, 0.4, '#b3a88f', 0, F2 - 0.05, z1 + 0.1);
  b.box('interior', wFull + 0.2, 0.1, 0.3, '#b3a88f', 0, G + 0.04, z0 + 0.1);
  // Side stringers and balustrades.
  for (const sx of [-1, 1]) {
    const x = sx * 2.72;
    b.box('interior', 0.34, 0.6, 11.6, '#948872', x, (G + F2) / 2 - 0.2, (z0 + z1) / 2, { rx: Math.atan2(rise, z0 - z1) });
    // balusters
    for (let i = 0; i <= 10; i++) {
      const zz = z0 - (i / 10) * (z0 - z1);
      const yy = G + (i / 10) * rise;
      b.box('interior', 0.14, 1.0, 0.14, '#d5cbb6', x, yy + 0.5, zz);
      b.box('interior', 0.2, 0.12, 0.2, GOLD, x, yy + 1.0, zz);
    }
    beamBetween(b, 'interior', { x, y: G + 1.12, z: z0 + 0.15 }, { x, y: F2 + 1.12, z: z1 - 0.15 }, 0.18, '#5a3d25');
    for (const [zz, yy] of [[z0 + 0.15, G], [z1 - 0.15, F2]]) {
      b.box('interior', 0.42, 1.5, 0.42, '#5a3d25', x, yy + 0.75, zz);
      b.box('interior', 0.52, 0.18, 0.52, GOLD, x, yy + 1.54, zz);
      b.ico('interior', 0.22, GOLD, x, yy + 1.82, zz);
    }
    // Collision rail runs the length of the stair.
    addCollider(b.collision, x, (z0 + z1) / 2, 0.18, (z0 - z1) / 2 + 0.1, 'castle-rail', false, F2 + 1.3, G - 0.4);
  }
}

function buildDungeonStair(b) {
  const n = 16;
  const zTop = K.dunStairSouth; // -11
  const zBot = K.dunStairNorth; // -22
  const drop = G - D;
  const stepDrop = drop / n;
  const run = (zTop - zBot) / n;
  const cx = (K.dunStairX0 + K.dunStairX1) / 2;
  const w = K.dunStairX1 - K.dunStairX0 + 0.1;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const topY = G - drop * u;
    const z = zTop - (i + 0.5) * run;
    const h = stepDrop + 0.2;
    b.box('interior', w, h, run + 0.04, i % 2 ? '#6a645a' : '#5f5a51', cx, topY - h / 2, z);
    b.box('interior', 0.12, 0.022, run + 0.04, '#7b7569', cx - w * 0.34, topY + 0.012, z);
    b.box('interior', 0.12, 0.022, run + 0.04, '#7b7569', cx + w * 0.34, topY + 0.012, z);
  }
  // Iron handrails following the slope on both sides.
  for (const x of [K.dunStairX0 - 0.1, K.dunStairX1 + 0.1]) {
    beamBetween(b, 'interior', { x, y: G + 0.95, z: zTop + 0.1 }, { x, y: D + 0.95, z: zBot - 0.1 }, 0.12, '#3b3835');
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const zz = zTop + (zBot - zTop) * t;
      const yy = G + (D - G) * t;
      b.box('interior', 0.11, 1.0, 0.11, '#3b3835', x, yy + 0.48, zz);
    }
    addCollider(b.collision, x, (zTop + zBot) / 2, 0.16, (zTop - zBot) / 2 + 0.2, 'castle-rail', false, G + 1.2, D - 0.4);
  }
  // Stone stair shaft walls rising through the ground floor to the upper slab.
  for (const x of [K.dunStairX0 - 0.42, K.dunStairX1 + 0.42]) {
    b.box('interior', 0.32, F2 - D + 0.2, 11.7, '#8d8577', x, (D + F2) / 2 - 0.05, (zTop + 0.3 + zBot - 0.35) / 2);
    b.box('interior', 0.44, 0.26, 11.8, '#a79d8b', x, G + 2.72, -16.55);
    b.box('interior', 0.44, 0.26, 11.8, '#a79d8b', x, G + 0.25, -16.55);
    addCollider(b.collision, x, (zTop + zBot) / 2 - 0.1, 0.18, 5.95, 'castle-wall', true, F2, D - 0.3);
  }
  // Header over the ground-floor stair doorway and the dungeon stair doorway.
  b.box('interior', 3.5, F2 - (G + 2.72), 0.36, '#a79d8b', cx, (G + 2.72 + F2) / 2, -10.86);
  b.box('interior', 3.9, 0.34, 0.5, '#6f675a', cx, G + 2.78, -10.9);
  b.box('interior', 0.36, 0.36, 0.9, GOLD, cx, G + 2.78, -10.9);
  // Torches at the doorway.
  for (const sx of [-1, 1]) {
    const x = cx + sx * 1.85;
    b.box('interior', 0.16, 0.7, 0.16, '#3b332a', x, G + 1.8, -10.66);
    b.box('glow', 0.22, 0.3, 0.22, '#ffb45e', x, G + 2.24, -10.66);
  }
  // Dungeon-bottom doorway posts/trim.
  for (const sx of [-1, 1]) {
    const x = cx + sx * 1.5;
    b.box('interior', 0.3, 2.5, 0.3, '#7a7264', x, D + 1.25, -22.1);
    b.box('interior', 0.42, 0.3, 0.42, '#8f8677', x, D + 2.56, -22.1);
    b.box('glow', 0.24, 0.32, 0.24, '#ff9c4a', x, D + 2.1, -22.3);
  }
  b.box('interior', 3.6, 0.34, 0.4, '#7a7264', cx, D + 2.6, -22.1);
}

// __ROOMS__

/* -------------------------------------------------------------------------- */
/*  Castle entry point                                                         */

export function buildCastle(batch, collision, rng) {
  batch.collision = collision;
  buildExterior(batch, rng);
  buildExteriorColliders(collision);
  buildFloors(batch, rng);
  buildGrandStair(batch);
  buildDungeonStair(batch);
  buildInteriorWalls(batch, collision);
  buildGroundRooms(batch, collision, rng);
  buildUpperRooms(batch, collision, rng);
  buildDungeon(batch, collision, rng);
}
