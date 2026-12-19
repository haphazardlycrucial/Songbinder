/**
 * KingdomRooms.js — ground floor of Crownmere Castle: interior walls, the
 * grand foyer, kitchen, ballroom, throne room, north hall, treasure vault and
 * guard room. Furniture is batched geometry; colliders line up with it.
 */
import { KINGDOM as K, THRONES } from './KingdomData.js';
import {
  addCollider,
  addBanner,
  addPortrait,
  addChandelier,
  fireplace,
  wallRun,
  openDoorLeaf,
  stainedPanel,
  carpet,
} from './KingdomCastle.js';

const { G, F2, inW, inD, halfW, halfD, ceilG, ceilF2, wallT } = K;
const T = 0.45;
const WALL = '#cfc6b3';
const GOLD = '#c9a44b';
const WOOD = '#6b4d31';
const DARKWOOD = '#46311f';
const IRON = '#3c3a38';

export function armorStand(b, x, y, z, ry, accent = '#6d2b36') {
  const c = b.child();
  c.box('interior', 0.85, 0.16, 0.85, '#7f7563', 0, 0.08, 0);
  c.box('interior', 0.6, 0.16, 0.6, '#9a917f', 0, 0.24, 0);
  for (const sx of [-1, 1]) {
    c.cyl('interior', 0.1, 0.12, 0.7, 8, '#9da2a8', sx * 0.17, 0.65, 0);
    c.box('interior', 0.22, 0.18, 0.4, '#8d9399', sx * 0.17, 0.34, 0.06);
    c.box('interior', 0.24, 0.52, 0.34, '#8d9399', sx * 0.34, 1.28, 0);
    c.ico('interior', 0.2, '#b7bcc2', sx * 0.38, 1.55, 0);
  }
  c.box('interior', 0.66, 0.72, 0.4, '#a9aeb4', 0, 1.22, 0);
  c.box('interior', 0.5, 0.34, 0.44, '#b8bdc3', 0, 1.36, 0.02);
  c.box('interior', 0.5, 0.14, 0.46, GOLD, 0, 0.88, 0.01);
  c.box('interior', 0.14, 1.15, 0.14, accent, 0, 1.28, 0.25);
  c.cyl('interior', 0.2, 0.24, 0.3, 8, '#aeb3b8', 0, 1.7, 0);
  c.sphere('interior', 0.26, '#c2c7cc', 0, 1.98, 0, {}, 10, 8);
  c.box('interior', 0.34, 0.26, 0.12, '#5a6066', 0, 1.97, 0.2);
  c.box('interior', 0.12, 0.64, 0.52, accent, 0, 2.38, -0.04);
  c.box('interior', 0.14, 0.5, 0.16, accent, 0, 2.25, -0.3, { rx: 0.5 });
  // Halberd.
  c.cyl('interior', 0.045, 0.055, 2.7, 6, '#5e4a32', 0.58, 1.45, 0.05);
  c.box('interior', 0.36, 0.44, 0.08, '#c3c8cd', 0.69, 2.78, 0.05);
  c.box('interior', 0.24, 0.14, 0.1, GOLD, 0.62, 2.52, 0.05);
  b.addLocal(c, { x, y, z, ry });
}

export function roundTable(b, bucket, x, y, z, r, h, cloth, topColor = null) {
  b.cyl(bucket, 0.16, 0.28, 0.16, 10, DARKWOOD, x, y + 0.08, z);
  b.cyl(bucket, 0.11, 0.14, h - 0.2, 10, DARKWOOD, x, y + (h - 0.2) / 2 + 0.1, z);
  b.cyl(bucket, r, r, 0.14, 16, cloth, x, y + h - 0.05, z);
  b.cyl(bucket, r + 0.14, r + 0.14, 0.055, 16, topColor ?? cloth, x, y + h - 0.12, z);
  // Cloth skirt (a shallow cone).
  b.cyl(bucket, r - 0.05, r + 0.1, 0.42, 16, cloth, x, y + h - 0.38, z);
}

export function chair(b, bucket, x, y, z, ry, color = DARKWOOD, cushion = '#6d2b36', tall = false) {
  const c = b.child();
  c.box(bucket, 0.52, 0.09, 0.5, color, 0, 0.46, 0);
  c.box(bucket, 0.42, 0.08, 0.42, cushion, 0, 0.53, 0.01);
  c.box(bucket, 0.52, tall ? 1.15 : 0.8, 0.09, color, 0, tall ? 0.98 : 0.8, -0.22);
  c.box(bucket, 0.36, tall ? 0.7 : 0.44, 0.06, cushion, 0, tall ? 1.03 : 0.86, -0.17);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    c.box(bucket, 0.075, 0.45, 0.075, color, sx * 0.21, 0.225, sz * 0.2);
  }
  if (tall) {
    c.ico(bucket, 0.09, GOLD, 0, 1.63, -0.22);
    c.ico(bucket, 0.09, GOLD, -0.24, 1.56, -0.22);
    c.ico(bucket, 0.09, GOLD, 0.24, 1.56, -0.22);
  }
  b.addLocal(c, { x, y, z, ry });
}

export function smallCandelabra(b, bucket, x, y, z, candles = 3, lit = true) {
  b.cyl(bucket, 0.1, 0.24, 0.12, 8, GOLD, x, y + 0.06, z);
  b.cyl(bucket, 0.045, 0.065, 0.85, 6, GOLD, x, y + 0.48, z);
  b.box(bucket, candles * 0.16 + 0.1, 0.08, 0.09, GOLD, x, y + 0.92, z);
  for (let i = 0; i < candles; i++) {
    const off = (i - (candles - 1) / 2) * 0.17;
    b.cyl(bucket, 0.03, 0.035, 0.28, 5, '#f1e6cc', x + off, y + 1.1, z);
    if (lit) b.box('glow', 0.085, 0.14, 0.085, '#ffdb8a', x + off, y + 1.31, z);
  }
}

/* -------------------------------------------------------------------------- */
/*  Interior walls                                                             */

export function buildInteriorWalls(b, collision) {
  const colTopG = F2 - 0.05;
  const topG = F2;
  const topU = ceilF2;
  // ---- Ground floor ----
  wallRun(b, collision, {
    axis: 'x', fixed: 15.3, from: -inW, to: inW, floorY: G, topY: topG,
    doors: [
      { c: -10, w: 2.6, h: 3.1 },
      { c: 0, w: 4.4, h: 4.15 },
      { c: 10, w: 2.6, h: 3.1 },
      { c: 15, w: 1.4, h: 2.5 },
    ],
  });
  wallRun(b, collision, {
    axis: 'z', fixed: 11.2, from: 15.3, to: inD, floorY: G, topY: topG,
    doors: [{ c: 19.2, w: 1.5, h: 2.5 }],
  });
  wallRun(b, collision, { axis: 'z', fixed: -3.2, from: -5.0, to: 15.3, floorY: G, topY: topG });
  wallRun(b, collision, { axis: 'z', fixed: 3.2, from: -5.0, to: 15.3, floorY: G, topY: topG });
  wallRun(b, collision, {
    axis: 'x', fixed: -4.8, from: -inW, to: -3.2, floorY: G, topY: topG,
    doors: [{ c: -6.5, w: 2.0, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'x', fixed: -4.8, from: 3.2, to: inW, floorY: G, topY: topG,
    doors: [{ c: 6.5, w: 2.0, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'z', fixed: -9.8, from: -inD, to: -4.8, floorY: G, topY: topG,
    doors: [{ c: -14.5, w: 1.7, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'z', fixed: 9.8, from: -inD, to: -4.8, floorY: G, topY: topG,
    doors: [{ c: -8.5, w: 1.6, h: 2.6 }],
  });

  // ---- Upper floor ----
  wallRun(b, collision, {
    axis: 'x', fixed: -4.82, from: -inW, to: -3.05, floorY: F2, topY: topU, thickness: 0.36,
    doors: [{ c: -10.5, w: 1.8, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'x', fixed: -4.82, from: 3.05, to: inW, floorY: F2, topY: topU, thickness: 0.36,
    doors: [{ c: 10.5, w: 1.8, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'x', fixed: -8.6, from: -inW, to: -3.2, floorY: F2, topY: topU, thickness: 0.36,
    doors: [{ c: -10.5, w: 1.8, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'x', fixed: -8.6, from: 3.2, to: inW, floorY: F2, topY: topU, thickness: 0.36,
    doors: [{ c: 10.5, w: 1.8, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'z', fixed: -3.2, from: -inD, to: -8.6, floorY: F2, topY: topU, thickness: 0.36,
    doors: [{ c: -15.0, w: 1.6, h: 2.6 }],
  });
  wallRun(b, collision, {
    axis: 'z', fixed: 3.2, from: -inD, to: -8.6, floorY: F2, topY: topU, thickness: 0.36,
    doors: [{ c: -15.0, w: 1.6, h: 2.6 }],
  });
  wallRun(b, collision, { axis: 'z', fixed: -3.05, from: -5.0, to: 12.0, floorY: F2, topY: topU, thickness: 0.34 });
  wallRun(b, collision, { axis: 'z', fixed: 3.05, from: -5.0, to: 12.0, floorY: F2, topY: topU, thickness: 0.34 });
  wallRun(b, collision, { axis: 'x', fixed: 12.0, from: -inW, to: -3.05, floorY: F2, topY: topU, thickness: 0.36 });
  wallRun(b, collision, { axis: 'x', fixed: 12.0, from: 3.05, to: inW, floorY: F2, topY: topU, thickness: 0.36 });

  // Open leaves for the grand ground-floor doors, folded into their rooms.
  openDoorLeaf(b, 'interior', -11.3, 15.02, 0, 1.25, 3.0);
  openDoorLeaf(b, 'interior', -8.7, 15.02, Math.PI, 1.25, 3.0);
  openDoorLeaf(b, 'interior', 8.7, 15.02, 0, 1.25, 3.0);
  openDoorLeaf(b, 'interior', 11.3, 15.02, Math.PI, 1.25, 3.0);
  // Stair-hall sconces.
  for (const sx of [-1, 1]) {
    for (const z of [8.0, 12.5]) {
      b.box('interior', 0.14, 0.5, 0.14, IRON, sx * 2.92, G + 2.0, z);
      b.box('glow', 0.22, 0.32, 0.22, '#ffd58a', sx * 2.86, G + 2.36, z);
    }
  }
  // Collision guard for the stairwell void edges above ground height.
  addCollider(collision, -2.95, 9.0, 0.14, 3.1, 'castle-rail', false, F2 + 1.2, G + 2.3);
  addCollider(collision, 2.95, 9.0, 0.14, 3.1, 'castle-rail', false, F2 + 1.2, G + 2.3);
  // Balustrade along the open stairwell at z = 12 (south edge, upper slab).
  for (let i = 0; i < 7; i++) {
    const x = -2.55 + i * 0.85;
    b.box('interior', 0.14, 1.05, 0.14, '#d5cbb6', x, F2 + 0.52, 12.05);
    b.box('interior', 0.2, 0.12, 0.2, GOLD, x, F2 + 1.05, 12.05);
  }
  b.box('interior', 5.3, 0.16, 0.24, '#5a3d25', 0, F2 + 1.16, 12.05);
  addCollider(collision, 0, 12.05, 2.75, 0.16, 'castle-rail', false, F2 + 1.3, F2 - 0.3);
}

/* -------------------------------------------------------------------------- */
/*  Grand Foyer                                                                */

export function buildFoyer(b, collision, rng) {
  const x0 = -11.2, x1 = 11.2, z0 = 15.3, z1 = 23.8;
  // Chequered marble tiles.
  const cols = 10, rows = 4;
  const tw = (x1 - x0) / cols, td = (z1 - z0) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const col = (i + j) % 2 ? '#d9d1c0' : '#9b9486';
      b.box('interior', tw + 0.01, 0.022, td + 0.01, col, x0 + tw * (i + 0.5), G + 0.012, z0 + td * (j + 0.5));
    }
  }
  // Crimson runner from the doors to the stairs, with a cross runner.
  carpet(b, 'interior', -1.15, 1.15, 15.3, 23.86, G + 0.03, '#6d2230', GOLD);
  carpet(b, 'interior', -9.6, 9.6, 18.7, 19.9, G + 0.03, '#7a1f2d', GOLD);
  // Columns.
  for (const sx of [-1, 1]) {
    for (const z of [17.5, 21.6]) {
      const x = sx * 8.5;
      b.box('interior', 1.05, 0.34, 1.05, '#b7ad99', x, G + 0.17, z);
      b.cyl('interior', 0.38, 0.42, F2 - G - 0.9, 12, '#e2dac8', x, (G + F2) / 2 - 0.1, z);
      b.cyl('interior', 0.46, 0.46, 0.18, 12, GOLD, x, G + 0.45, z);
      b.cyl('interior', 0.46, 0.46, 0.18, 12, GOLD, x, F2 - 0.65, z);
      b.box('interior', 1.05, 0.34, 1.05, '#c9c0ad', x, F2 - 0.33, z);
      addCollider(collision, x, z, 0.52, 0.52, 'castle-prop', true, F2 - 0.05, G - 0.2);
    }
  }
  addChandelier(b, 0, ceilG, 19.3, 1.65, 1.35, 2);
  // Armoured guards flanking the inner doors.
  for (const sx of [-1, 1]) {
    armorStand(b, sx * 3.7, G, 22.65, Math.PI, sx < 0 ? '#243a5e' : '#6d2b36');
    addCollider(collision, sx * 3.7, 22.65, 0.45, 0.45, 'castle-prop', false, G + 2.3, G - 0.2);
  }
  // Wall banners on the east and west walls.
  addBanner(b, 'interior', -11.05, G + 3.25, 19.4, Math.PI / 2, 1.35, 3.2, '#6d2b36', GOLD, 1);
  addBanner(b, 'interior', 11.05, G + 3.25, 19.4, -Math.PI / 2, 1.35, 3.2, '#243a5e', GOLD, 1);
  // Console tables against the east and west walls.
  for (const sx of [-1, 1]) {
    const x = sx * 10.62;
    b.box('interior', 0.55, 0.86, 2.2, '#5b3f28', x, G + 0.45, 21.9);
    b.box('interior', 0.68, 0.08, 2.4, '#e6dfcf', x, G + 0.92, 21.9);
    b.box('interior', 0.5, 0.1, 2.2, GOLD, x, G + 0.84, 21.9);
    // vase with flowers
    b.cyl('interior', 0.12, 0.18, 0.36, 8, '#3f6a8c', x, G + 1.14, 21.5);
    b.ico('interior', 0.2, '#5f7d4b', x, G + 1.4, 21.5);
    for (let i = 0; i < 4; i++) {
      b.ico('interior', 0.075, ['#d45a5a', '#e2b34c', '#e7d9c1', '#c980b0'][i], x + (i - 1.5) * 0.07, G + 1.58 + (i % 2) * 0.08, 21.5 + (i - 1.5) * 0.05);
    }
    // stack of books and a candlestick
    b.box('interior', 0.34, 0.08, 0.26, '#6d2b36', x, G + 1.0, 22.35);
    b.box('interior', 0.3, 0.07, 0.22, '#2c4f7c', x + 0.02, G + 1.08, 22.34);
    smallCandelabra(b, 'interior', x, G + 0.96, 22.62, 2);
    addCollider(collision, x, 21.9, 0.36, 1.2, 'castle-prop', false, G + 1.1, G - 0.2);
  }
  // Potted palms in the front corners.
  for (const sx of [-1, 1]) {
    const x = sx * 10.2, z = 16.3;
    b.cyl('interior', 0.34, 0.26, 0.7, 10, '#8c5b3a', x, G + 0.35, z);
    b.cyl('interior', 0.4, 0.36, 0.12, 10, GOLD, x, G + 0.72, z);
    b.cyl('interior', 0.1, 0.14, 1.3, 6, '#6e5237', x, G + 1.3, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.box('interior', 0.22, 0.06, 1.25, '#5f7d4b', x + Math.sin(a) * 0.55, G + 2.05, z + Math.cos(a) * 0.55, { rx: 0.5, ry: a });
    }
    addCollider(collision, x, z, 0.42, 0.42, 'castle-prop', false, G + 1.5, G - 0.2);
  }
  // Crest over the inner doorway.
  b.box('interior', 2.4, 0.55, 0.14, '#6d2b36', 0, G + 4.98, inD - 0.02);
  b.box('interior', 2.7, 0.12, 0.2, GOLD, 0, G + 5.3, inD);
  b.box('interior', 2.7, 0.12, 0.2, GOLD, 0, G + 4.68, inD);
  b.box('interior', 0.18, 0.44, 0.2, GOLD, 0, G + 5.0, inD + 0.02);
  b.ico('interior', 0.14, GOLD, -0.6, G + 4.98, inD + 0.03);
  b.ico('interior', 0.14, GOLD, 0.6, G + 4.98, inD + 0.03);
  // Tall windows glowing beside the entrance.
  for (const sx of [-1, 1]) {
    addPortrait(b, 'interior', sx * 6.3, G + 3.35, inD - 0.04, Math.PI, 1.15, 1.6, GOLD, sx < 0 ? 0 : 1);
  }
}

/* -------------------------------------------------------------------------- */
/*  Castle Kitchen                                                             */

export function buildKitchen(b, collision, rng) {
  const x0 = 11.2, x1 = 18.8, z0 = 15.3, z1 = 23.8;
  const cols = 5, rows = 6;
  const tw = (x1 - x0) / cols, td = (z1 - z0) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const col = (i + j) % 2 ? '#b98660' : '#a97853';
      b.box('interior', tw + 0.01, 0.02, td + 0.01, col, x0 + tw * (i + 0.5), G + 0.011, z0 + td * (j + 0.5));
    }
  }
  // Great stone hearth on the east wall with a hanging cauldron.
  const hc = b.child();
  fireplace(hc, 'interior', 3.6, 2.9, 0.85, '#9c9384', F2 - G - 0.05, true);
  b.addLocal(hc, { x: 18.74, y: G, z: 19.3, ry: -Math.PI / 2 });
  addCollider(collision, 18.0, 19.3, 0.72, 2.15, 'castle-prop', false, G + 3.4, G - 0.25);
  // Iron crane and cauldron in front of the flames.
  b.box('interior', 1.3, 0.12, 0.12, IRON, 17.55, G + 2.62, 19.75);
  b.cyl('interior', 0.035, 0.035, 1.0, 6, IRON, 17.05, G + 2.14, 19.75);
  b.sphere('interior', 0.46, '#2f2e2d', 17.05, G + 1.35, 19.75, { sy: 0.82 }, 10, 7);
  b.cyl('interior', 0.48, 0.4, 0.16, 12, '#3a3938', 17.05, G + 1.62, 19.75);
  b.cyl('glow', 0.38, 0.38, 0.05, 12, '#ffb45e', 17.05, G + 1.68, 19.75);
  // Second cauldron hook.
  b.box('interior', 0.8, 0.09, 0.09, IRON, 17.75, G + 2.3, 18.85);
  b.cyl('interior', 0.03, 0.03, 0.55, 6, IRON, 17.4, G + 2.02, 18.85);
  b.sphere('interior', 0.3, '#45423f', 17.4, G + 1.6, 18.85, { sy: 0.8 }, 8, 6);

  // Prep island.
  const ix = 14.9, iz = 21.55;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box('interior', 0.18, 0.88, 0.18, DARKWOOD, ix + sx * 1.42, G + 0.44, iz + sz * 0.38);
    }
  }
  b.box('interior', 3.2, 0.14, 1.02, '#8a633d', ix, G + 0.9, iz);
  b.box('interior', 3.36, 0.06, 1.16, '#6b4a2c', ix, G + 0.99, iz);
  b.box('interior', 3.0, 0.08, 0.84, '#765334', ix, G + 0.34, iz);
  addCollider(collision, ix, iz, 1.66, 0.56, 'castle-prop', false, G + 1.08, G - 0.25);
  // Things on the island: cutting board, bread, vegetables, bowls, pot.
  b.box('interior', 0.9, 0.05, 0.55, '#c59b68', ix - 0.8, G + 0.05 + 0.98, iz + 0.05);
  b.ico('interior', 0.16, '#d9a95c', ix - 0.95, G + 1.1, iz);
  b.ico('interior', 0.11, '#c94f3a', ix - 0.6, G + 1.1, iz + 0.14);
  b.ico('interior', 0.1, '#5f8a3d', ix - 0.66, G + 1.1, iz - 0.12);
  b.box('interior', 0.06, 0.04, 0.5, '#3f3a33', ix - 0.75, G + 1.11, iz + 0.16, { ry: 0.4 });
  b.cyl('interior', 0.34, 0.24, 0.24, 12, '#59554f', ix + 0.6, G + 1.13, iz - 0.05);
  b.cyl('glow', 0.29, 0.29, 0.05, 12, '#e2a24c', ix + 0.6, G + 1.26, iz - 0.05);
  b.cyl('interior', 0.04, 0.04, 0.9, 6, '#6e5237', ix + 0.95, G + 1.2, iz - 0.05, { rz: 0.9 });
  for (const [dx, dz, col] of [[0.15, 0.28, '#e8dcc0'], [1.0, 0.25, '#e8dcc0'], [1.3, -0.2, '#b7c7d6']]) {
    b.cyl('interior', 0.15, 0.1, 0.08, 10, col, ix + dx, G + 1.06, iz + dz);
  }

  // Dresser against the north wall.
  const dx = 17.25, dz = 15.78;
  b.box('interior', 2.5, 0.9, 0.62, '#6e4d31', dx, G + 0.45, dz);
  b.box('interior', 2.64, 0.08, 0.72, '#8a633d', dx, G + 0.94, dz);
  b.box('interior', 2.4, 1.5, 0.34, '#5c4029', dx, G + 1.76, dz - 0.05);
  for (const yy of [1.28, 1.78, 2.28]) {
    b.box('interior', 2.5, 0.08, 0.52, '#7c5837', dx, G + yy, dz + 0.08);
  }
  for (let i = 0; i < 6; i++) {
    b.cyl('interior', 0.13, 0.13, 0.035, 10, i % 2 ? '#e6dfcf' : '#c8bfae', dx - 1.0 + i * 0.4, G + 1.42, dz + 0.3, { rx: Math.PI / 2 });
  }
  for (let i = 0; i < 5; i++) {
    b.cyl('interior', 0.09, 0.11, 0.24, 8, ['#8f5b3d', '#57738f', '#b23f3f', '#6d7f4f', '#b08a3d'][i], dx - 0.9 + i * 0.45, G + 1.94, dz + 0.24);
  }
  for (let i = 0; i < 4; i++) {
    b.cyl('interior', 0.16, 0.12, 0.26, 9, ['#d9c7a3', '#c7b58d', '#e3d5b8', '#bfa77c'][i], dx - 0.75 + i * 0.5, G + 2.45, dz + 0.22);
    b.box('interior', 0.26, 0.06, 0.26, '#8a6a45', dx - 0.75 + i * 0.5, G + 2.6, dz + 0.22);
  }
  addCollider(collision, dx, dz + 0.1, 1.3, 0.42, 'castle-prop', false, G + 1.1, G - 0.25);

  // South work table with bread, pies and crockery.
  const tx = 13.9, tz = 23.12;
  b.box('interior', 4.3, 0.12, 0.78, '#8a633d', tx, G + 0.92, tz);
  b.box('interior', 4.0, 0.86, 0.58, '#6b4b30', tx, G + 0.43, tz);
  b.box('interior', 4.42, 0.05, 0.86, '#66462b', tx, G + 0.99, tz);
  addCollider(collision, tx, tz, 2.22, 0.46, 'castle-prop', false, G + 1.08, G - 0.25);
  for (const [ox, oz, col] of [[-1.65, 0.02, '#c9904c'], [-1.25, -0.08, '#b77c3e'], [-0.8, 0.1, '#d6a35d'], [-0.3, -0.04, '#c08a48']]) {
    b.ico('interior', 0.22, col, tx + ox, G + 1.12, tz + oz, { sy: 0.62 });
  }
  for (const [ox, col] of [[0.35, '#c98f47'], [0.95, '#b9773a']]) {
    b.cyl('interior', 0.3, 0.26, 0.16, 12, '#d8b472', tx + ox, G + 1.07, tz);
    b.cyl('interior', 0.25, 0.25, 0.05, 12, col, tx + ox, G + 1.17, tz);
    for (let k = 0; k < 3; k++) b.box('interior', 0.22, 0.03, 0.05, '#8a5a2d', tx + ox - 0.08 + k * 0.08, G + 1.2, tz, { ry: k * 0.6 });
  }
  for (let i = 0; i < 4; i++) {
    b.cyl('interior', 0.16, 0.13, 0.05, 10, '#e8e0cf', tx + 1.5, G + 1.04 + i * 0.045, tz - 0.1 - i * 0.01);
  }
  b.cyl('interior', 0.13, 0.17, 0.36, 10, '#7c8f9f', tx + 1.75, G + 1.21, tz + 0.1);
  b.box('interior', 0.26, 0.05, 0.26, '#6b4a2c', tx - 0.9, G + 1.09, tz + 0.2, { ry: 0.7 });
  b.box('interior', 0.22, 0.04, 0.22, '#6b4a2c', tx - 0.86, G + 1.13, tz + 0.2, { ry: -0.2 });

  // Hanging pot rack above the island.
  const py = G + 3.55;
  for (const x of [13.3, 16.5]) b.cyl('interior', 0.03, 0.03, ceilG - py, 6, IRON, x, (py + ceilG) / 2, 21.55);
  b.box('interior', 3.4, 0.12, 0.12, IRON, 14.9, py, 21.55);
  for (let i = 0; i < 7; i++) {
    const x = 13.5 + i * 0.47;
    const col = i % 2 ? '#9a6a3f' : '#4b4845';
    if (i % 3 === 0) {
      b.cyl('interior', 0.03, 0.03, 0.42, 5, IRON, x, py - 0.27, 21.55);
      b.cyl('interior', 0.24, 0.24, 0.07, 12, col, x, py - 0.55, 21.55, { rx: Math.PI / 2 });
    } else if (i % 3 === 1) {
      b.cyl('interior', 0.03, 0.03, 0.5, 5, IRON, x, py - 0.31, 21.55);
      b.cyl('interior', 0.16, 0.12, 0.26, 10, col, x, py - 0.68, 21.55);
    } else {
      b.cyl('interior', 0.025, 0.025, 0.42, 5, IRON, x, py - 0.27, 21.55);
      b.ico('interior', 0.14, '#6f8a4a', x, py - 0.58, 21.55);
      b.ico('interior', 0.1, '#587640', x + 0.12, py - 0.7, 21.55);
    }
  }

  // Lanterns.
  for (const [lx, lz] of [[13.3, 18.8], [16.3, 17.6]]) {
    b.cyl('interior', 0.03, 0.03, 1.2, 5, IRON, lx, ceilG - 0.6, lz);
    b.box('interior', 0.38, 0.08, 0.38, IRON, lx, ceilG - 1.24, lz);
    b.box('glow', 0.28, 0.36, 0.28, '#ffd58a', lx, ceilG - 1.46, lz);
    b.box('interior', 0.34, 0.07, 0.34, IRON, lx, ceilG - 1.68, lz);
  }

  // Barrels, sacks and crates in the corners.
  const barrels = [[17.55, 22.95, 0.42], [18.2, 22.45, 0.36], [12.0, 22.95, 0.4], [12.9, 15.9, 0.36]];
  for (const [x, z, r] of barrels) {
    b.cyl('interior', r * 0.92, r * 0.92, 1.05, 12, '#7a5634', x, G + 0.53, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 12, '#4a4036', x, G + 0.25, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 12, '#4a4036', x, G + 0.82, z);
    b.cyl('interior', r * 0.86, r * 0.86, 0.05, 12, '#8d6a45', x, G + 1.06, z);
    addCollider(collision, x, z, r + 0.05, r + 0.05, 'castle-prop', false, G + 1.08, G - 0.25);
  }
  for (const [x, z, s] of [[11.8, 21.9, 0.42], [11.75, 21.3, 0.34]]) {
    b.ico('interior', s, '#c2a979', x, G + s * 0.75, z, { sy: 0.85 });
    b.ico('interior', 0.1, '#a58a5c', x - 0.05, G + s * 1.5, z);
  }
  b.box('interior', 0.95, 0.8, 0.95, '#7c5b39', 13.1, G + 0.4, 15.78);
  b.box('interior', 1.05, 0.1, 1.05, '#5f452c', 13.1, G + 0.82, 15.78);
  for (const [ox, col] of [[-0.2, '#c94f3a'], [0.12, '#5f8a3d'], [0.28, '#d9a95c']]) {
    b.ico('interior', 0.13, col, 13.1 + ox, G + 0.97, 15.78 + ox * 0.4);
  }
  addCollider(collision, 13.1, 15.78, 0.52, 0.52, 'castle-prop', false, G + 1.0, G - 0.25);
}

/* -------------------------------------------------------------------------- */
/*  Grand Ballroom                                                             */

export function buildBallroom(b, collision, rng) {
  const x0 = -18.8, x1 = -3.4, z0 = -4.7, z1 = 15.3;
  // Polished oak parquet: long strips across the hall.
  const strips = 11;
  const sw = (x1 - x0) / strips;
  for (let i = 0; i < strips; i++) {
    const col = ['#b07f4a', '#9c6d3d', '#a67845', '#8f6237'][i % 4];
    b.box('interior', sw + 0.01, 0.02, z1 - z0, col, x0 + sw * (i + 0.5), G + 0.011, (z0 + z1) / 2);
  }
  // Inlaid border and central medallion.
  const bx0 = x0 + 0.55, bx1 = x1 - 0.55, bz0 = z0 + 0.55, bz1 = z1 - 0.55;
  for (const [xx, zz, w, d] of [
    [(bx0 + bx1) / 2, bz0, bx1 - bx0, 0.16], [(bx0 + bx1) / 2, bz1, bx1 - bx0, 0.16],
    [bx0, (bz0 + bz1) / 2, 0.16, bz1 - bz0], [bx1, (bz0 + bz1) / 2, 0.16, bz1 - bz0],
  ]) b.box('interior', w, 0.024, d, '#5a3a21', xx, G + 0.024, zz);
  for (const [xx, zz, w, d] of [
    [(bx0 + bx1) / 2, bz0 + 0.18, bx1 - bx0 - 0.36, 0.07], [(bx0 + bx1) / 2, bz1 - 0.18, bx1 - bx0 - 0.36, 0.07],
  ]) b.box('interior', w, 0.026, d, GOLD, xx, G + 0.026, zz);
  const mx = -11.1, mz = 5.2;
  b.cyl('interior', 3.05, 3.05, 0.024, 28, '#5a3a21', mx, G + 0.03, mz);
  b.cyl('interior', 2.82, 2.82, 0.028, 28, '#d8c7a4', mx, G + 0.034, mz);
  b.cyl('interior', 2.42, 2.42, 0.03, 28, '#7a2433', mx, G + 0.038, mz);
  b.cyl('interior', 1.72, 1.72, 0.034, 28, '#d8c7a4', mx, G + 0.041, mz);
  b.cyl('interior', 1.25, 1.25, 0.036, 24, '#c9a44b', mx, G + 0.044, mz);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.box('interior', 1.5, 0.03, 0.34, i % 2 ? '#5a3a21' : '#e6d9bd', mx + Math.cos(a) * 1.0, G + 0.05, mz + Math.sin(a) * 1.0, { ry: -a + Math.PI / 2 });
  }
  b.cyl('interior', 0.42, 0.42, 0.04, 16, '#7a2433', mx, G + 0.055, mz);

  // Marble columns down both long walls.
  for (const sx of [-1, 1]) {
    const x = sx < 0 ? -18.0 : -4.25;
    for (const z of [-2.6, 2.2, 7.0, 11.8]) {
      b.box('interior', 0.92, 0.32, 0.92, '#bdb29c', x, G + 0.16, z);
      b.cyl('interior', 0.33, 0.37, F2 - G - 0.85, 12, '#e7dfcd', x, (G + F2) / 2 - 0.1, z);
      b.cyl('interior', 0.4, 0.4, 0.16, 12, GOLD, x, G + 0.42, z);
      b.cyl('interior', 0.4, 0.4, 0.16, 12, GOLD, x, F2 - 0.62, z);
      b.box('interior', 0.95, 0.34, 0.95, '#d4cab6', x, F2 - 0.31, z);
      addCollider(collision, x, z, 0.46, 0.46, 'castle-prop', true, F2 - 0.05, G - 0.2);
    }
  }
  // Four grand chandeliers.
  for (const cx of [-14.7, -7.6]) {
    for (const cz of [1.4, 8.8]) addChandelier(b, cx, ceilG, cz, 1.4, 1.25, 2);
  }
  // Buffet tables along the west side.
  for (const tz of [2.4, 9.4]) {
    const tx = -16.75, tw = 1.35, td = 3.6;
    b.box('interior', tw, 0.88, td, '#e9e1cf', tx, G + 0.5, tz);
    b.box('interior', tw + 0.12, 0.07, td + 0.12, '#f0e9d8', tx, G + 0.97, tz);
    b.box('interior', 0.34, 0.02, td + 0.14, '#7a1f2d', tx, G + 1.012, tz);
    b.box('interior', 0.38, 0.021, td + 0.16, GOLD, tx, G + 1.016, tz);
    b.box('interior', 0.24, 0.023, td + 0.2, '#7a1f2d', tx, G + 1.02, tz);
    // White skirt folds.
    for (const s of [-1, 1]) b.box('interior', 0.06, 0.8, 0.18, '#d7cfbb', tx + s * (tw / 2 + 0.02), G + 0.48, tz - 1.3);
    for (const dz of [-1.35, -0.45, 0.45, 1.35]) {
      for (const dx of [-0.34, 0.34]) {
        b.cyl('interior', 0.17, 0.14, 0.035, 12, '#f1eadb', tx + dx, G + 1.03, tz + dz);
        b.cyl('interior', 0.11, 0.11, 0.02, 12, '#d1c6af', tx + dx, G + 1.052, tz + dz);
        if ((dz + dx) % 1 > -0.2) b.cyl('interior', 0.045, 0.035, 0.14, 7, GOLD, tx + dx + 0.28, G + 1.09, tz + dz + 0.12);
      }
    }
    // Candelabras at the ends and fruit bowls in the middle.
    smallCandelabra(b, 'interior', tx, G + 1.03, tz - 1.62, 3);
    smallCandelabra(b, 'interior', tx, G + 1.03, tz + 1.62, 3);
    b.cyl('interior', 0.3, 0.2, 0.16, 12, '#c9a44b', tx, G + 1.12, tz);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      b.ico('interior', 0.12, ['#c94f3a', '#d9a95c', '#7e4fa3', '#5f8a3d', '#e2b34c'][i], tx + Math.cos(a) * 0.16, G + 1.26, tz + Math.sin(a) * 0.2);
    }
    addCollider(collision, tx, tz, tw / 2 + 0.1, td / 2 + 0.1, 'castle-prop', false, G + 1.2, G - 0.2);
  }

  // Fireplace on the north wall between the band dais and the north door.
  const fp = b.child();
  fireplace(fp, 'interior', 2.9, 2.75, 0.68, '#c3b9a4', F2 - G - 0.05, true);
  b.addLocal(fp, { x: -9.9, y: G, z: -4.56, ry: 0 });
  addCollider(collision, -9.9, -4.2, 1.95, 0.6, 'castle-prop', false, G + 3.3, G - 0.25);

  // Minstrel dais in the north-west corner.
  const dx = -14.0, dz = -3.55;
  b.box('interior', 4.3, 0.22, 1.9, '#7a5534', dx, G + 0.11, dz);
  b.box('interior', 4.5, 0.06, 2.1, '#5a3c22', dx, G + 0.25, dz);
  b.cyl('interior', 2.0, 2.0, 0.024, 20, '#6d2b36', dx - 0.1, G + 0.27, dz);
  addCollider(collision, dx, dz, 2.2, 1.02, 'castle-prop', false, G + 1.2, G - 0.25);
  // Music stands.
  for (const [mx, mz] of [[-15.3, -3.1], [-14.4, -3.0], [-13.5, -3.2]]) {
    b.cyl('interior', 0.035, 0.05, 1.15, 6, IRON, mx, G + 0.8, mz);
    b.box('interior', 0.06, 0.5, 0.7, '#3c3a38', mx, G + 1.38, mz - 0.04, { rx: 0.4 });
    b.box('interior', 0.02, 0.36, 0.5, '#f0e9d8', mx + 0.04, G + 1.39, mz - 0.02, { rx: 0.4 });
  }
  // Harp on the dais.
  b.box('interior', 0.26, 0.9, 0.5, GOLD, -15.95, G + 0.72, -3.9, { rz: 0.25 });
  b.box('interior', 0.3, 1.65, 0.32, '#8a6433', -15.62, G + 1.28, -3.9, { rz: -0.3 });
  b.box('interior', 0.22, 0.3, 0.5, GOLD, -15.38, G + 2.05, -3.9, { rz: -0.6 });
  for (let i = 0; i < 7; i++) b.box('interior', 0.02, 1.1, 0.02, '#efe4c8', -15.65 + i * 0.055, G + 1.36, -3.88, { rz: -0.18 - i * 0.03 });
  // Stools.
  for (const [sx, sz] of [[-13.0, -3.4], [-14.5, -3.9]]) {
    b.cyl('interior', 0.22, 0.24, 0.1, 10, '#6d2b36', sx, G + 0.85, sz);
    b.cyl('interior', 0.06, 0.09, 0.5, 8, DARKWOOD, sx, G + 0.55, sz);
  }

  // Two round guest tables with chairs on the east side.
  for (const [tx, tz] of [[-6.2, 2.0], [-6.2, 8.7]]) {
    roundTable(b, 'interior', tx, G, tz, 0.7, 0.78, '#e9e1cf', '#f2ecdd');
    smallCandelabra(b, 'interior', tx, G + 0.79, tz, 1);
    b.cyl('interior', 0.16, 0.1, 0.07, 10, GOLD, tx + 0.24, G + 0.85, tz + 0.12);
    b.cyl('interior', 0.16, 0.1, 0.07, 10, '#e8e0cf', tx - 0.28, G + 0.85, tz + 0.1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5;
      chair(b, 'interior', tx + Math.cos(a) * 1.12, G, tz + Math.sin(a) * 1.12, -a - Math.PI / 2, DARKWOOD, i % 2 ? '#6d2b36' : '#c9a44b');
    }
    addCollider(collision, tx, tz, 0.78, 0.78, 'castle-prop', false, G + 1.15, G - 0.2);
  }
  // Extra gilt chairs along the wall space.
  for (const z of [3.55, 5.45, 10.5, 12.5]) {
    chair(b, 'interior', -18.3, G, z, Math.PI / 2, '#8a6a3b', '#6d2b36');
  }

  // Banners down the west wall, mirrors down the east wall.
  for (const z of [0.3, 4.6, 9.0, 13.4]) {
    addBanner(b, 'interior', -18.84, G + 3.4, z, Math.PI / 2, 1.2, 2.9, '#5b2233', GOLD, 1);
    const mc = b.child();
    mc.box('interior', 1.5, 2.6, 0.1, GOLD, 0, 0, 0);
    mc.box('interior', 1.28, 2.38, 0.12, '#8e7a54', 0, 0, 0.02);
    mc.box('interior', 1.16, 2.26, 0.14, '#b9d1d8', 0, 0, 0.03);
    mc.box('interior', 0.06, 2.0, 0.16, '#e8f1f2', -0.3, 0, 0.04, { rz: 0.3 });
    mc.box('interior', 0.04, 1.7, 0.16, '#e8f1f2', 0.25, 0, 0.045, { rz: 0.3 });
    mc.box('interior', 1.62, 0.22, 0.16, GOLD, 0, 1.42, 0.04);
    mc.ico('interior', 0.14, GOLD, 0, 1.62, 0.06);
    b.addLocal(mc, { x: -3.47, y: G + 3.25, z, ry: -Math.PI / 2 });
  }
}

/* -------------------------------------------------------------------------- */
/*  Throne Room                                                                */

function throneSeat(b, x, y, z, ry, accent) {
  const c = b.child();
  // Dais-level origin. SEAT_TOP = 0.53 above the dais (kept in sync with people).
  c.box('interior', 1.3, 0.14, 1.0, '#5a3d24', 0, 0.07, 0.04);
  c.box('interior', 1.18, 0.12, 0.9, GOLD, 0, 0.18, 0.04);
  c.box('interior', 1.06, 0.24, 0.86, accent, 0, 0.4, 0.06);
  c.box('interior', 1.12, 0.08, 0.9, GOLD, 0, 0.28, 0.06);
  // Tall back.
  c.box('interior', 1.36, 2.45, 0.24, '#4a3120', 0, 1.42, -0.42);
  c.box('interior', 1.12, 1.92, 0.12, accent, 0, 1.42, -0.28);
  for (const sx of [-1, 1]) {
    c.box('interior', 0.16, 2.52, 0.3, GOLD, sx * 0.66, 1.45, -0.42);
    c.box('interior', 0.2, 0.95, 0.9, '#5a3d24', sx * 0.72, 0.67, 0.0);
    c.box('interior', 0.26, 0.12, 0.98, GOLD, sx * 0.72, 1.16, 0.0);
    c.box('interior', 0.2, 0.1, 0.74, accent, sx * 0.72, 1.24, 0.0);
    c.ico('interior', 0.16, GOLD, sx * 0.66, 2.82, -0.42);
  }
  c.box('interior', 1.5, 0.2, 0.34, GOLD, 0, 2.64, -0.42);
  c.box('interior', 0.52, 0.5, 0.2, GOLD, 0, 2.98, -0.42);
  c.ico('interior', 0.2, accent, 0, 2.98, -0.3);
  c.box('interior', 0.7, 0.1, 0.5, GOLD, 0, 0.22, 0.78);
  c.box('interior', 0.62, 0.07, 0.42, accent, 0, 0.29, 0.78);
  b.addLocal(c, { x, y, z, ry });
}

export function buildThroneRoom(b, collision, rng) {
  const x0 = 3.4, x1 = 18.8, z0 = -4.7, z1 = 15.3;
  // Pale marble tiles.
  const cols = 8, rows = 10;
  const tw = (x1 - x0) / cols, td = (z1 - z0) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const col = (i + j) % 2 ? '#e3dccb' : '#c7bea8';
      b.box('interior', tw + 0.01, 0.022, td + 0.01, col, x0 + tw * (i + 0.5), G + 0.012, z0 + td * (j + 0.5));
    }
  }
  // Crimson carpet from the doors to the dais, edged in gold.
  b.box('interior', 2.7, 0.03, 14.1, GOLD, 11, G + 0.03, 8.25);
  b.box('interior', 2.5, 0.036, 14.1, '#7a1f2d', 11, G + 0.032, 8.25);
  b.box('interior', 0.12, 0.04, 14.1, '#d8b45a', 9.86, G + 0.036, 8.25);
  b.box('interior', 0.12, 0.04, 14.1, '#d8b45a', 12.14, G + 0.036, 8.25);
  // Dais.
  const d = THRONES.dais;
  b.box('interior', d.x1 - d.x0, 0.5, d.z1 - d.z0, '#dcd4c2', (d.x0 + d.x1) / 2, G + 0.25, (d.z0 + d.z1) / 2);
  b.box('interior', d.x1 - d.x0 + 0.1, 0.12, 0.16, GOLD, (d.x0 + d.x1) / 2, G + 0.44, d.z1 + 0.02);
  b.box('interior', d.x1 - d.x0 + 0.1, 0.1, d.z1 - d.z0, '#b9af9b', (d.x0 + d.x1) / 2, G + 0.05, (d.z0 + d.z1) / 2);
  for (const sx of [d.x0, d.x1]) b.box('interior', 0.14, 0.5, d.z1 - d.z0, GOLD, sx, G + 0.27, (d.z0 + d.z1) / 2);
  // Lower step (walk surface matches this in Kingdom.js).
  b.box('interior', 5.2, 0.25, 0.55, '#d2c9b6', 11, G + 0.125, 1.25);
  b.box('interior', 5.4, 0.07, 0.12, GOLD, 11, G + 0.25, 1.53);
  // Carpet on the dais.
  b.box('interior', 2.6, 0.03, 5.75, '#7a1f2d', 11, d.y + 0.02, (d.z0 + d.z1) / 2);
  b.box('interior', 0.12, 0.036, 5.75, '#d8b45a', 9.76, d.y + 0.024, (d.z0 + d.z1) / 2);
  b.box('interior', 0.12, 0.036, 5.75, '#d8b45a', 12.24, d.y + 0.024, (d.z0 + d.z1) / 2);
  // The two thrones.
  throneSeat(b, THRONES.king.x, d.y, THRONES.king.z, 0, '#6d2230');
  throneSeat(b, THRONES.queen.x, d.y, THRONES.queen.z, 0, '#35407f');
  addCollider(collision, THRONES.king.x, THRONES.king.z - 0.1, 0.78, 0.66, 'castle-prop', false, G + 3.4, G + 0.35);
  addCollider(collision, THRONES.queen.x, THRONES.queen.z - 0.1, 0.78, 0.66, 'castle-prop', false, G + 3.4, G + 0.35);
  // Braziers on the dais and candelabra at its foot.
  for (const bx of [7.9, 14.1]) {
    b.cyl('interior', 0.24, 0.34, 0.12, 8, IRON, bx, d.y + 0.06, -3.9);
    b.cyl('interior', 0.08, 0.12, 0.78, 8, IRON, bx, d.y + 0.5, -3.9);
    b.cyl('interior', 0.42, 0.24, 0.28, 12, '#4a4038', bx, d.y + 0.98, -3.9);
    b.ico('glow', 0.28, '#ff9c3d', bx, d.y + 1.3, -3.9, { sy: 1.2 });
    b.ico('glow', 0.15, '#ffd76a', bx, d.y + 1.26, -3.9);
    addCollider(collision, bx, -3.9, 0.36, 0.36, 'castle-prop', false, d.y + 1.6, G + 0.3);
  }
  for (const cx of [8.45, 13.55]) {
    smallCandelabra(b, 'interior', cx, G, 2.0, 5);
    addCollider(collision, cx, 2.0, 0.22, 0.22, 'castle-prop', false, G + 2.3, G - 0.2);
  }
  // Columns down both sides.
  for (const x of [4.6, 17.2]) {
    for (const z of [1.8, 5.8, 9.8, 13.6]) {
      b.box('interior', 1.0, 0.34, 1.0, '#b7ab94', x, G + 0.17, z);
      b.cyl('interior', 0.36, 0.4, F2 - G - 0.9, 12, '#e7dfcd', x, (G + F2) / 2 - 0.1, z);
      b.cyl('interior', 0.44, 0.44, 0.18, 12, GOLD, x, G + 0.46, z);
      b.cyl('interior', 0.44, 0.44, 0.18, 12, GOLD, x, F2 - 0.63, z);
      b.box('interior', 1.04, 0.34, 1.04, '#d4c9b4', x, F2 - 0.31, z);
      addCollider(collision, x, z, 0.5, 0.5, 'castle-prop', true, F2 - 0.05, G - 0.2);
    }
  }
  // Chandeliers.
  addChandelier(b, 11, ceilG, 4.9, 1.3, 1.25, 2);
  addChandelier(b, 11, ceilG, 9.2, 1.55, 1.3, 2);
  addChandelier(b, 11, ceilG, 13.2, 1.2, 1.2, 2);
  // Grand royal crest behind the thrones.
  const cc = b.child();
  cc.box('interior', 4.4, 2.2, 0.08, '#5e1f2c', 0, 0, 0.03);
  cc.box('interior', 4.7, 0.24, 0.12, GOLD, 0, 1.15, 0.05);
  cc.box('interior', 4.7, 0.24, 0.12, GOLD, 0, -1.15, 0.05);
  cc.box('interior', 0.26, 2.34, 0.12, GOLD, -2.22, 0, 0.05);
  cc.box('interior', 0.26, 2.34, 0.12, GOLD, 2.22, 0, 0.05);
  cc.box('interior', 1.5, 1.3, 0.1, '#c9a44b', 0, 0, 0.1);
  cc.box('interior', 1.16, 0.96, 0.12, '#7a1f2d', 0, 0, 0.13);
  cc.box('interior', 0.24, 0.8, 0.14, GOLD, 0, 0, 0.16);
  cc.box('interior', 0.8, 0.24, 0.14, GOLD, 0, 0.08, 0.16);
  cc.ico('interior', 0.22, GOLD, 0, 0.78, 0.18);
  for (const sx of [-1, 1]) {
    cc.box('interior', 0.42, 0.42, 0.12, '#d8b45a', sx * 1.75, 0.2, 0.1, { rz: Math.PI / 4 });
    cc.ico('interior', 0.16, '#e2c273', sx * 1.75, -0.55, 0.1);
  }
  b.addLocal(cc, { x: 11, y: G + 3.85, z: -4.52, ry: 0 });
  // Stained-glass windows between columns on the east wall.
  for (let i = 0; i < 3; i++) {
    stainedPanel(b, 'interior', 18.84, G + 3.2, 3.8 + i * 3.95, -Math.PI / 2, 1.55, 2.9, i);
  }
  // Banners and padded benches on the west partition.
  for (let i = 0; i < 3; i++) {
    const z = 3.8 + i * 3.95;
    addBanner(b, 'interior', 3.49, G + 3.6, z, Math.PI / 2, 1.2, 2.8, i % 2 ? '#243a5e' : '#6d2b36', GOLD, 1);
    const bench = b.child();
    bench.box('interior', 2.5, 0.14, 0.58, '#5a3c26', 0, 0.46, 0);
    bench.box('interior', 2.4, 0.13, 0.5, '#7a1f2d', 0, 0.58, 0);
    bench.box('interior', 2.5, 0.9, 0.12, '#4a3120', 0, 0.95, -0.25);
    bench.box('interior', 2.3, 0.56, 0.08, '#6d2230', 0, 0.98, -0.17);
    for (const sx of [-1, 1]) bench.box('interior', 0.16, 1.15, 0.58, GOLD, sx * 1.27, 0.58, 0);
    b.addLocal(bench, { x: 3.86, y: G, z, ry: Math.PI / 2 });
    addCollider(collision, 3.86, z, 0.36, 1.3, 'castle-prop', false, G + 1.25, G - 0.2);
  }
}

/* -------------------------------------------------------------------------- */
/*  North Hall                                                                 */

export function buildNorthHall(b, collision, rng) {
  const x0 = -9.8, x1 = 9.8, z0 = -23.8, z1 = -4.8;
  // Flagstone tiles.
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 13; j++) {
      const tw = (x1 - x0) / 7, td = (z1 - z0) / 13;
      const col = (i + j) % 2 ? '#a8a091' : '#979080';
      const cx = x0 + tw * (i + 0.5), cz = z0 + td * (j + 0.5);
      if (cx > 5.5 && cx < 9.9 && cz < -10.5) continue;
      b.box('interior', tw + 0.01, 0.02, td + 0.01, col, cx, G + 0.011, cz);
    }
  }
  // Long runner from the ballroom and throne doors to the dungeon stair.
  carpet(b, 'interior', -7.4, 7.4, -9.9, -8.3, G + 0.028, '#6d2230', GOLD);
  carpet(b, 'interior', -7.15, -5.85, -20.6, -4.85, G + 0.028, '#2c4f7c', GOLD);
  carpet(b, 'interior', 5.85, 7.15, -10.4, -4.85, G + 0.028, '#7a1f2d', GOLD);
  // Suits of armour and banners along the north wall.
  for (const x of [-8.2, -4.6, -1.0, 2.6]) {
    armorStand(b, x, G, -23.15, 0, x < -2 ? '#243a5e' : '#6d2b36');
    addCollider(collision, x, -23.15, 0.45, 0.45, 'castle-prop', false, G + 2.3, G - 0.2);
  }
  for (const x of [-6.4, -2.8, 0.8, 4.4]) {
    addBanner(b, 'interior', x, G + 3.2, -23.72, 0, 1.1, 2.7, x < -1 ? '#5b2233' : '#243a5e', GOLD, 0);
  }
  // Big arched window on the north wall.
  b.box('interior', 3.0, 3.3, 0.14, '#a79d8b', -1.0, G + 3.1, -23.68);
  b.box('glow', 2.5, 2.85, 0.12, '#ffd58a', -1.0, G + 3.1, -23.6);
  for (const dx of [-0.42, 0, 0.42]) b.box('interior', 0.13, 2.9, 0.16, '#6b5b42', -1.0 + dx, G + 3.1, -23.56);
  for (const dy of [-0.72, 0.0, 0.72]) b.box('interior', 2.55, 0.13, 0.16, '#6b5b42', -1.0, G + 3.1 + dy, -23.56);
  // Tapestry and a weapon rack on the west wall.
  addBanner(b, 'interior', -9.5, G + 3.2, -11.5, Math.PI / 2, 1.3, 3.0, '#3f3a63', GOLD, 1);
  const rack = b.child();
  rack.box('interior', 2.6, 0.14, 0.16, '#5a3d24', 0, 0.62, 0);
  rack.box('interior', 2.6, 0.14, 0.16, '#5a3d24', 0, 1.9, 0);
  for (const sx of [-1.15, 1.15]) rack.box('interior', 0.16, 2.25, 0.16, '#4a3120', sx, 1.12, 0);
  for (let i = 0; i < 5; i++) {
    const x = -0.95 + i * 0.48;
    rack.box('interior', 0.075, 2.25, 0.075, '#6e5237', x, 1.14, 0.08);
    rack.box('interior', 0.16, 0.62, 0.06, '#c3c8cd', x, 2.42, 0.08);
    rack.box('interior', 0.28, 0.09, 0.1, GOLD, x, 2.08, 0.08);
  }
  b.addLocal(rack, { x: -9.34, y: G, z: -18.2, ry: Math.PI / 2 });
  addCollider(collision, -9.15, -18.2, 0.3, 1.45, 'castle-prop', false, G + 2.9, G - 0.2);
  // Shield display beside the guard room door.
  const shields = [[-9.48, -7.2, 1], [-9.48, -6.1, 0]];
  for (const [x, z, k] of shields) {
    b.cyl('interior', 0.46, 0.46, 0.1, 12, k ? '#2c4f7c' : '#6d2b36', x, G + 2.7, z, { rz: Math.PI / 2 });
    b.cyl('interior', 0.52, 0.52, 0.06, 12, GOLD, x - 0.03, G + 2.7, z, { rz: Math.PI / 2 });
    b.ico('interior', 0.14, GOLD, x + 0.06, G + 2.7, z);
  }
  // Torches on the walls and on the stair tower.
  for (const [x, z, ry] of [[-9.52, -15.0, Math.PI / 2], [9.52, -12.6, -Math.PI / 2], [-9.52, -21.5, Math.PI / 2]]) {
    b.box('interior', 0.12, 0.62, 0.12, '#3b332a', x, G + 2.1, z);
    b.box('glow', 0.24, 0.34, 0.24, '#ffb45e', x + (ry > 0 ? 0.08 : -0.08), G + 2.56, z);
  }
  // Bench and a small table with a basin along the east wall.
  b.box('interior', 0.6, 0.14, 2.4, '#5a3c26', 9.2, G + 0.48, -19.5);
  b.box('interior', 0.52, 0.12, 2.3, '#6d2b36', 9.2, G + 0.6, -19.5);
  b.box('interior', 0.12, 0.95, 2.4, '#4a3120', 9.47, G + 0.95, -19.5);
  for (const z of [-20.6, -18.4]) b.box('interior', 0.56, 0.45, 0.14, GOLD, 9.2, G + 0.23, z);
  addCollider(collision, 9.2, -19.5, 0.36, 1.28, 'castle-prop', false, G + 1.15, G - 0.2);
  // Crates and a barrel near the guard-room wall.
  for (const [x, z, r] of [[9.1, -9.5, 0.38], [8.25, -22.8, 0.4]]) {
    b.cyl('interior', r * 0.92, r * 0.92, 1.0, 12, '#7a5634', x, G + 0.5, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 12, '#4a4036', x, G + 0.25, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 12, '#4a4036', x, G + 0.78, z);
    addCollider(collision, x, z, r + 0.04, r + 0.04, 'castle-prop', false, G + 1.0, G - 0.2);
  }
}

/* -------------------------------------------------------------------------- */
/*  The Treasure Vault                                                         */

function treasureChest(b, x, z, ry, open, rng, scale = 1) {
  const c = b.child();
  const w = 1.25 * scale, h = 0.62 * scale, d = 0.78 * scale;
  c.box('interior', w, h, d, '#6b4226', 0, h / 2, 0);
  c.box('interior', w + 0.05, 0.09, d + 0.05, '#3a2c22', 0, 0.05, 0);
  for (const sx of [-1, 1]) c.box('interior', 0.11, h + 0.02, d + 0.05, GOLD, sx * (w / 2 - 0.12), h / 2 + 0.01, 0);
  c.box('interior', w + 0.04, 0.1, d + 0.04, GOLD, 0, h - 0.1, 0);
  c.box('interior', 0.24, 0.28, 0.1, GOLD, 0, h - 0.04, d / 2 + 0.03);
  if (open) {
    // Lid tilted back, coins heaped above the rim.
    c.box('interior', w + 0.04, 0.16, d + 0.04, '#7a4c2c', 0, h + 0.28, -d / 2 - 0.16, { rx: -1.05 });
    c.box('interior', w + 0.02, 0.3, 0.12, GOLD, 0, h + 0.52, -d / 2 - 0.36);
    c.ico('interior', 0.42 * scale, '#e2b34c', 0, h + 0.12, 0.02, { sy: 0.5 });
    c.ico('interior', 0.28 * scale, '#f0cb63', 0.25, h + 0.24, 0.06, { sy: 0.55 });
    for (let i = 0; i < 5; i++) {
      c.ico(rng() < 0.5 ? 'glow' : 'interior', 0.085, ['#7ee0d0', '#e06a6a', '#7f8ee6', '#f3d36b', '#e7e2d2'][i], -0.35 + i * 0.17, h + 0.26 + (i % 2) * 0.07, 0.12 + (i % 3) * 0.06);
    }
  } else {
    c.box('interior', w + 0.04, 0.18, d + 0.04, '#7a4c2c', 0, h + 0.09, 0);
    c.box('interior', w + 0.05, 0.09, d + 0.05, GOLD, 0, h + 0.1, 0);
    c.box('interior', w, 0.1, d, '#8a5a33', 0, h + 0.21, 0);
  }
  b.addLocal(c, { x, y: G, z, ry });
}

function goldHeap(b, x, z, r, rng, h = 0.45) {
  b.ico('interior', r, '#dcae45', x, G + r * h, z, { sy: h }, 1);
  b.ico('interior', r * 0.7, '#f0c85c', x - r * 0.3, G + r * h * 1.25, z + r * 0.3, { sy: h }, 1);
  b.ico('interior', r * 0.5, '#c79a36', x + r * 0.55, G + r * h * 0.85, z + r * 0.1, { sy: h }, 1);
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2;
    const rr = r * (0.75 + rng() * 0.55);
    b.cyl('interior', 0.13, 0.13, 0.035, 8, i % 2 ? '#f3d36b' : '#dcae45', x + Math.cos(a) * rr, G + 0.035, z + Math.sin(a) * rr);
  }
  for (let i = 0; i < 4; i++) {
    b.cyl('interior', 0.12, 0.12, 0.035, 8, '#f3d36b', x + (rng() - 0.5) * r, G + r * h * 1.8 + i * 0.04, z + (rng() - 0.5) * r * 0.8);
  }
}

export function buildTreasury(b, collision, rng) {
  const x0 = -18.8, x1 = -9.8, z0 = -23.8, z1 = -4.8;
  // Dark polished stone tiles with a gold inlay line.
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 10; j++) {
      const tw = (x1 - x0) / 5, td = (z1 - z0) / 10;
      const col = (i + j) % 2 ? '#6d665c' : '#5e584f';
      b.box('interior', tw + 0.01, 0.022, td + 0.01, col, x0 + tw * (i + 0.5), G + 0.012, z0 + td * (j + 0.5));
    }
  }
  b.box('interior', 0.1, 0.03, 15.4, GOLD, -15.2, G + 0.026, -13.8);
  // Rich runner at the doorway.
  carpet(b, 'interior', -12.8, -9.85, -15.25, -13.75, G + 0.03, '#442a56', GOLD);
  // Wall tapestries.
  for (const z of [-20.2, -17.2, -9.2, -6.6]) {
    addBanner(b, 'interior', -18.86, G + 3.1, z, Math.PI / 2, 1.15, 2.6, '#3d2a52', GOLD, 1);
  }
  addBanner(b, 'interior', -14.9, G + 3.35, -23.7, 0, 1.5, 2.9, '#5e1f2c', GOLD, 1);

  // North-west corner: heaps, open chests and coin stacks.
  goldHeap(b, -16.5, -21.7, 1.7, rng, 0.42);
  goldHeap(b, -13.3, -22.1, 1.2, rng, 0.36);
  treasureChest(b, -15.1, -21.0, 0.35, true, rng, 1.05);
  treasureChest(b, -17.2, -19.5, 1.25, false, rng, 1.0);
  addCollider(collision, -15.2, -21.8, 2.7, 1.35, 'castle-prop', false, G + 1.3, G - 0.25);
  // West wall: a second chest pile and stacked strongboxes.
  treasureChest(b, -18.0, -16.2, Math.PI / 2, true, rng, 1.0);
  treasureChest(b, -18.2, -14.0, Math.PI / 2, false, rng, 0.9);
  goldHeap(b, -17.9, -11.4, 1.25, rng, 0.4);
  for (let i = 0; i < 4; i++) b.box('interior', 0.72, 0.2, 0.34, '#e0b346', -18.3, G + 0.12 + Math.floor(i / 2) * 0.21, -8.3 + (i % 2) * 0.4, { ry: 0.1 * i });
  addCollider(collision, -18.05, -13.9, 0.78, 3.4, 'castle-prop', false, G + 1.2, G - 0.25);
  addCollider(collision, -17.9, -11.4, 1.1, 1.1, 'castle-prop', false, G + 1.0, G - 0.25);
  // South-west corner: chests, urns and a candelabra.
  treasureChest(b, -16.9, -6.5, 0.15, false, rng, 1.0);
  treasureChest(b, -14.7, -6.3, -0.2, true, rng, 0.95);
  goldHeap(b, -12.0, -7.0, 1.15, rng, 0.38);
  for (const [ux, uz, s] of [[-18.15, -6.2, 0.42], [-18.25, -7.2, 0.34]]) {
    b.cyl('interior', s * 0.62, s * 0.5, s * 1.5, 10, '#b08a3d', ux, G + s * 0.75, uz);
    b.ico('interior', s * 0.55, '#e2c273', ux, G + s * 1.55, uz);
  }
  addCollider(collision, -15.8, -6.65, 1.95, 1.0, 'castle-prop', false, G + 1.2, G - 0.25);
  addCollider(collision, -12.0, -7.0, 1.15, 1.1, 'castle-prop', false, G + 1.0, G - 0.25);

  // Central pedestal with the royal crown under a glow of candles.
  const px = -14.4, pz = -12.3;
  b.box('interior', 1.3, 0.22, 1.3, '#6d655a', px, G + 0.11, pz);
  b.box('interior', 1.0, 0.86, 1.0, '#8f8677', px, G + 0.65, pz);
  b.box('interior', 1.22, 0.14, 1.22, '#d0c7b5', px, G + 1.15, pz);
  b.box('interior', 0.86, 0.36, 0.86, '#7a1f2d', px, G + 1.4, pz);
  b.box('interior', 0.9, 0.08, 0.9, GOLD, px, G + 1.6, pz);
  // The crown: a gold band with points, jewels and a velvet cap.
  b.cyl('interior', 0.34, 0.36, 0.26, 14, '#e2b94f', px, G + 1.92, pz);
  b.cyl('interior', 0.3, 0.34, 0.1, 14, '#8c1f33', px, G + 2.08, pz);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const wx = px + Math.sin(a) * 0.3, wz = pz + Math.cos(a) * 0.3;
    b.cone('interior', 0.09, 0.34, 6, '#e8c25c', wx, G + 2.24, wz);
    b.ico('interior', 0.07, '#e7e2d2', wx, G + 2.43, wz);
    b.ico('glow', 0.07, ['#e06a6a', '#6ab5e0', '#7ee0a0'][i % 3], px + Math.sin(a) * 0.36, G + 1.94, pz + Math.cos(a) * 0.36);
  }
  b.ico('interior', 0.12, GOLD, px, G + 2.18, pz);
  addCollider(collision, px, pz, 0.68, 0.68, 'castle-prop', false, G + 2.2, G - 0.25);
  for (const [ax, az] of [[-15.55, -12.3], [-13.25, -12.3], [-15.2, -13.25], [-13.6, -13.25]]) {
    smallCandelabra(b, 'interior', ax, G, az, 2);
  }

  // Shelving and strongboxes on the east wall, north of the door.
  for (let i = 0; i < 3; i++) {
    const z = -21.8 + i * 1.7;
    treasureChest(b, -10.45, z, -Math.PI / 2, i === 1, rng, 0.9);
  }
  addCollider(collision, -10.45, -20.1, 0.55, 2.65, 'castle-prop', false, G + 1.15, G - 0.25);
  // Gold piles and loose coins near the centre-west.
  goldHeap(b, -16.2, -10.0 - 6.4, 1.0, rng, 0.34);
  b.ico('interior', 0.6, '#dcae45', -11.2, G + 0.25, -17.6, { sy: 0.45 }, 1);
  for (let i = 0; i < 12; i++) {
    const a = rng() * Math.PI * 2, rr = 0.8 + rng() * 1.2;
    b.cyl('interior', 0.13, 0.13, 0.035, 8, '#f0c85c', -11.2 + Math.cos(a) * rr, G + 0.035, -17.6 + Math.sin(a) * rr);
  }
  addCollider(collision, -11.2, -17.6, 0.62, 0.62, 'castle-prop', false, G + 0.9, G - 0.25);
  addCollider(collision, -16.2, -16.4, 1.05, 1.05, 'castle-prop', false, G + 0.95, G - 0.25);
  // Jewel cases on a narrow shelf against the north-east corner.
  b.box('interior', 1.6, 0.9, 0.55, '#4a3120', -11.1, G + 0.45, -23.35);
  b.box('interior', 1.7, 0.07, 0.62, '#8a6433', -11.1, G + 0.93, -23.35);
  for (let i = 0; i < 4; i++) {
    b.cyl('interior', 0.14, 0.16, 0.14, 8, '#3a2c22', -11.7 + i * 0.4, G + 1.03, -23.35);
    b.ico('glow', 0.11, ['#e06a6a', '#6ab5e0', '#7ee0a0', '#e7d36b'][i], -11.7 + i * 0.4, G + 1.16, -23.35);
  }
  addCollider(collision, -11.1, -23.35, 0.85, 0.36, 'castle-prop', false, G + 1.2, G - 0.25);
  // Hanging lanterns and a chandelier.
  addChandelier(b, -13.6, ceilG, -13.8, 1.05, 1.25, 1, '#b08a3d');
  for (const [lx, lz] of [[-10.6, -11.2], [-17.4, -14.6], [-12.2, -20.0]]) {
    b.cyl('interior', 0.03, 0.03, 1.0, 5, IRON, lx, ceilG - 0.6, lz);
    b.box('interior', 0.34, 0.08, 0.34, IRON, lx, ceilG - 1.16, lz);
    b.box('glow', 0.25, 0.32, 0.25, '#ffd58a', lx, ceilG - 1.36, lz);
    b.box('interior', 0.3, 0.07, 0.3, IRON, lx, ceilG - 1.56, lz);
  }

  // Open vault door leaf, folded inside against the wall.
  openDoorLeaf(b, 'interior', -9.9, -13.6, Math.PI / 2, 1.15, 2.6, '#3a2c22', GOLD);
}

/* -------------------------------------------------------------------------- */
/*  Castle Guard Room                                                          */

export function buildGuardRoom(b, collision, rng) {
  const x0 = 9.8, x1 = 18.8, z0 = -23.8, z1 = -4.8;
  // Worn grey stone tiles.
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 10; j++) {
      const tw = (x1 - x0) / 5, td = (z1 - z0) / 10;
      const col = (i + j) % 2 ? '#8d887c' : '#7f7a6f';
      b.box('interior', tw + 0.01, 0.02, td + 0.01, col, x0 + tw * (i + 0.5), G + 0.011, z0 + td * (j + 0.5));
    }
  }
  // Rug at the door.
  carpet(b, 'interior', 9.85, 11.9, -9.6, -7.4, G + 0.03, '#4c3a2c', '#8a6a3b');
  // Long oak table with a map and lanterns.
  const tx = 14.2, tz = -14.2;
  b.box('interior', 4.0, 0.14, 1.35, '#7a5534', tx, G + 0.92, tz);
  b.box('interior', 3.8, 0.86, 1.15, '#5c4029', tx, G + 0.44, tz);
  b.box('interior', 4.12, 0.06, 1.47, '#5a3d24', tx, G + 0.99, tz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('interior', 0.18, 0.9, 0.18, DARKWOOD, tx + sx * 1.75, G + 0.45, tz + sz * 0.52);
  addCollider(collision, tx, tz, 2.08, 0.76, 'castle-prop', false, G + 1.1, G - 0.25);
  // Unrolled map, compass, mugs, dagger and papers.
  b.box('interior', 2.3, 0.02, 1.0, '#d9c7a3', tx - 0.55, G + 1.05, tz);
  b.box('interior', 0.8, 0.022, 1.0, '#c3ad84', tx - 1.45, G + 1.053, tz);
  b.box('interior', 0.3, 0.024, 0.34, '#7a8f62', tx - 0.6, G + 1.056, tz + 0.1);
  b.box('interior', 0.5, 0.024, 0.22, '#8ea3b8', tx - 0.3, G + 1.056, tz - 0.2, { ry: 0.4 });
  b.cyl('interior', 0.14, 0.14, 0.04, 10, GOLD, tx + 0.55, G + 1.06, tz + 0.22);
  for (const [ox, oz] of [[0.9, -0.28], [1.25, 0.16], [-1.75, -0.25]]) {
    b.cyl('interior', 0.11, 0.09, 0.24, 9, '#8d857a', tx + ox, G + 1.15, tz + oz);
    b.cyl('interior', 0.08, 0.08, 0.03, 9, '#3b2c1d', tx + ox, G + 1.21, tz + oz);
  }
  b.box('interior', 0.07, 0.05, 0.5, '#c3c8cd', tx + 1.55, G + 1.07, tz - 0.2, { ry: 0.5 });
  // Lanterns on the table.
  for (const ox of [-1.2, 1.2]) {
    b.cyl('interior', 0.1, 0.14, 0.06, 8, IRON, tx + ox, G + 1.06, tz - 0.32);
    b.box('glow', 0.2, 0.26, 0.2, '#ffd58a', tx + ox, G + 1.24, tz - 0.32);
    b.box('interior', 0.24, 0.06, 0.24, IRON, tx + ox, G + 1.4, tz - 0.32);
  }
  // Benches and stools around the table.
  for (const sz of [-1, 1]) {
    const bz = tz + sz * 1.15;
    b.box('interior', 3.2, 0.12, 0.46, '#6b4b30', tx, G + 0.48, bz);
    b.box('interior', 3.1, 0.08, 0.4, '#7a5534', tx, G + 0.56, bz);
    for (const sx of [-1.2, 1.2]) b.box('interior', 0.34, 0.45, 0.36, '#4f3824', tx + sx, G + 0.23, bz);
    addCollider(collision, tx, bz, 1.62, 0.3, 'castle-prop', false, G + 0.72, G - 0.25);
  }
  // Bunks along the east wall.
  for (let i = 0; i < 3; i++) {
    const bz = -20.8 + i * 3.5;
    b.box('interior', 1.4, 0.34, 2.5, '#5a3c26', 17.95, G + 0.3, bz);
    b.box('interior', 1.28, 0.18, 2.3, '#b9b09a', 17.95, G + 0.56, bz);
    b.box('interior', 1.3, 0.12, 1.55, '#4a5d7a', 17.95, G + 0.69, bz + 0.35);
    b.box('interior', 0.95, 0.15, 0.5, '#e6dfcf', 17.95, G + 0.72, bz - 0.82);
    b.box('interior', 1.4, 1.25, 0.14, '#4a3120', 18.6, G + 0.65, bz - 1.2);
    b.box('interior', 1.4, 0.8, 0.14, '#4a3120', 18.6, G + 0.4, bz + 1.2);
    addCollider(collision, 17.95, bz, 0.75, 1.3, 'castle-prop', false, G + 1.0, G - 0.25);
  }
  // Footlockers between bunks.
  for (const bz of [-18.9, -12.2]) {
    b.box('interior', 0.9, 0.5, 0.6, '#6b4226', 18.15, G + 0.25, bz);
    b.box('interior', 0.94, 0.08, 0.64, GOLD, 18.15, G + 0.46, bz);
    addCollider(collision, 18.15, bz, 0.5, 0.34, 'castle-prop', false, G + 0.65, G - 0.25);
  }
  // Weapon racks on the north wall.
  for (const rx of [13.0, 16.0]) {
    const rk = b.child();
    rk.box('interior', 2.4, 0.12, 0.14, '#5a3d24', 0, 0.68, 0);
    rk.box('interior', 2.4, 0.12, 0.14, '#5a3d24', 0, 1.95, 0);
    for (const sx of [-1.1, 1.1]) rk.box('interior', 0.14, 2.2, 0.14, '#4a3120', sx, 1.1, 0);
    for (let i = 0; i < 4; i++) {
      const x = -0.85 + i * 0.56;
      if (i % 2 === 0) {
        rk.box('interior', 0.08, 2.2, 0.08, '#6e5237', x, 1.12, 0.07);
        rk.box('interior', 0.18, 0.6, 0.06, '#c3c8cd', x, 2.36, 0.07);
        rk.box('interior', 0.3, 0.09, 0.1, GOLD, x, 2.0, 0.07);
      } else {
        rk.box('interior', 0.1, 1.9, 0.1, '#6e5237', x, 1.05, 0.07);
        rk.box('interior', 0.26, 0.42, 0.07, '#c3c8cd', x, 2.1, 0.07);
      }
    }
    b.addLocal(rk, { x: rx, y: G, z: -23.35, ry: 0 });
    addCollider(collision, rx, -23.3, 1.25, 0.3, 'castle-prop', false, G + 2.8, G - 0.25);
  }
  // Shields and banners on the north wall.
  for (const [sx, col] of [[11.0, '#2c4f7c'], [14.5, '#6d2b36'], [17.9, '#2c4f7c']]) {
    b.cyl('interior', 0.42, 0.42, 0.1, 12, col, sx, G + 3.6, -23.65, { rx: Math.PI / 2 });
    b.cyl('interior', 0.48, 0.48, 0.06, 12, GOLD, sx, G + 3.6, -23.61, { rx: Math.PI / 2 });
    b.ico('interior', 0.13, GOLD, sx, G + 3.6, -23.55);
  }
  // Training dummy in the south-east corner.
  const dx = 17.6, dz = -6.6;
  b.cyl('interior', 0.08, 0.1, 1.8, 6, '#6e5237', dx, G + 0.9, dz);
  b.box('interior', 1.2, 0.14, 0.14, '#6e5237', dx, G + 1.5, dz);
  b.cyl('interior', 0.3, 0.26, 0.62, 10, '#c2a979', dx, G + 1.35, dz);
  b.sphere('interior', 0.2, '#c2a979', dx, G + 1.8, dz);
  b.box('interior', 0.4, 0.1, 0.04, '#8f1f2d', dx, G + 1.4, dz + 0.28);
  b.box('interior', 0.04, 0.52, 0.04, '#8f1f2d', dx, G + 1.4, dz + 0.28);
  addCollider(collision, dx, dz, 0.36, 0.36, 'castle-prop', false, G + 1.9, G - 0.25);
  // Small hearth on the west wall (south of the door).
  const fh = b.child();
  fireplace(fh, 'interior', 2.4, 2.3, 0.6, '#8f8778', F2 - G - 0.05, true);
  b.addLocal(fh, { x: 9.72, y: G, z: -11.8, ry: Math.PI / 2 });
  addCollider(collision, 10.12, -11.8, 0.6, 1.65, 'castle-prop', false, G + 2.8, G - 0.25);
  // Barrels and crates in corners.
  for (const [x, z, r] of [[10.6, -21.2, 0.4], [11.55, -22.5, 0.36], [10.55, -6.0, 0.38]]) {
    b.cyl('interior', r * 0.92, r * 0.92, 1.0, 12, '#7a5634', x, G + 0.5, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 12, '#4a4036', x, G + 0.25, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 12, '#4a4036', x, G + 0.78, z);
    addCollider(collision, x, z, r + 0.04, r + 0.04, 'castle-prop', false, G + 1.0, G - 0.2);
  }
  b.box('interior', 0.9, 0.8, 0.9, '#7c5b39', 12.9, G + 0.4, -22.7);
  b.box('interior', 1.0, 0.1, 1.0, '#5f452c', 12.9, G + 0.82, -22.7);
  addCollider(collision, 12.9, -22.7, 0.52, 0.52, 'castle-prop', false, G + 1.0, G - 0.25);
  // Hanging lanterns.
  for (const [lx, lz] of [[12.6, -10.8], [15.6, -19.2], [11.4, -16.8]]) {
    b.cyl('interior', 0.03, 0.03, 1.1, 5, IRON, lx, ceilG - 0.6, lz);
    b.box('interior', 0.34, 0.08, 0.34, IRON, lx, ceilG - 1.24, lz);
    b.box('glow', 0.25, 0.34, 0.25, '#ffd58a', lx, ceilG - 1.44, lz);
    b.box('interior', 0.3, 0.07, 0.3, IRON, lx, ceilG - 1.66, lz);
  }
  // Banner on the east wall between the bunks.
  addBanner(b, 'interior', 18.58, G + 3.3, -10.2, -Math.PI / 2, 1.2, 2.6, '#6d2b36', GOLD, 1);
}

export function buildGroundRooms(b, collision, rng) {
  buildFoyer(b, collision, rng);
  buildKitchen(b, collision, rng);
  buildBallroom(b, collision, rng);
  buildThroneRoom(b, collision, rng);
  buildNorthHall(b, collision, rng);
  buildTreasury(b, collision, rng);
  buildGuardRoom(b, collision, rng);
}
