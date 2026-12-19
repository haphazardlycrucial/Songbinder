/**
 * KingdomUpper.js — upper floor of Crownmere Castle: landing, gallery, royal
 * library, royal solar, bedchamber and council chamber.
 */
import * as THREE from 'three';
import { KINGDOM as K } from './KingdomData.js';
import {
  addCollider,
  addBanner,
  addPortrait,
  addChandelier,
  fireplace,
  openDoorLeaf,
  stainedPanel,
  carpet,
} from './KingdomCastle.js';
import { armorStand, chair, smallCandelabra } from './KingdomRooms.js';
import { pick } from './KingdomGeo.js';

const { F2, inW, inD, ceilF2, upperSouth, ceilG } = K;
const GOLD = '#c9a44b';
const WOOD = '#6b4d31';
const DARKWOOD = '#46311f';
const IRON = '#3c3a38';

export function bookshelf(b, x, y, z, ry, w, h, rng, shelves = 4, tint = '#4a3120') {
  const c = b.child();
  const d = 0.52;
  c.box('interior', w - 0.08, h - 0.24, 0.08, tint, 0, h / 2, -d / 2 + 0.05);
  for (const sx of [-1, 1]) c.box('interior', 0.1, h, d, '#5c4029', sx * (w / 2 - 0.05), h / 2, 0);
  c.box('interior', w + 0.14, 0.16, d + 0.1, '#7a5a38', 0, h - 0.06, 0.02);
  c.box('interior', w + 0.12, 0.2, d + 0.1, '#5c4029', 0, 0.1, 0.02);
  c.box('interior', w + 0.24, 0.14, d + 0.16, '#8a653f', 0, h + 0.06, 0.02);
  c.ico('interior', 0.09, GOLD, 0, h + 0.19, d / 2 + 0.04);
  const palette = ['#7a2433', '#243a5e', '#3d5a45', '#8a6a3b', '#4a3a63', '#9a4632', '#2f5a63', '#6d5a3a', '#e0d8c6', '#5e2f3d', '#334e3a'];
  for (let s = 0; s <= shelves; s++) {
    const sy = 0.3 + s * ((h - 0.6) / shelves);
    if (s > 0) c.box('interior', w - 0.14, 0.06, d - 0.04, '#7a5a38', 0, sy, 0.02);
    if (s === shelves) break;
    const gap = (h - 0.6) / shelves;
    let cursor = -w / 2 + 0.16;
    while (cursor < w / 2 - 0.18) {
      const bw = 0.055 + rng() * 0.085;
      const bh = Math.min(gap - 0.14, 0.26 + rng() * 0.22);
      const col = pick(palette, rng);
      const lean = rng() < 0.08 ? 0.18 : 0;
      c.box('interior', bw, bh, 0.24, col, cursor + bw / 2 + (lean ? 0.04 : 0), sy + 0.03 + bh / 2, 0.06 + rng() * 0.04, { rz: lean });
      if (rng() < 0.3) c.box('interior', bw * 0.72, 0.035, 0.26, GOLD, cursor + bw / 2, sy + 0.03 + bh * 0.78, 0.065);
      cursor += bw + 0.014;
      if (rng() < 0.1) cursor += 0.08;
    }
    // Occasional ornament in the gap.
    if (s === 1) {
      c.cyl('interior', 0.07, 0.09, 0.22, 8, '#b08a3d', w / 2 - 0.32, sy + 0.18, 0.04);
      c.ico('interior', 0.09, '#56704d', w / 2 - 0.32, sy + 0.36, 0.04);
    }
  }
  b.addLocal(c, { x, y, z, ry });
}

function armchair(b, x, y, z, ry, color = '#2c3f76', frame = DARKWOOD, w = 1.05) {
  const c = b.child();
  c.box('interior', w, 0.3, 0.95, frame, 0, 0.2, 0);
  c.box('interior', w - 0.14, 0.26, 0.82, color, 0, 0.46, 0.03);
  c.box('interior', w, 1.15, 0.24, frame, 0, 0.85, -0.4);
  c.box('interior', w - 0.16, 0.9, 0.16, color, 0, 0.86, -0.27);
  for (const sx of [-1, 1]) {
    c.box('interior', 0.2, 0.72, 0.94, frame, sx * (w / 2 - 0.1), 0.55, 0.01);
    c.box('interior', 0.24, 0.1, 0.98, GOLD, sx * (w / 2 - 0.1), 0.94, 0.01);
    c.box('interior', 0.14, 0.12, 0.14, GOLD, sx * (w / 2 - 0.1), 0.04, 0.38);
    c.box('interior', 0.14, 0.12, 0.14, GOLD, sx * (w / 2 - 0.1), 0.04, -0.38);
    c.ico('interior', 0.1, GOLD, sx * (w / 2 - 0.03), 1.45, -0.4);
  }
  c.ico('interior', 0.11, GOLD, 0, 1.49, -0.4);
  // Buttoned cushion.
  c.ico('interior', 0.09, '#d7b55c', 0, 0.62, 0.22, { sy: 0.4 });
  b.addLocal(c, { x, y, z, ry });
}

function sofa(b, x, y, z, ry, color = '#2c3f76', frame = DARKWOOD, w = 2.5) {
  const c = b.child();
  c.box('interior', w, 0.3, 1.0, frame, 0, 0.2, 0);
  c.box('interior', w - 0.2, 0.28, 0.86, color, 0, 0.47, 0.03);
  c.box('interior', w, 1.2, 0.26, frame, 0, 0.9, -0.42);
  c.box('interior', w - 0.2, 0.94, 0.18, color, 0, 0.9, -0.28);
  c.box('interior', w - 0.3, 0.06, 0.6, '#d7b55c', 0, 0.62, 0.05);
  for (const sx of [-1, 1]) {
    c.box('interior', 0.22, 0.8, 1.0, frame, sx * (w / 2 - 0.11), 0.6, 0.01);
    c.box('interior', 0.26, 0.1, 1.04, GOLD, sx * (w / 2 - 0.11), 1.03, 0.01);
    c.box('interior', 0.14, 0.12, 0.14, GOLD, sx * (w / 2 - 0.1), 0.04, 0.4);
    c.box('interior', 0.14, 0.12, 0.14, GOLD, sx * (w / 2 - 0.1), 0.04, -0.4);
    c.ico('interior', 0.1, GOLD, sx * (w / 2 - 0.04), 1.55, -0.42);
    // scatter cushions
    c.ico('interior', 0.19, sx < 0 ? '#d7b55c' : '#6d2230', sx * (w / 2 - 0.42), 0.72, -0.1, { sy: 0.75, sz: 0.5 });
  }
  for (let i = -1; i <= 1; i++) {
    c.box('interior', 0.08, 1.0, 0.06, '#3a2a1b', i * (w / 3.2), 0.9, 0.25);
  }
  c.ico('interior', 0.12, GOLD, 0, 1.57, -0.42);
  b.addLocal(c, { x, y, z, ry });
}

function sideTable(b, collision, x, y, z, w = 0.7, d = 0.55, h = 0.62, items = true, bucket = 'interior') {
  b.box(bucket, w, 0.08, d, '#5a3c26', x, y + h, z);
  b.box(bucket, w - 0.1, 0.06, d - 0.1, GOLD, x, y + h - 0.05, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(bucket, 0.08, h, 0.08, DARKWOOD, x + sx * (w / 2 - 0.08), y + h / 2, z + sz * (d / 2 - 0.08));
  if (items) smallCandelabra(b, bucket, x, y + h + 0.04, z, 2);
  return h;
}

/* -------------------------------------------------------------------------- */
/*  Upper Landing and Gallery                                                  */

export function buildLandingAndGallery(b, collision, rng) {
  // Landing floor: pale chequered marble.
  const lz0 = -8.45, lz1 = -5.02;
  const cols = 16, rows = 2;
  const tw = (2 * inW) / cols, td = (lz1 - lz0) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const col = (i + j) % 2 ? '#d9d1c0' : '#a9a192';
      b.box('interior', tw + 0.01, 0.022, td + 0.01, col, -inW + tw * (i + 0.5), F2 + 0.012, lz0 + td * (j + 0.5));
    }
  }
  carpet(b, 'interior', -15.8, 15.8, -7.35, -6.1, F2 + 0.03, '#442a56', GOLD);
  // Gallery floor: flagstones and a long runner.
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 8; j++) {
      const gw = 6.0 / 2, gd = (-8.6 + 23.7) / 8;
      const col = (i + j) % 2 ? '#a59d8d' : '#948c7d';
      b.box('interior', gw + 0.01, 0.022, gd + 0.01, col, -3.0 + gw * (i + 0.5), F2 + 0.012, -23.7 + gd * (j + 0.5));
    }
  }
  carpet(b, 'interior', -0.85, 0.85, -23.6, -8.6, F2 + 0.032, '#5b2233', GOLD);
  // Gallery walls: portraits, banners and glowing sconces.
  for (const sx of [-1, 1]) {
    const wallX = sx * 3.0;
    const ry = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    for (let k = 0; k < 5; k++) {
      const z = -21.9 + k * 2.15;
      if (Math.abs(z + 15.0) < 1.4) continue;
      if (k % 2 === 0) addPortrait(b, 'interior', wallX, F2 + 2.75, z, ry, 0.95, 1.35, GOLD, k + (sx > 0 ? 2 : 0));
      else addBanner(b, 'interior', wallX, F2 + 2.85, z, ry, 0.95, 2.3, sx < 0 ? '#5b2233' : '#243a5e', GOLD, 1);
    }
    for (const z of [-22.6, -17.2, -12.8, -9.9]) {
      b.box('interior', 0.14, 0.5, 0.14, IRON, sx * 2.95, F2 + 2.2, z);
      b.box('glow', 0.22, 0.32, 0.22, '#ffd58a', sx * 2.9, F2 + 2.56, z);
    }
  }
  // Gallery end: stained window, plants and a bench.
  stainedPanel(b, 'interior', 0, F2 + 3.15, -23.62, 0, 1.9, 3.0, 1);
  for (const sx of [-1, 1]) {
    const x = sx * 1.75, z = -23.1;
    b.cyl('interior', 0.34, 0.26, 0.68, 10, '#8c5b3a', x, F2 + 0.34, z);
    b.cyl('interior', 0.4, 0.36, 0.12, 10, GOLD, x, F2 + 0.7, z);
    b.cyl('interior', 0.09, 0.13, 1.1, 6, '#6e5237', x, F2 + 1.3, z);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.box('interior', 0.22, 0.06, 1.05, '#5f7d4b', x + Math.sin(a) * 0.42, F2 + 1.95, z + Math.cos(a) * 0.42, { rx: 0.45, ry: a });
    }
    addCollider(collision, x, z, 0.4, 0.4, 'castle-prop', false, F2 + 1.8, F2 - 0.25);
  }
  b.box('interior', 0.6, 0.13, 2.0, '#5a3c26', -2.72, F2 + 0.46, -11.0);
  b.box('interior', 0.52, 0.11, 1.9, '#6d2b36', -2.72, F2 + 0.58, -11.0);
  b.box('interior', 0.12, 0.9, 2.0, '#4a3120', -2.98, F2 + 0.95, -11.0);
  addCollider(collision, -2.72, -11.0, 0.34, 1.05, 'castle-prop', false, F2 + 1.15, F2 - 0.25);
  // Landing chandeliers.
  for (const cx of [-12.2, 0, 12.2]) addChandelier(b, cx, ceilF2, -6.75, 1.05, 1.15, 2);
  // Landing north wall: portraits, console tables, benches (avoid the doors at x = ±10.5).
  const wallZ = -8.42;
  for (const x of [-16.2, -13.6, -7.3, -4.4, 4.4, 7.3, 13.6, 16.2]) {
    addPortrait(b, 'interior', x, F2 + 2.9, wallZ, 0, 1.0, 1.45, GOLD, Math.round(Math.abs(x)));
  }
  for (const sx of [-1, 1]) {
    // Console table with vase and candelabra.
    const x = sx * 14.1;
    b.box('interior', 2.3, 0.86, 0.5, '#5b3f28', x, F2 + 0.45, -8.15);
    b.box('interior', 2.45, 0.08, 0.62, '#e6dfcf', x, F2 + 0.92, -8.14);
    b.box('interior', 2.3, 0.08, 0.54, GOLD, x, F2 + 0.85, -8.15);
    b.cyl('interior', 0.12, 0.18, 0.36, 8, '#3f6a8c', x - 0.55, F2 + 1.14, -8.14);
    b.ico('interior', 0.2, '#5f7d4b', x - 0.55, F2 + 1.4, -8.14);
    for (let i = 0; i < 4; i++) b.ico('interior', 0.075, ['#d45a5a', '#e2b34c', '#e7d9c1', '#c980b0'][i], x - 0.55 + (i - 1.5) * 0.07, F2 + 1.58 + (i % 2) * 0.07, -8.14 + (i - 1.5) * 0.05);
    smallCandelabra(b, 'interior', x + 0.55, F2 + 0.96, -8.14, 2);
    b.box('interior', 0.34, 0.08, 0.24, '#2c4f7c', x + 0.05, F2 + 1.0, -8.12);
    addCollider(collision, x, -8.15, 1.24, 0.36, 'castle-prop', false, F2 + 1.1, F2 - 0.25);
    // Padded bench.
    const bx = sx * 6.0;
    b.box('interior', 2.5, 0.14, 0.55, '#5a3c26', bx, F2 + 0.42, -8.18);
    b.box('interior', 2.4, 0.13, 0.48, '#6d2230', bx, F2 + 0.55, -8.18);
    b.box('interior', 2.5, 0.95, 0.12, '#4a3120', bx, F2 + 0.9, -8.44);
    b.box('interior', 2.3, 0.55, 0.08, '#6d2230', bx, F2 + 0.95, -8.36);
    for (const ex of [-1.26, 1.26]) b.box('interior', 0.16, 1.15, 0.56, GOLD, bx + ex, F2 + 0.56, -8.18);
    addCollider(collision, bx, -8.18, 1.34, 0.32, 'castle-prop', false, F2 + 1.2, F2 - 0.25);
    // Stained panels on the end walls of the landing.
    stainedPanel(b, 'interior', sx * 18.82, F2 + 3.1, -6.75, sx < 0 ? Math.PI / 2 : -Math.PI / 2, 1.5, 2.9, sx < 0 ? 0 : 2);
  }
  // Urns and newel posts at the stair head.
  for (const sx of [-1, 1]) {
    b.box('interior', 0.46, 1.25, 0.46, '#5a3d25', sx * 2.72, F2 + 0.62, -5.12);
    b.box('interior', 0.56, 0.16, 0.56, GOLD, sx * 2.72, F2 + 1.26, -5.12);
    b.ico('interior', 0.22, GOLD, sx * 2.72, F2 + 1.52, -5.12);
  }
}

/* -------------------------------------------------------------------------- */
/*  Royal Library                                                              */

export function buildLibrary(b, collision, rng) {
  const x0 = -18.85, x1 = -3.1, z0 = -4.62, z1 = 11.8;
  // Oak plank floor.
  const strips = 11;
  const sw = (x1 - x0) / strips;
  for (let i = 0; i < strips; i++) {
    b.box('interior', sw + 0.01, 0.022, z1 - z0, ['#8a6238', '#7d5832', '#946a3d', '#83603a'][i % 4], x0 + sw * (i + 0.5), F2 + 0.012, (z0 + z1) / 2);
  }
  // Large reading rug.
  carpet(b, 'interior', -13.4, -7.2, 0.4, 9.6, F2 + 0.032, '#3d2a52', GOLD);
  b.box('interior', 5.4, 0.03, 8.4, '#5b2233', -10.3, F2 + 0.038, 5.0);
  b.box('interior', 4.8, 0.032, 7.8, '#442a56', -10.3, F2 + 0.042, 5.0);

  // Tall bookcases around the walls.
  const addShelf = (x, z, ry, w, h = 3.5, shelves = 5) => {
    bookshelf(b, x, F2, z, ry, w, h, rng, shelves);
    const alongX = Math.abs(Math.sin(ry)) < 0.5;
    if (alongX) addCollider(collision, x, z, w / 2 + 0.04, 0.34, 'castle-prop', false, F2 + h + 0.1, F2 - 0.25);
    else addCollider(collision, x, z, 0.34, w / 2 + 0.04, 'castle-prop', false, F2 + h + 0.1, F2 - 0.25);
  };
  // West wall (face +X): six bays.
  for (const z of [-2.55, 0.0, 2.55, 5.1, 7.65, 10.2]) addShelf(-18.55, z, Math.PI / 2, 2.32);
  // North wall (face +Z): door at x = -10.5.
  addShelf(-16.6, -4.32, 0, 2.5, 3.4, 4);
  addShelf(-13.7, -4.32, 0, 2.3, 3.4, 4);
  addShelf(-5.35, -4.32, 0, 2.5, 3.4, 4);
  // South wall (face -Z): fireplace in the middle.
  addShelf(-16.3, 11.5, Math.PI, 2.6, 3.4, 4);
  addShelf(-5.6, 11.5, Math.PI, 2.6, 3.4, 4);
  // Low bookcases under the north shelves' outside corners.
  addShelf(-17.2, 11.5, Math.PI, 1.0, 1.0, 1);

  // Rolling ladder leaning on the west shelves.
  for (const s of [-1, 1]) {
    b.box('interior', 0.09, 4.0, 0.09, '#b08a4d', -18.12 + s * 0.3, F2 + 2.0, 4.1, { rz: s * -0.14 });
  }
  for (let i = 0; i < 9; i++) {
    b.box('interior', 0.72, 0.07, 0.08, '#c49b57', -17.92, F2 + 0.4 + i * 0.42, 4.1);
  }
  b.box('interior', 1.0, 0.11, 0.1, '#c49b57', -17.95, F2 + 4.0, 4.1);

  // Fireplace on the south wall.
  const fp = b.child();
  fireplace(fp, 'interior', 2.9, 2.75, 0.66, '#c3b9a4', ceilF2 - F2 - 0.05, true);
  b.addLocal(fp, { x: -11.0, y: F2, z: 11.8, ry: Math.PI });
  addCollider(collision, -11.0, 11.42, 1.95, 0.6, 'castle-prop', false, F2 + 3.4, F2 - 0.25);
  addPortrait(b, 'interior', -11.0, F2 + 3.9, 11.28, Math.PI, 1.5, 0.68, GOLD, 1);

  // Two long reading tables with chairs, books and candles.
  const tables = [1.9, 6.9];
  for (const tz of tables) {
    const tx = -10.4, tw = 4.2, td = 1.3;
    b.box('interior', tw, 0.14, td, '#7a5534', tx, F2 + 0.92, tz);
    b.box('interior', tw + 0.14, 0.06, td + 0.14, '#5a3d24', tx, F2 + 1.01, tz);
    b.box('interior', tw - 0.2, 0.06, td - 0.2, GOLD, tx, F2 + 0.845, tz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('interior', 0.2, 0.9, 0.2, DARKWOOD, tx + sx * (tw / 2 - 0.35), F2 + 0.45, tz + sz * (td / 2 - 0.2));
    b.box('interior', tw - 0.4, 0.12, 0.16, DARKWOOD, tx, F2 + 0.22, tz);
    addCollider(collision, tx, tz, tw / 2 + 0.1, td / 2 + 0.1, 'castle-prop', false, F2 + 1.12, F2 - 0.25);
    // Open books, stacks, scrolls, inkwell.
    for (const [ox, oz, ry, col] of [[-1.25, 0.12, 0.15, '#2c4f7c'], [0.15, -0.16, -0.2, '#6d2b36'], [1.3, 0.1, 0.05, '#3d5a45']]) {
      const bc = b.child();
      bc.box('interior', 0.72, 0.035, 0.5, col, 0, 0.02, 0);
      bc.box('interior', 0.34, 0.04, 0.46, '#efe6d0', -0.18, 0.05, 0);
      bc.box('interior', 0.34, 0.04, 0.46, '#e3d8bf', 0.18, 0.05, 0);
      bc.box('interior', 0.28, 0.012, 0.03, '#6a5a44', 0, 0.075, 0);
      for (let l = 0; l < 4; l++) {
        bc.box('interior', 0.26, 0.012, 0.018, '#7a6a52', -0.18, 0.072, -0.16 + l * 0.1);
        bc.box('interior', 0.24, 0.012, 0.018, '#7a6a52', 0.18, 0.072, -0.16 + l * 0.1);
      }
      b.addLocal(bc, { x: tx + ox, y: F2 + 1.04, z: tz + oz, ry });
    }
    for (const [ox, oz, n] of [[-0.55, 0.3, 3], [0.85, -0.22, 2], [-1.75, -0.25, 2]]) {
      for (let i = 0; i < n; i++) b.box('interior', 0.44 - i * 0.03, 0.075, 0.32 - i * 0.02, ['#6d2b36', '#2c4f7c', '#8a6a3b', '#3d5a45'][i], tx + ox + i * 0.02, F2 + 1.08 + i * 0.08, tz + oz, { ry: 0.12 * i });
    }
    b.cyl('interior', 0.12, 0.09, 0.16, 8, '#2c2a28', tx + 0.55, F2 + 1.12, tz + 0.3);
    b.box('interior', 0.03, 0.3, 0.03, '#e9e1cf', tx + 0.58, F2 + 1.32, tz + 0.28, { rz: -0.3 });
    b.box('interior', 0.04, 0.12, 0.16, '#e9e1cf', tx + 0.64, F2 + 1.46, tz + 0.26, { rz: -0.45 });
    for (const cx of [-0.75, 0.75]) {
      b.cyl('interior', 0.075, 0.11, 0.05, 8, GOLD, tx + cx, F2 + 1.07, tz - 0.42);
      b.cyl('interior', 0.035, 0.045, 0.22, 6, '#f1e6cc', tx + cx, F2 + 1.2, tz - 0.42);
      b.box('glow', 0.09, 0.14, 0.09, '#ffdb8a', tx + cx, F2 + 1.4, tz - 0.42);
    }
    // Chairs on both sides and at the west end.
    for (const cx of [-1.35, 0, 1.35]) {
      chair(b, 'interior', tx + cx, F2, tz - 1.05, 0, '#5a3c26', '#2c4f7c', true);
      chair(b, 'interior', tx + cx, F2, tz + 1.05, Math.PI, '#5a3c26', '#3d2a52', true);
    }
  }
  // Globe on a stand between the tables and the shelves.
  b.cyl('interior', 0.34, 0.42, 0.1, 10, DARKWOOD, -7.0, F2 + 0.05, 4.4);
  b.cyl('interior', 0.07, 0.09, 0.85, 8, '#5a3d24', -7.0, F2 + 0.5, 4.4);
  b.sphere('interior', 0.42, '#3f6a8c', -7.0, F2 + 1.28, 4.4, {}, 12, 8);
  b.ico('interior', 0.26, '#6f8a4e', -6.88, F2 + 1.38, 4.52, { sy: 0.6, sz: 1.5 });
  b.ico('interior', 0.18, '#8a7a4a', -7.12, F2 + 1.2, 4.3, { sy: 0.5 });
  b.add('interior', new THREE.TorusGeometry(0.46, 0.035, 6, 16), GOLD, { x: -7.0, y: F2 + 1.28, z: 4.4, rx: 0.4, rz: 0.3 });
  addCollider(collision, -7.0, 4.4, 0.45, 0.45, 'castle-prop', false, F2 + 1.5, F2 - 0.25);

  // Armchairs by the fire.
  armchair(b, -12.65, F2, 10.0, Math.PI + 0.25, '#6d2230', DARKWOOD);
  armchair(b, -9.35, F2, 10.0, Math.PI - 0.25, '#2c3f76', DARKWOOD);
  sideTable(b, collision, -11.0, F2, 9.7, 0.75, 0.6, 0.56, true);
  addCollider(collision, -12.65, 10.0, 0.55, 0.55, 'castle-prop', false, F2 + 1.25, F2 - 0.25);
  addCollider(collision, -9.35, 10.0, 0.55, 0.55, 'castle-prop', false, F2 + 1.25, F2 - 0.25);
  addCollider(collision, -11.0, 9.7, 0.44, 0.34, 'castle-prop', false, F2 + 0.75, F2 - 0.25);

  // Chandeliers.
  addChandelier(b, -10.4, ceilF2, 1.9, 1.2, 1.25, 2);
  addChandelier(b, -10.4, ceilF2, 6.9, 1.2, 1.25, 2);
  addChandelier(b, -6.2, ceilF2, 10.2, 0.9, 1.2, 1);
  // Open door leaf folded into the room beside the landing door.
  openDoorLeaf(b, 'interior', -11.4, -4.99, 0, 0.9, 2.55, '#5a3d27', GOLD);
}

/* -------------------------------------------------------------------------- */
/*  Royal Solar                                                                */

export function buildSolar(b, collision, rng) {
  const x0 = 3.15, x1 = 18.82, z0 = -4.58, z1 = 11.82;
  const strips = 11;
  const sw = (x1 - x0) / strips;
  for (let i = 0; i < strips; i++) {
    b.box('interior', sw + 0.01, 0.022, z1 - z0, ['#946a3d', '#83603a', '#8a6238', '#7d5832'][i % 4], x0 + sw * (i + 0.5), F2 + 0.012, (z0 + z1) / 2);
  }
  // Large plush rug before the fire.
  carpet(b, 'interior', 6.2, 15.9, 5.6, 10.8, F2 + 0.03, '#243a5e', GOLD);
  b.box('interior', 8.8, 0.03, 4.3, '#2c3f76', 11.05, F2 + 0.036, 8.2);
  b.box('interior', 8.0, 0.032, 3.6, '#5b2233', 11.05, F2 + 0.04, 8.2);
  b.box('interior', 6.4, 0.034, 2.2, '#243a5e', 11.05, F2 + 0.044, 8.2);

  // Fireplace on the south wall.
  const fp = b.child();
  fireplace(fp, 'interior', 3.0, 2.8, 0.68, '#c8bda6', ceilF2 - F2 - 0.05, true);
  b.addLocal(fp, { x: 11.0, y: F2, z: 11.8, ry: Math.PI });
  addCollider(collision, 11.0, 11.42, 1.98, 0.6, 'castle-prop', false, F2 + 3.4, F2 - 0.25);

  // Sofas, armchairs and the tea table.
  sofa(b, 9.0, F2, 7.75, 0, '#2c3f76', DARKWOOD, 2.45);
  sofa(b, 13.0, F2, 7.75, 0, '#2c3f76', DARKWOOD, 2.45);
  addCollider(collision, 9.0, 7.75, 1.3, 0.58, 'castle-prop', false, F2 + 1.35, F2 - 0.25);
  addCollider(collision, 13.0, 7.75, 1.3, 0.58, 'castle-prop', false, F2 + 1.35, F2 - 0.25);
  armchair(b, 6.55, F2, 9.5, 0.5, '#6d2230', DARKWOOD);
  armchair(b, 15.45, F2, 9.5, -0.5, '#6d2230', DARKWOOD);
  addCollider(collision, 6.55, 9.5, 0.58, 0.58, 'castle-prop', false, F2 + 1.3, F2 - 0.25);
  addCollider(collision, 15.45, 9.5, 0.58, 0.58, 'castle-prop', false, F2 + 1.3, F2 - 0.25);
  // Low tea table.
  const ttx = 11.0, ttz = 9.35;
  b.box('interior', 2.3, 0.12, 1.05, '#5a3c26', ttx, F2 + 0.46, ttz);
  b.box('interior', 2.42, 0.05, 1.16, '#7a5534', ttx, F2 + 0.53, ttz);
  b.box('interior', 2.1, 0.04, 0.86, GOLD, ttx, F2 + 0.555, ttz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('interior', 0.12, 0.46, 0.12, DARKWOOD, ttx + sx * 0.95, F2 + 0.23, ttz + sz * 0.4);
  addCollider(collision, ttx, ttz, 1.25, 0.62, 'castle-prop', false, F2 + 0.7, F2 - 0.25);
  // Tea service: tray, pot, cups, saucers, cakes.
  b.box('interior', 1.1, 0.035, 0.62, '#b08a3d', ttx - 0.2, F2 + 0.6, ttz - 0.05);
  b.sphere('interior', 0.17, '#e8e0cf', ttx - 0.42, F2 + 0.78, ttz - 0.05, {}, 10, 7);
  b.cyl('interior', 0.07, 0.09, 0.12, 8, '#e8e0cf', ttx - 0.42, F2 + 0.96, ttz - 0.05);
  b.ico('interior', 0.055, GOLD, ttx - 0.42, F2 + 1.04, ttz - 0.05);
  b.cyl('interior', 0.035, 0.05, 0.2, 6, '#e8e0cf', ttx - 0.24, F2 + 0.82, ttz - 0.05, { rz: -0.9 });
  b.box('interior', 0.04, 0.16, 0.16, '#e8e0cf', ttx - 0.62, F2 + 0.8, ttz - 0.05);
  for (const [ox, oz] of [[0.15, 0.14], [0.48, -0.12], [0.2, -0.28]]) {
    b.cyl('interior', 0.13, 0.13, 0.025, 10, '#f1eadb', ttx + ox, F2 + 0.63, ttz + oz);
    b.cyl('interior', 0.075, 0.06, 0.1, 8, '#e8e0cf', ttx + ox, F2 + 0.7, ttz + oz);
  }
  b.cyl('interior', 0.24, 0.24, 0.05, 12, '#f1eadb', ttx + 0.78, F2 + 0.63, ttz + 0.16);
  for (const [ox, oz, col] of [[-0.08, 0, '#d9a95c'], [0.06, 0.08, '#c97a45'], [0.08, -0.08, '#e2b34c']]) {
    b.ico('interior', 0.1, col, ttx + 0.78 + ox, F2 + 0.72, ttz + 0.16 + oz, { sy: 0.6 });
  }
  sideTable(b, collision, 8.0, F2, 9.9, 0.62, 0.5, 0.6, true);
  addCollider(collision, 8.0, 9.9, 0.38, 0.32, 'castle-prop', false, F2 + 0.8, F2 - 0.25);
  sideTable(b, collision, 14.0, F2, 9.9, 0.62, 0.5, 0.6, true);
  addCollider(collision, 14.0, 9.9, 0.38, 0.32, 'castle-prop', false, F2 + 0.8, F2 - 0.25);

  // Stained-glass windows along the east wall with slim pilasters.
  for (let i = 0; i < 4; i++) {
    const z = -2.4 + i * 3.8;
    stainedPanel(b, 'interior', 18.8, F2 + 3.2, z, -Math.PI / 2, 1.55, 2.95, i);
    if (i < 3) {
      const pz = z + 1.9;
      b.box('interior', 0.26, ceilF2 - F2, 0.5, '#d4cab6', 18.62, (F2 + ceilF2) / 2, pz);
      b.box('interior', 0.34, 0.22, 0.62, GOLD, 18.6, F2 + 0.18, pz);
      b.box('interior', 0.34, 0.22, 0.62, GOLD, 18.6, ceilF2 - 0.2, pz);
    }
  }
  // Chaise under the eastern windows and an armchair by the west wall.
  sofa(b, 18.02, F2, 2.9, -Math.PI / 2, '#5b2233', DARKWOOD, 2.4);
  addCollider(collision, 18.0, 2.9, 0.62, 1.28, 'castle-prop', false, F2 + 1.35, F2 - 0.25);
  armchair(b, 4.45, F2, 2.6, Math.PI / 2, '#3d5a45', DARKWOOD);
  addCollider(collision, 4.45, 2.6, 0.58, 0.58, 'castle-prop', false, F2 + 1.3, F2 - 0.25);

  // Harp on a small carpeted dais in the south-west corner.
  b.cyl('interior', 1.15, 1.15, 0.12, 18, '#4a3120', 5.25, F2 + 0.06, 8.55);
  b.cyl('interior', 0.98, 0.98, 0.02, 18, '#6d2230', 5.25, F2 + 0.13, 8.55);
  const hc = b.child();
  hc.box('interior', 0.3, 1.0, 0.56, GOLD, -0.3, 0.5, 0, { rz: 0.22 });
  hc.box('interior', 0.34, 1.85, 0.36, '#9a703b', 0.02, 1.08, 0, { rz: -0.28 });
  hc.box('interior', 0.24, 0.34, 0.56, GOLD, 0.26, 1.95, 0, { rz: -0.58 });
  for (let i = 0; i < 8; i++) hc.box('interior', 0.022, 1.25, 0.022, '#f1e6cc', -0.02 + i * 0.055, 1.18, 0, { rz: -0.16 - i * 0.03 });
  b.addLocal(hc, { x: 5.3, y: F2 + 0.13, z: 8.7, ry: -0.35 });
  addCollider(collision, 5.3, 8.65, 0.62, 0.62, 'castle-prop', false, F2 + 2.3, F2 - 0.25);

  // Chess table near the north wall.
  const cx = 6.5, cz = -1.9;
  b.cyl('interior', 0.14, 0.22, 0.1, 10, DARKWOOD, cx, F2 + 0.05, cz);
  b.cyl('interior', 0.09, 0.12, 0.68, 9, DARKWOOD, cx, F2 + 0.42, cz);
  b.box('interior', 0.95, 0.09, 0.95, '#5a3c26', cx, F2 + 0.8, cz);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      b.box('interior', 0.185, 0.028, 0.185, (i + j) % 2 ? '#efe6d0' : '#3a2c22', cx - 0.28 + i * 0.187, F2 + 0.855, cz - 0.28 + j * 0.187);
    }
  }
  for (let i = 0; i < 6; i++) {
    const col = i < 3 ? '#efe6d0' : '#2c2620';
    const px = cx - 0.2 + (i % 3) * 0.28, pz = cz + (i < 3 ? 0.34 : -0.34);
    b.cyl('interior', 0.035, 0.05, 0.19, 6, col, px, F2 + 0.96, pz);
    b.ico('interior', 0.05, col, px, F2 + 1.08, pz);
  }
  chair(b, 'interior', cx - 0.86, F2, cz, Math.PI / 2, '#5a3c26', '#2c3f76', true);
  chair(b, 'interior', cx + 0.86, F2, cz, -Math.PI / 2, '#5a3c26', '#6d2230', true);
  addCollider(collision, cx, cz, 0.52, 0.52, 'castle-prop', false, F2 + 1.0, F2 - 0.25);
  addCollider(collision, cx - 0.86, cz, 0.32, 0.32, 'castle-prop', false, F2 + 1.1, F2 - 0.25);
  addCollider(collision, cx + 0.86, cz, 0.32, 0.32, 'castle-prop', false, F2 + 1.1, F2 - 0.25);

  // Writing desk against the north wall, east of the door.
  const dx = 15.3, dz = -4.28;
  b.box('interior', 2.6, 0.14, 0.72, '#7a5534', dx, F2 + 0.92, dz);
  b.box('interior', 2.72, 0.06, 0.82, '#5a3d24', dx, F2 + 1.0, dz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('interior', 0.16, 0.9, 0.16, DARKWOOD, dx + sx * 1.14, F2 + 0.45, dz + sz * 0.24);
  b.box('interior', 0.8, 0.5, 0.56, '#5a3c26', dx - 0.82, F2 + 0.66, dz);
  b.box('interior', 0.8, 0.02, 0.04, GOLD, dx - 0.82, F2 + 0.7, dz + 0.28);
  addCollider(collision, dx, dz + 0.05, 1.36, 0.46, 'castle-prop', false, F2 + 1.1, F2 - 0.25);
  chair(b, 'interior', dx, F2, dz + 0.95, Math.PI, '#5a3c26', '#6d2230', true);
  addCollider(collision, dx, dz + 0.95, 0.34, 0.34, 'castle-prop', false, F2 + 1.15, F2 - 0.25);
  // Desk clutter: letters, books, quill, candle, seal.
  b.box('interior', 0.62, 0.025, 0.44, '#efe6d0', dx + 0.3, F2 + 1.05, dz + 0.04, { ry: 0.12 });
  b.box('interior', 0.5, 0.02, 0.34, '#e3d8bf', dx + 0.42, F2 + 1.06, dz - 0.02, { ry: -0.2 });
  for (const [ox, i] of [[1.02, 0], [0.98, 1]]) b.box('interior', 0.42 - i * 0.03, 0.075, 0.32, ['#6d2b36', '#2c4f7c'][i], dx + ox - 0.2, F2 + 1.075 + i * 0.08, dz - 0.08, { ry: 0.1 });
  b.cyl('interior', 0.07, 0.09, 0.12, 8, '#2c2a28', dx - 0.1, F2 + 1.08, dz + 0.18);
  b.box('interior', 0.03, 0.32, 0.03, '#e9e1cf', dx - 0.07, F2 + 1.28, dz + 0.16, { rz: -0.35 });
  b.ico('interior', 0.06, '#b23f3f', dx + 0.62, F2 + 1.07, dz + 0.22);
  smallCandelabra(b, 'interior', dx - 0.35, F2 + 1.03, dz - 0.2, 2);
  addPortrait(b, 'interior', dx, F2 + 3.35, -4.59, 0, 1.4, 1.2, GOLD, 2);

  // Bookcases / display cabinets on the north wall west of the door.
  bookshelf(b, 4.95, F2, -4.33, 0, 2.2, 2.9, rng, 4, '#4a3120');
  addCollider(collision, 4.95, -4.33, 1.14, 0.34, 'castle-prop', false, F2 + 3.0, F2 - 0.25);
  bookshelf(b, 7.55, F2, -4.33, 0, 2.0, 2.4, rng, 3, '#3d2a20');
  addCollider(collision, 7.55, -4.33, 1.04, 0.34, 'castle-prop', false, F2 + 2.5, F2 - 0.25);

  // Potted plants in the corners.
  for (const [px, pz] of [[17.9, -3.55], [4.15, 11.15]]) {
    b.cyl('interior', 0.34, 0.26, 0.68, 10, '#8c5b3a', px, F2 + 0.34, pz);
    b.cyl('interior', 0.4, 0.36, 0.12, 10, GOLD, px, F2 + 0.7, pz);
    b.cyl('interior', 0.09, 0.13, 1.1, 6, '#6e5237', px, F2 + 1.3, pz);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.box('interior', 0.22, 0.06, 1.0, '#5f7d4b', px + Math.sin(a) * 0.4, F2 + 1.92, pz + Math.cos(a) * 0.4, { rx: 0.45, ry: a });
    }
    addCollider(collision, px, pz, 0.4, 0.4, 'castle-prop', false, F2 + 1.8, F2 - 0.25);
  }

  // Chandeliers and the folded-open door leaf.
  addChandelier(b, 8.2, ceilF2, 1.3, 1.05, 1.25, 2);
  addChandelier(b, 14.4, ceilF2, 3.9, 1.0, 1.25, 2);
  addChandelier(b, 11.0, ceilF2, 8.2, 0.9, 1.55, 1);
  openDoorLeaf(b, 'interior', 11.4, -4.53, 0, 0.9, 2.55, '#5a3d27', GOLD);
}

/* -------------------------------------------------------------------------- */
/*  Royal Bedchamber                                                           */

export function buildBedchamber(b, collision, rng) {
  const x0 = -18.82, x1 = -3.42, z0 = -23.72, z1 = -8.82;
  // Dark polished oak floor.
  const strips = 11;
  const sw = (x1 - x0) / strips;
  for (let i = 0; i < strips; i++) {
    b.box('interior', sw + 0.01, 0.022, z1 - z0, ['#6e4d30', '#7a5637', '#64452b', '#725034'][i % 4], x0 + sw * (i + 0.5), F2 + 0.012, (z0 + z1) / 2);
  }
  // Great carpet under the bed.
  carpet(b, 'interior', -17.3, -10.4, -20.6, -12.6, F2 + 0.03, '#5b2233', GOLD);
  b.box('interior', 5.4, 0.03, 6.2, '#6d2230', -13.85, F2 + 0.036, -16.6);
  b.box('interior', 4.8, 0.032, 5.6, '#442a56', -13.85, F2 + 0.04, -16.6);
  b.box('interior', 4.2, 0.034, 5.0, '#5b2233', -13.85, F2 + 0.044, -16.6);
  // Runner from the landing door.
  carpet(b, 'interior', -11.35, -9.65, -13.2, -8.85, F2 + 0.05, '#5b2233', GOLD);

  // Four-poster bed, head against the west wall, foot toward the room.
  const bz = -16.6;
  const headX = -18.28, footX = -14.86;
  const bx = (headX + footX) / 2;
  b.box('interior', 3.56, 0.46, 3.18, '#46311f', bx, F2 + 0.23, bz);
  b.box('interior', 3.62, 0.09, 3.24, GOLD, bx, F2 + 0.42, bz);
  b.box('interior', 3.42, 0.32, 3.0, '#efe7d6', bx + 0.02, F2 + 0.62, bz);
  // Blanket and gold-banded runner.
  b.box('interior', 2.55, 0.14, 3.04, '#6d2230', -15.62, F2 + 0.82, bz);
  b.box('interior', 0.34, 0.15, 3.06, '#d7b55c', -14.78, F2 + 0.825, bz);
  b.box('interior', 0.2, 0.155, 3.06, '#46245c', -15.05, F2 + 0.83, bz);
  for (const sz of [-1, 1]) b.box('interior', 2.6, 0.16, 0.08, '#d7b55c', -15.62, F2 + 0.82, bz + sz * 1.5);
  // Pillows.
  for (const [pz, w, col] of [[bz - 0.85, 1.0, '#f3ecdd'], [bz + 0.05, 1.3, '#f3ecdd'], [bz + 0.9, 1.0, '#e6d6b8']]) {
    b.box('interior', 0.72, 0.24, w, col, -17.75, F2 + 0.9, pz);
    b.box('interior', 0.74, 0.05, w * 0.96, GOLD, -17.75, F2 + 1.0, pz);
  }
  b.cyl('interior', 0.14, 0.14, 1.6, 10, '#d7b55c', -17.4, F2 + 0.95, bz, { rx: Math.PI / 2 });
  // Headboard with padded panel and crown.
  b.box('interior', 0.3, 2.55, 3.26, '#46311f', headX, F2 + 1.45, bz);
  b.box('interior', 0.14, 1.9, 2.5, '#6d2230', headX + 0.19, F2 + 1.5, bz);
  b.box('interior', 0.16, 0.14, 2.7, GOLD, headX + 0.2, F2 + 2.52, bz);
  b.box('interior', 0.16, 0.14, 2.7, GOLD, headX + 0.2, F2 + 0.5, bz);
  for (const sz of [-1.32, 1.32]) b.box('interior', 0.16, 2.1, 0.14, GOLD, headX + 0.2, F2 + 1.5, bz + sz);
  b.box('interior', 0.3, 0.34, 1.0, GOLD, headX + 0.1, F2 + 2.86, bz);
  b.ico('interior', 0.2, '#d7b55c', headX + 0.14, F2 + 2.95, bz);
  // Footboard.
  b.box('interior', 0.22, 1.05, 3.24, '#46311f', footX, F2 + 0.56, bz);
  b.box('interior', 0.24, 0.12, 3.3, GOLD, footX, F2 + 1.1, bz);
  // Four tall carved posts and the canopy.
  const postTop = F2 + 4.15;
  for (const px of [headX + 0.05, footX + 0.02]) {
    for (const sz of [-1, 1]) {
      const pz = bz + sz * 1.58;
      b.cyl('interior', 0.14, 0.17, 4.0, 8, '#3d2a1b', px, F2 + 2.05, pz);
      b.cyl('interior', 0.19, 0.19, 0.2, 8, GOLD, px, F2 + 0.22, pz);
      b.cyl('interior', 0.19, 0.19, 0.2, 8, GOLD, px, F2 + 3.86, pz);
      b.ico('interior', 0.24, '#d7b55c', px, postTop + 0.14, pz);
      b.cone('interior', 0.12, 0.34, 6, GOLD, px, postTop + 0.42, pz);
    }
  }
  // Canopy frame and valance.
  for (const px of [headX + 0.05, footX + 0.02]) {
    b.box('interior', 0.26, 0.3, 3.44, '#3d2a1b', px, postTop - 0.22, bz);
    b.box('interior', 0.28, 0.09, 3.5, GOLD, px, postTop - 0.06, bz);
  }
  for (const sz of [-1, 1]) {
    b.box('interior', 3.56, 0.3, 0.26, '#3d2a1b', bx, postTop - 0.22, bz + sz * 1.58);
    b.box('interior', 3.62, 0.09, 0.28, GOLD, bx, postTop - 0.06, bz + sz * 1.58);
  }
  b.box('interior', 3.4, 0.12, 3.3, '#5b2233', bx, postTop + 0.14, bz);
  b.box('interior', 3.0, 0.14, 2.9, '#6d2230', bx, postTop + 0.2, bz);
  for (const sz of [-1, 1]) {
    // Gathered drapes at head and foot corners.
    for (const px of [headX + 0.22, footX - 0.14]) {
      b.cyl('interior', 0.2, 0.32, 2.9, 8, sz < 0 ? '#6d2230' : '#5b2233', px, F2 + 2.42, bz + sz * 1.45);
      b.cyl('interior', 0.11, 0.22, 0.34, 8, GOLD, px, F2 + 2.3, bz + sz * 1.45);
    }
    // Valance swags along the canopy edge.
    b.cyl('interior', 0.22, 0.22, 2.9, 8, '#442a56', bx, postTop - 0.42, bz + sz * 1.5, { rz: Math.PI / 2 });
  }
  // Scalloped valance panels hanging from the canopy frame.
  for (const px of [headX + 0.05, footX + 0.02]) {
    for (let i = 0; i < 5; i++) {
      b.cone('interior', 0.26, 0.52, 6, i % 2 ? '#6d2230' : '#d7b55c', px + (px < bx ? 0.18 : -0.18), postTop - 0.68, bz - 1.28 + i * 0.64, { rx: Math.PI });
    }
  }
  addCollider(collision, bx - 0.05, bz, 1.98, 1.74, 'castle-prop', false, F2 + 4.3, F2 - 0.25);

  // Fireplace on the north wall.
  const fp = b.child();
  fireplace(fp, 'interior', 3.0, 2.75, 0.68, '#c8bda6', ceilF2 - F2 - 0.05, true);
  b.addLocal(fp, { x: -14.6, y: F2, z: -23.78, ry: 0 });
  addCollider(collision, -14.6, -23.4, 1.98, 0.6, 'castle-prop', false, F2 + 3.4, F2 - 0.25);

  // Armchairs facing each other before the fire, with a low table.
  armchair(b, -17.05, F2, -20.75, Math.PI / 2, '#5b2233', DARKWOOD);
  armchair(b, -12.15, F2, -20.75, -Math.PI / 2, '#35407f', DARKWOOD);
  addCollider(collision, -17.05, -20.75, 0.58, 0.58, 'castle-prop', false, F2 + 1.3, F2 - 0.25);
  addCollider(collision, -12.15, -20.75, 0.58, 0.58, 'castle-prop', false, F2 + 1.3, F2 - 0.25);
  const stx = -14.6, stz = -20.75;
  sideTable(b, collision, stx, F2, stz, 0.8, 0.62, 0.58, false);
  b.sphere('interior', 0.12, '#8f2f3c', stx - 0.14, F2 + 0.78, stz, {}, 8, 6);
  b.cyl('interior', 0.045, 0.06, 0.18, 7, '#8f2f3c', stx - 0.14, F2 + 0.95, stz);
  b.cyl('interior', 0.045, 0.035, 0.12, 7, GOLD, stx - 0.14, F2 + 1.08, stz);
  b.cyl('interior', 0.1, 0.08, 0.22, 8, '#d7b55c', stx + 0.18, F2 + 0.81, stz + 0.08);
  smallCandelabra(b, 'interior', stx + 0.02, F2 + 0.62, stz - 0.18, 2);
  addCollider(collision, stx, stz, 0.46, 0.38, 'castle-prop', false, F2 + 0.85, F2 - 0.25);

  // Vanity against the west wall, south of the bed.
  const vx = -18.45, vz = -11.75;
  b.box('interior', 0.58, 0.88, 1.9, '#5a3c26', vx, F2 + 0.45, vz);
  b.box('interior', 0.68, 0.08, 2.05, '#e6dfcf', vx, F2 + 0.9, vz);
  b.box('interior', 0.6, 0.08, 1.94, GOLD, vx, F2 + 0.83, vz);
  b.box('interior', 0.16, 1.95, 1.5, GOLD, -18.65, F2 + 2.05, vz);
  b.box('interior', 0.18, 1.7, 1.28, '#b9d1d8', -18.62, F2 + 2.05, vz);
  b.box('interior', 0.2, 0.05, 1.2, '#e8f1f2', -18.6, F2 + 2.3, vz, { rx: 0.4 });
  // Perfume bottles, jewelry casket and candle.
  for (const [oz, col, h] of [[-0.62, '#8f5b3d', 0.2], [-0.42, '#57738f', 0.16], [0.66, '#b08a3d', 0.22]]) {
    b.cyl('interior', 0.06, 0.08, h, 8, col, vx + 0.05, F2 + 0.94 + h / 2, vz + oz);
    b.ico('interior', 0.055, GOLD, vx + 0.05, F2 + 0.95 + h, vz + oz);
  }
  b.box('interior', 0.34, 0.18, 0.46, '#6d2b36', vx + 0.02, F2 + 1.03, vz + 0.24);
  b.box('interior', 0.36, 0.05, 0.48, GOLD, vx + 0.02, F2 + 1.13, vz + 0.24);
  smallCandelabra(b, 'interior', vx + 0.12, F2 + 0.94, vz - 0.78, 2);
  // Stool.
  b.cyl('interior', 0.26, 0.28, 0.12, 10, '#6d2230', vx + 0.82, F2 + 0.5, vz);
  b.cyl('interior', 0.06, 0.1, 0.44, 8, DARKWOOD, vx + 0.82, F2 + 0.22, vz);
  addCollider(collision, vx, vz, 0.48, 1.05, 'castle-prop', false, F2 + 1.1, F2 - 0.25);
  addCollider(collision, vx + 0.82, vz, 0.3, 0.3, 'castle-prop', false, F2 + 0.65, F2 - 0.25);

  // Glowing stained window with heavy curtains north of the bed.
  stainedPanel(b, 'interior', -18.8, F2 + 3.1, -21.7, Math.PI / 2, 1.35, 2.75, 2);
  for (const sz of [-1, 1]) {
    b.box('interior', 0.18, 3.2, 0.44, '#5b2233', -18.58, F2 + 2.85, -21.7 + sz * 0.98);
    b.box('interior', 0.2, 0.2, 0.5, GOLD, -18.57, F2 + 1.35, -21.7 + sz * 0.98);
  }
  b.box('interior', 0.2, 0.14, 2.5, GOLD, -18.58, F2 + 4.46, -21.7);

  // Armoire against the south wall.
  const ax = -5.65, az = -9.12;
  b.box('interior', 2.3, 3.05, 0.66, '#4a3120', ax, F2 + 1.6, az);
  b.box('interior', 2.5, 0.22, 0.78, '#7a5534', ax, F2 + 3.22, az);
  b.box('interior', 2.42, 0.3, 0.74, '#5a3c26', ax, F2 + 0.15, az);
  for (const sx of [-1, 1]) {
    b.box('interior', 0.92, 2.2, 0.08, '#6b4a2c', ax + sx * 0.52, F2 + 1.72, az - 0.35);
    b.box('interior', 0.8, 2.0, 0.06, '#7c5837', ax + sx * 0.52, F2 + 1.72, az - 0.4);
    b.ico('interior', 0.07, GOLD, ax + sx * 0.1, F2 + 1.7, az - 0.44);
  }
  b.box('interior', 1.1, 0.76, 0.1, '#5c4029', ax, F2 + 0.52, az - 0.35);
  b.box('interior', 0.8, 0.05, 0.1, GOLD, ax, F2 + 0.78, az - 0.41);
  addCollider(collision, ax, az, 1.25, 0.48, 'castle-prop', false, F2 + 3.35, F2 - 0.25);

  // Chest at the foot of the bed.
  const cx = -13.55, cz = -16.6;
  b.box('interior', 0.78, 0.62, 1.85, '#6b4226', cx, F2 + 0.31, cz);
  b.box('interior', 0.84, 0.14, 1.92, '#3a2c22', cx, F2 + 0.65, cz);
  for (const sz of [-0.72, 0.72]) b.box('interior', 0.8, 0.66, 0.12, GOLD, cx, F2 + 0.34, cz + sz);
  b.box('interior', 0.12, 0.22, 0.22, GOLD, cx + 0.41, F2 + 0.48, cz);
  addCollider(collision, cx, cz, 0.45, 1.0, 'castle-prop', false, F2 + 0.85, F2 - 0.25);

  // Small writing desk on the east wall, north of the gallery door.
  const dx = -3.95, dz = -20.0;
  b.box('interior', 0.66, 0.14, 1.9, '#7a5534', dx, F2 + 0.92, dz);
  b.box('interior', 0.76, 0.06, 2.02, '#5a3d24', dx, F2 + 1.0, dz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('interior', 0.16, 0.9, 0.16, DARKWOOD, dx + sx * 0.24, F2 + 0.45, dz + sz * 0.82);
  chair(b, 'interior', dx - 0.8, F2, dz, Math.PI / 2, '#5a3c26', '#5b2233', true);
  b.box('interior', 0.44, 0.03, 0.6, '#efe6d0', dx, F2 + 1.04, dz - 0.35, { ry: 0.1 });
  b.box('interior', 0.32, 0.08, 0.44, '#2c4f7c', dx, F2 + 1.08, dz + 0.3);
  smallCandelabra(b, 'interior', dx + 0.05, F2 + 1.03, dz + 0.72, 2);
  b.cyl('interior', 0.06, 0.075, 0.1, 8, '#2c2a28', dx - 0.02, F2 + 1.08, dz + 0.02);
  b.box('interior', 0.03, 0.3, 0.03, '#e9e1cf', dx - 0.04, F2 + 1.27, dz, { rz: 0.3 });
  addCollider(collision, dx, dz, 0.48, 1.05, 'castle-prop', false, F2 + 1.1, F2 - 0.25);
  addCollider(collision, dx - 0.8, dz, 0.34, 0.34, 'castle-prop', false, F2 + 1.15, F2 - 0.25);

  // Portraits and a potted plant.
  addPortrait(b, 'interior', -15.4, F2 + 3.3, -8.79, Math.PI, 1.25, 1.7, GOLD, 4);
  addPortrait(b, 'interior', -12.65, F2 + 3.3, -8.79, Math.PI, 1.25, 1.7, GOLD, 0);
  addPortrait(b, 'interior', -8.2, F2 + 3.5, -8.79, Math.PI, 1.15, 1.5, GOLD, 3);
  const px = -4.15, pz = -22.85;
  b.cyl('interior', 0.36, 0.28, 0.7, 10, '#8c5b3a', px, F2 + 0.35, pz);
  b.cyl('interior', 0.42, 0.38, 0.12, 10, GOLD, px, F2 + 0.72, pz);
  b.cyl('interior', 0.09, 0.13, 1.2, 6, '#6e5237', px, F2 + 1.35, pz);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.box('interior', 0.24, 0.06, 1.1, '#5f7d4b', px + Math.sin(a) * 0.44, F2 + 2.02, pz + Math.cos(a) * 0.44, { rx: 0.45, ry: a });
  }
  addCollider(collision, px, pz, 0.42, 0.42, 'castle-prop', false, F2 + 1.9, F2 - 0.25);

  // Chandelier over the room.
  addChandelier(b, -11.4, ceilF2, -16.3, 1.05, 1.25, 2);
  openDoorLeaf(b, 'interior', -9.6, -8.78, Math.PI, 0.9, 2.55, '#5a3d27', GOLD);
}

/* -------------------------------------------------------------------------- */
/*  Council Chamber                                                            */

export function buildCouncil(b, collision, rng) {
  const x0 = 3.42, x1 = 18.82, z0 = -23.72, z1 = -8.8;
  const strips = 11;
  const sw = (x1 - x0) / strips;
  for (let i = 0; i < strips; i++) {
    b.box('interior', sw + 0.01, 0.022, z1 - z0, ['#6e4d30', '#7a5637', '#64452b', '#725034'][i % 4], x0 + sw * (i + 0.5), F2 + 0.012, (z0 + z1) / 2);
  }
  // Great green council rug with gold borders.
  carpet(b, 'interior', 5.1, 16.9, -19.9, -12.1, F2 + 0.03, '#3f5a45', GOLD);
  b.box('interior', 10.6, 0.03, 6.8, '#2f4a38', 11.0, F2 + 0.036, -16.0);
  b.box('interior', 9.4, 0.032, 5.6, '#466350', 11.0, F2 + 0.04, -16.0);
  b.box('interior', 7.6, 0.035, 3.8, '#2f4a38', 11.0, F2 + 0.044, -16.0);

  // Fireplace on the north wall.
  const fp = b.child();
  fireplace(fp, 'interior', 3.2, 2.85, 0.7, '#b9af9b', ceilF2 - F2 - 0.05, true);
  b.addLocal(fp, { x: 11.0, y: F2, z: -23.78, ry: 0 });
  addCollider(collision, 11.0, -23.38, 2.08, 0.62, 'castle-prop', false, F2 + 3.4, F2 - 0.25);
  // Banners flanking the fireplace.
  addBanner(b, 'interior', 6.8, F2 + 3.3, -23.68, 0, 1.3, 2.9, '#5b2233', GOLD, 1);
  addBanner(b, 'interior', 15.2, F2 + 3.3, -23.68, 0, 1.3, 2.9, '#243a5e', GOLD, 1);

  // The long council table.
  const tx = 11.0, tz = -16.0;
  b.box('interior', 8.4, 0.16, 2.5, '#5a3c26', tx, F2 + 0.94, tz);
  b.box('interior', 8.56, 0.07, 2.66, '#46311f', tx, F2 + 1.02, tz);
  b.box('interior', 7.8, 0.03, 1.9, '#3f5a45', tx, F2 + 1.07, tz);
  for (const sz of [-1, 1]) b.box('interior', 8.2, 0.035, 0.1, GOLD, tx, F2 + 1.072, tz + sz * 1.06);
  for (const sx of [-1, 1]) b.box('interior', 0.1, 0.035, 2.2, GOLD, tx + sx * 4.05, F2 + 1.072, tz);
  // Pedestal legs.
  for (const sx of [-1, 1]) {
    b.box('interior', 0.5, 0.9, 1.2, '#46311f', tx + sx * 2.9, F2 + 0.45, tz);
    b.box('interior', 1.1, 0.2, 1.8, '#3d2a1b', tx + sx * 2.9, F2 + 0.1, tz);
    b.box('interior', 0.64, 0.1, 1.34, GOLD, tx + sx * 2.9, F2 + 0.72, tz);
  }
  addCollider(collision, tx, tz, 4.32, 1.36, 'castle-prop', false, F2 + 1.15, F2 - 0.25);
  // Map, papers, scrolls, goblets, markers.
  b.box('interior', 2.5, 0.025, 1.25, '#d9c7a3', tx - 1.0, F2 + 1.1, tz + 0.05, { ry: 0.03 });
  b.box('interior', 0.8, 0.028, 1.0, '#c3ad84', tx - 1.9, F2 + 1.103, tz + 0.05);
  b.box('interior', 0.42, 0.03, 0.34, '#7a8f62', tx - 1.35, F2 + 1.107, tz + 0.22, { ry: 0.2 });
  b.box('interior', 0.55, 0.03, 0.25, '#8ea3b8', tx - 0.55, F2 + 1.107, tz - 0.2, { ry: -0.3 });
  b.box('interior', 0.3, 0.032, 0.24, '#a8524a', tx - 1.72, F2 + 1.108, tz - 0.2, { ry: 0.5 });
  for (const [mx, mz, col] of [[-1.35, 0.05, '#8f1f2d'], [-0.75, 0.15, '#243a5e'], [-0.95, -0.25, '#d7b55c']]) {
    b.cyl('interior', 0.02, 0.02, 0.34, 5, '#e9e1cf', tx + mx, F2 + 1.27, tz + mz);
    b.box('interior', 0.2, 0.14, 0.035, col, tx + mx + 0.1, F2 + 1.42, tz + mz);
  }
  for (const [ox, oz, n] of [[1.3, 0.3, 3], [2.1, -0.25, 2], [3.2, 0.2, 2]]) {
    for (let i = 0; i < n; i++) b.box('interior', 0.46 - i * 0.03, 0.075, 0.34, ['#5b2233', '#243a5e', '#7a5534', '#3d5a45'][i], tx + ox + i * 0.02, F2 + 1.13 + i * 0.08, tz + oz, { ry: 0.15 * i });
  }
  for (const [ox, oz] of [[1.65, 0.1], [2.4, 0.45]]) {
    b.cyl('interior', 0.12, 0.12, 0.48, 8, '#e3d5b8', tx + ox, F2 + 1.12, tz + oz, { rz: Math.PI / 2, ry: 0.4 });
    b.cyl('interior', 0.13, 0.13, 0.06, 8, GOLD, tx + ox + 0.1, F2 + 1.12, tz + oz + 0.22, { rz: Math.PI / 2, ry: 0.4 });
  }
  for (const [ox, oz] of [[-2.9, 0.32], [0.2, -0.35], [2.8, 0.3]]) {
    b.cyl('interior', 0.075, 0.06, 0.15, 8, GOLD, tx + ox, F2 + 1.17, tz + oz);
    b.cyl('interior', 0.05, 0.06, 0.06, 8, '#8f2f3c', tx + ox, F2 + 1.25, tz + oz);
  }
  // Candelabras on the table.
  smallCandelabra(b, 'interior', tx - 0.1, F2 + 1.08, tz - 0.45, 5);
  smallCandelabra(b, 'interior', tx + 2.0, F2 + 1.08, tz - 0.4, 5);
  smallCandelabra(b, 'interior', tx - 2.2, F2 + 1.08, tz - 0.42, 3);

  // Chairs: four a side, plus the two heads.
  for (const cx of [7.75, 9.65, 11.55, 13.45]) {
    chair(b, 'interior', cx, F2, tz - 1.68, 0, '#4a3120', '#3f5a45', true);
    chair(b, 'interior', cx, F2, tz + 1.68, Math.PI, '#4a3120', '#3f5a45', true);
  }
  chair(b, 'interior', tx - 4.95, F2, tz, Math.PI / 2, '#4a3120', '#3f5a45', true);
  chair(b, 'interior', tx + 4.95, F2, tz, -Math.PI / 2, '#4a3120', '#6d2230', true);
  for (const cx of [7.75, 9.65, 11.55, 13.45]) {
    addCollider(collision, cx, tz - 1.68, 0.32, 0.32, 'castle-prop', false, F2 + 1.3, F2 - 0.25);
    addCollider(collision, cx, tz + 1.68, 0.32, 0.32, 'castle-prop', false, F2 + 1.3, F2 - 0.25);
  }
  addCollider(collision, tx - 4.95, tz, 0.34, 0.34, 'castle-prop', false, F2 + 1.5, F2 - 0.25);
  addCollider(collision, tx + 4.95, tz, 0.34, 0.34, 'castle-prop', false, F2 + 1.5, F2 - 0.25);

  // Credenzas on the south wall, flanking the door.
  for (const cx of [5.75, 15.35]) {
    const cz = -9.12;
    b.box('interior', 2.6, 0.95, 0.6, '#5a3c26', cx, F2 + 0.48, cz);
    b.box('interior', 2.76, 0.08, 0.7, '#7a5534', cx, F2 + 0.98, cz);
    b.box('interior', 2.5, 0.08, 0.64, GOLD, cx, F2 + 0.9, cz);
    b.box('interior', 2.4, 0.72, 0.07, '#6b4a2c', cx, F2 + 0.5, cz - 0.34);
    for (const sx of [-0.6, 0.6]) b.ico('interior', 0.06, GOLD, cx + sx, F2 + 0.55, cz - 0.39);
    // Decanter, goblets and ledgers.
    b.sphere('interior', 0.14, '#4a6b52', cx - 0.8, F2 + 1.17, cz);
    b.cyl('interior', 0.05, 0.07, 0.16, 8, '#4a6b52', cx - 0.8, F2 + 1.34, cz);
    for (const [ox, oz] of [[-0.45, 0.08], [-0.22, -0.05], [0.05, 0.1]]) {
      b.cyl('interior', 0.07, 0.055, 0.14, 8, GOLD, cx + ox, F2 + 1.13, cz + oz);
      b.cyl('interior', 0.045, 0.06, 0.05, 8, '#8f2f3c', cx + ox, F2 + 1.23, cz + oz);
    }
    for (let i = 0; i < 3; i++) b.box('interior', 0.62 - i * 0.04, 0.08, 0.46, ['#5b2233', '#243a5e', '#3d5a45'][i], cx + 0.75, F2 + 1.06 + i * 0.085, cz - 0.02, { ry: 0.08 * i });
    smallCandelabra(b, 'interior', cx + 0.35, F2 + 1.02, cz - 0.15, 2);
    addCollider(collision, cx, cz, 1.38, 0.4, 'castle-prop', false, F2 + 1.15, F2 - 0.25);
    addPortrait(b, 'interior', cx, F2 + 3.3, -8.79, Math.PI, 1.3, 1.6, GOLD, Math.round(cx) % 5);
  }

  // Stained-glass panels on the east wall, banners on the west partition.
  for (let i = 0; i < 2; i++) {
    stainedPanel(b, 'interior', 18.8, F2 + 3.2, -19.4 + i * 6.4, -Math.PI / 2, 1.6, 2.9, i + 1);
  }
  addBanner(b, 'interior', 3.44, F2 + 3.3, -19.0, Math.PI / 2, 1.15, 2.8, '#3f5a45', GOLD, 1);
  addBanner(b, 'interior', 3.44, F2 + 3.3, -13.0, Math.PI / 2, 1.15, 2.8, '#5b2233', GOLD, 1);

  // Standing globe and a tall floor candelabrum.
  b.cyl('interior', 0.32, 0.4, 0.1, 10, DARKWOOD, 4.9, F2 + 0.05, -21.7);
  b.cyl('interior', 0.07, 0.09, 0.85, 8, '#5a3d24', 4.9, F2 + 0.5, -21.7);
  b.sphere('interior', 0.4, '#3f6a8c', 4.9, F2 + 1.28, -21.7, {}, 12, 8);
  b.ico('interior', 0.24, '#6f8a4e', 5.02, F2 + 1.37, -21.58, { sy: 0.6, sz: 1.5 });
  b.ico('interior', 0.17, '#8a7a4a', 4.76, F2 + 1.2, -21.82, { sy: 0.5 });
  addCollider(collision, 4.9, -21.7, 0.42, 0.42, 'castle-prop', false, F2 + 1.5, F2 - 0.25);
  b.cyl('interior', 0.28, 0.38, 0.1, 10, IRON, 17.95, F2 + 0.05, -22.8);
  b.cyl('interior', 0.06, 0.08, 1.85, 8, IRON, 17.95, F2 + 1.0, -22.8);
  b.box('interior', 1.15, 0.08, 0.09, IRON, 17.95, F2 + 1.92, -22.8);
  for (const ox of [-0.5, -0.25, 0, 0.25, 0.5]) {
    const hh = ox === 0 ? 0.4 : 0.28;
    b.cyl('interior', 0.03, 0.035, hh, 5, '#f1e6cc', 17.95 + ox, F2 + 1.96 + hh / 2, -22.8);
    b.box('glow', 0.085, 0.14, 0.085, '#ffdb8a', 17.95 + ox, F2 + 2.02 + hh, -22.8);
  }
  addCollider(collision, 17.95, -22.8, 0.36, 0.36, 'castle-prop', false, F2 + 2.3, F2 - 0.25);

  // Chandelier over the table.
  addChandelier(b, tx, ceilF2, tz, 1.45, 1.3, 2);
  // Open door leaf folded into the room.
  openDoorLeaf(b, 'interior', 9.6, -8.78, 0, 0.9, 2.55, '#5a3d27', GOLD);
}

export function buildUpperRooms(b, collision, rng) {
  buildLandingAndGallery(b, collision, rng);
  buildLibrary(b, collision, rng);
  buildSolar(b, collision, rng);
  buildBedchamber(b, collision, rng);
  buildCouncil(b, collision, rng);
}
