/**
 * KingdomDungeon.js — the cell block under the north side of Crownmere
 * Castle: barred cells, straw, chains, torches and the prisoners' quarters.
 */
import * as THREE from 'three';
import { KINGDOM as K, DUNGEON_CELLS } from './KingdomData.js';
import { addCollider, wallRun, openDoorLeaf } from './KingdomCastle.js';

const { D, dunW, dunNorth, dunSouth, dunCeil } = K;
const IRON = '#373533';
const WALL_D = '#6c665c';

function barsAcross(b, collision, x, z, w, h, closed) {
  const hw = w / 2;
  // Two gate posts.
  for (const sx of [-1, 1]) {
    b.box('interior', 0.16, h, 0.2, '#4a453f', x + sx * (hw + 0.05), D + h / 2, z);
    b.ico('interior', 0.1, IRON, x + sx * (hw + 0.05), D + h + 0.05, z);
  }
  if (!closed) {
    // Gate leaf swung out into the corridor.
    openDoorLeaf(b, 'interior', x - hw, z - 0.18, -1.25, w * 0.96, h - 0.08, '#3b3835', IRON);
    return;
  }
  const n = Math.max(5, Math.round(w / 0.24));
  for (let i = 1; i < n; i++) {
    const bx = x - hw + (w * i) / n;
    b.cyl('interior', 0.045, 0.045, h, 6, IRON, bx, D + h / 2, z);
    b.cone('interior', 0.07, 0.16, 5, IRON, bx, D + h + 0.08, z);
  }
  for (const yy of [0.35, h * 0.5, h - 0.25]) {
    b.box('interior', w, 0.075, 0.09, IRON, x, D + yy, z);
  }
  b.box('interior', 0.34, 0.3, 0.14, '#4a453f', x + hw * 0.36, D + 1.12, z + 0.06);
  b.ico('interior', 0.07, '#b08a3d', x + hw * 0.36, D + 1.12, z + 0.15);
  addCollider(collision, x, z, hw, 0.14, 'castle-bars', false, D + h + 0.5, D - 0.3);
}

function wallChains(b, x, y, z, ry, len = 1.5) {
  const c = b.child();
  c.box('interior', 0.22, 0.22, 0.1, '#4a453f', 0, 0, 0.03);
  c.box('interior', 0.1, 0.1, 0.16, IRON, 0, 0, 0.1);
  for (let i = 0; i < Math.round(len / 0.22); i++) {
    c.box('interior', i % 2 ? 0.1 : 0.055, 0.2, i % 2 ? 0.055 : 0.1, IRON, 0.03 * Math.sin(i), -0.16 - i * 0.2, 0.08);
  }
  const ty = -0.16 - Math.round(len / 0.22) * 0.2;
  c.add('interior', new THREE.TorusGeometry(0.12, 0.03, 5, 10), IRON, { x: 0, y: ty, z: 0.08 });
  c.add('interior', new THREE.TorusGeometry(0.1, 0.026, 5, 8), IRON, { x: 0.12, y: ty - 0.14, z: 0.08, rz: 0.4 });
  b.addLocal(c, { x, y, z, ry });
}

function skeleton(b, x, z, ry) {
  const c = b.child();
  const bone = '#d8d2be';
  c.sphere('interior', 0.17, bone, 0, 0.17, -0.55, {}, 8, 6);
  c.box('interior', 0.2, 0.09, 0.16, '#2c2925', 0, 0.15, -0.42);
  c.box('interior', 0.3, 0.08, 0.7, bone, 0, 0.07, 0.0);
  for (let i = 0; i < 4; i++) {
    c.box('interior', 0.5 - i * 0.04, 0.05, 0.06, bone, 0, 0.11, -0.24 + i * 0.15);
    c.box('interior', 0.08, 0.06, 0.52, bone, -0.26 + i * 0.03, 0.04, -0.02, { ry: 0.2 });
    c.box('interior', 0.08, 0.06, 0.52, bone, 0.26 - i * 0.03, 0.04, -0.02, { ry: -0.2 });
  }
  c.box('interior', 0.09, 0.07, 0.55, bone, -0.1, 0.05, 0.6, { ry: 0.25 });
  c.box('interior', 0.09, 0.07, 0.5, bone, 0.12, 0.05, 0.58, { ry: -0.3 });
  c.box('interior', 0.1, 0.05, 0.42, bone, 0.45, 0.04, -0.1, { ry: 0.7 });
  c.box('interior', 0.1, 0.05, 0.42, bone, -0.42, 0.04, 0.05, { ry: -0.6 });
  b.addLocal(c, { x, y: D + 0.01, z, ry });
}

function chainHang(b, x, z, topY, len) {
  const links = Math.round(len / 0.24);
  for (let i = 0; i < links; i++) {
    b.box('interior', i % 2 ? 0.09 : 0.05, 0.2, i % 2 ? 0.05 : 0.09, IRON, x, topY - 0.15 - i * 0.22, z);
  }
  b.cyl('interior', 0.13, 0.06, 0.3, 6, '#8f8677', x, topY - len - 0.3, z);
}

function cellStraw(b, x0, x1, z0, z1, rng, heavy = 0.7) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (rng() < heavy) {
    const px = x0 + 1.0 + rng() * Math.max(0.2, x1 - x0 - 2.0);
    const pz = z0 + 0.8 + rng() * Math.max(0.2, z1 - z0 - 1.6);
    b.box('interior', 1.9, 0.1, 0.95, '#b99a55', px, D + 0.06, pz, { ry: (rng() - 0.5) * 0.4 });
    b.ico('interior', 0.42, '#cdb068', px - 0.4, D + 0.16, pz, { sy: 0.4 }, 1);
    b.ico('interior', 0.34, '#a88947', px + 0.5, D + 0.15, pz + 0.1, { sy: 0.4 }, 1);
  }
  for (let i = 0; i < 7; i++) {
    const sx = x0 + 0.4 + rng() * (x1 - x0 - 0.8);
    const sz = z0 + 0.4 + rng() * (z1 - z0 - 0.8);
    b.box('interior', 0.5 + rng() * 0.4, 0.025, 0.05, '#c2a45d', sx, D + 0.02, sz, { ry: rng() * Math.PI });
  }
  // A wooden bucket or bowl.
  const bx = cx + (rng() - 0.5) * (x1 - x0 - 1.6);
  const bz = cz + (rng() - 0.5) * (z1 - z0 - 1.4);
  b.cyl('interior', 0.2, 0.16, 0.34, 9, '#5e4a32', bx, D + 0.17, bz);
  b.cyl('interior', 0.21, 0.21, 0.045, 9, '#3b2f22', bx, D + 0.34, bz);
}

export function buildDungeon(b, collision, rng) {
  const zFrontN = -15.8;
  const zFrontS = -10.4;
  const topY = D + dunCeil;
  const thick = 0.45;
  const wallOpts = { floorY: D, topY: topY + 0.1, thickness: thick, color: WALL_D, trim: '#4d4841' };

  // Outer walls.
  wallRun(b, collision, { ...wallOpts, axis: 'z', fixed: -dunW - 0.2, from: -24.15, to: -5.65 });
  wallRun(b, collision, { ...wallOpts, axis: 'z', fixed: dunW + 0.2, from: -24.15, to: -5.65 });
  wallRun(b, collision, { ...wallOpts, axis: 'x', fixed: -24.15, from: -dunW - 0.45, to: dunW + 0.45 });
  wallRun(b, collision, { ...wallOpts, axis: 'x', fixed: -5.65, from: -dunW - 0.45, to: dunW + 0.45 });

  // North cell fronts (landing gap between x = 4.2 and 11.2 stays open).
  const northCells = DUNGEON_CELLS.filter((c) => c.id.startsWith('n'));
  wallRun(b, collision, {
    ...wallOpts, axis: 'x', fixed: zFrontN, from: -dunW - 0.1, to: 4.2,
    doors: northCells.slice(0, 2).map((c) => ({ c: c.door.x, w: c.door.w, h: 2.35, arch: false })),
  });
  wallRun(b, collision, {
    ...wallOpts, axis: 'x', fixed: zFrontN, from: 11.2, to: dunW + 0.1,
    doors: [{ c: northCells[2].door.x, w: northCells[2].door.w, h: 2.35, arch: false }],
  });
  for (const c of northCells) barsAcross(b, collision, c.door.x, zFrontN, c.door.w, 2.3, !c.open);
  // South cell fronts: one continuous wall with five barred openings.
  const southCells = DUNGEON_CELLS.filter((c) => c.id.startsWith('s'));
  wallRun(b, collision, {
    ...wallOpts, axis: 'x', fixed: zFrontS, from: -dunW, to: dunW,
    doors: southCells.map((c) => ({ c: c.door.x, w: c.door.w, h: 2.35, arch: false })),
  });
  for (const c of southCells) barsAcross(b, collision, c.door.x, zFrontS, c.door.w, 2.3, !c.open);

  // Cell divider walls.
  wallRun(b, collision, { ...wallOpts, thickness: 0.36, axis: 'z', fixed: -5.6, from: -23.9, to: zFrontN });
  wallRun(b, collision, { ...wallOpts, thickness: 0.36, axis: 'z', fixed: 4.2, from: -23.9, to: zFrontN });
  wallRun(b, collision, { ...wallOpts, thickness: 0.36, axis: 'z', fixed: 11.2, from: -23.9, to: zFrontN });
  for (const fx of [-9.8, -3.4, 3.0, 9.4]) {
    wallRun(b, collision, { ...wallOpts, thickness: 0.36, axis: 'z', fixed: fx, from: zFrontS, to: -5.7 });
  }

  // Floor overlays: dirt, wet patches and scattered straw in the corridor.
  for (let i = 0; i < 16; i++) {
    const x = -15.2 + rng() * 30.4;
    const z = -15.3 + rng() * 4.5;
    if (x > 5.5 && x < 10.2) continue;
    b.box('interior', 1.2 + rng() * 2.0, 0.014, 0.8 + rng() * 1.3, i % 3 ? '#5e584e' : '#514c44', x, D + 0.008, z, { ry: rng() * 0.8 });
  }
  for (const [x, z, w, d] of [[-6.5, -12.0, 1.6, 0.9], [1.8, -14.2, 2.1, 1.0], [13.0, -12.4, 1.4, 0.8], [7.7, -18.0, 1.2, 1.8]]) {
    b.box('interior', w, 0.018, d, '#3b4a4f', x, D + 0.016, z, { ry: rng() * 0.6 });
    b.box('interior', w * 0.5, 0.022, d * 0.4, '#50636a', x + 0.14, D + 0.019, z - 0.08);
  }
  // Dirt track along the corridor.
  b.box('interior', 30.5, 0.012, 2.0, '#5b554b', 0, D + 0.007, -13.1);

  // Dress the cells with straw, chains and bones.
  for (const c of DUNGEON_CELLS) {
    const r = c.rect;
    cellStraw(b, r.x0 + 0.2, r.x1 - 0.2, r.z0 + 0.2, r.z1 - 0.2, rng, 0.85);
    // Chains on a side wall.
    const wallX = r.x0 + 0.24;
    const wallZ = (r.z0 + r.z1) / 2 + (c.id === 'n1' ? -1.0 : 0.8);
    wallChains(b, wallX, D + 2.5, wallZ, Math.PI / 2, 1.3 + rng() * 0.4);
    if (rng() < 0.6) wallChains(b, r.x0 + 0.24, D + 2.5, wallZ + 0.9, Math.PI / 2, 1.1);
    // A second bucket or bowl.
    const bx = r.x0 + 0.8 + rng() * (r.x1 - r.x0 - 1.6);
    const bz = r.z0 + 0.7 + rng() * (r.z1 - r.z0 - 1.4);
    if (rng() < 0.6) {
      b.cyl('interior', 0.24, 0.18, 0.16, 8, '#6d5a3d', bx, D + 0.08, bz);
    } else {
      b.box('interior', 0.85, 0.42, 0.55, '#5a4630', bx, D + 0.21, bz, { ry: rng() });
    }
  }
  // Skeletons in two locked cells.
  skeleton(b, 14.5, -18.0, 0.6);
  skeleton(b, 11.6, -7.5, -0.8);
  // Scratch marks on cell walls (thin pale lines).
  for (let i = 0; i < 5; i++) {
    b.box('interior', 0.03, 0.42, 0.03, '#b9af9b', -5.12, D + 1.25 + (i % 2) * 0.1, -18.0 + i * 0.16, { rx: 0.3 });
    b.box('interior', 0.03, 0.36, 0.03, '#b9af9b', -3.62, D + 1.3 + (i % 2) * 0.08, -8.6 + i * 0.14, { rx: -0.3 });
  }

  // Corridor torches on the cell walls.
  const torches = [
    [-14.6, zFrontN + 0.28, 0], [-12.6, zFrontN + 0.28, 0], [-7.2, zFrontN + 0.28, 0], [2.6, zFrontN + 0.28, 0],
    [-10.8, zFrontS - 0.28, Math.PI], [-4.0, zFrontS - 0.28, Math.PI], [3.2, zFrontS - 0.28, Math.PI], [11.0, zFrontS - 0.28, Math.PI], [14.9, zFrontS - 0.28, Math.PI],
  ];
  for (const [x, z, ry] of torches) {
    const c = b.child();
    c.box('interior', 0.16, 0.55, 0.16, '#3b332a', 0, 0, 0.08, { rx: 0.3 });
    c.box('interior', 0.3, 0.12, 0.3, IRON, 0, 0.25, 0.16);
    c.ico('glow', 0.19, '#ff9c3d', 0, 0.48, 0.16, { sy: 1.3 });
    c.ico('glow', 0.11, '#ffdc8a', 0, 0.44, 0.2);
    b.addLocal(c, { x, y: D + 1.95, z, ry: ry + Math.PI });
  }
  // Heavy west corridor torch above the interrogation table.
  b.box('interior', 0.18, 0.6, 0.18, '#3b332a', -15.88, D + 2.2, -13.1);
  b.box('glow', 0.28, 0.36, 0.28, '#ffb45e', -15.72, D + 2.62, -13.1);

  // Interrogator's table on the west end of the corridor.
  const tx = -12.6, tz = -13.1;
  b.box('interior', 2.5, 0.12, 0.95, '#4a3a2a', tx, D + 0.78, tz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('interior', 0.16, 0.76, 0.16, '#33281d', tx + sx * 1.05, D + 0.38, tz + sz * 0.34);
  b.box('interior', 2.0, 0.33, 0.62, '#352b21', tx, D + 0.55, tz);
  for (const sx of [-0.75, 0.75]) b.box('interior', 0.16, 0.06, 1.0, '#5b5751', tx + sx, D + 0.86, tz);
  for (const sx of [-0.75, 0.75]) b.box('interior', 0.1, 0.32, 0.1, IRON, tx + sx, D + 1.02, tz, { rx: 0.6 });
  // Tools: pincers, blades, a mallet.
  b.box('interior', 0.08, 0.04, 0.62, '#b9bdc2', tx - 0.2, D + 0.86, tz + 0.1, { ry: 0.3 });
  b.box('interior', 0.26, 0.1, 0.16, '#5a4630', tx - 0.34, D + 0.9, tz + 0.02, { ry: 0.3 });
  b.box('interior', 0.07, 0.04, 0.55, '#b9bdc2', tx + 0.4, D + 0.86, tz - 0.12, { ry: -0.4 });
  b.box('interior', 0.22, 0.08, 0.24, '#3f3a35', tx - 0.95, D + 0.88, tz - 0.1, { ry: 0.5 });
  b.box('interior', 0.1, 0.1, 0.42, '#5a4630', tx - 0.95, D + 0.9, tz + 0.1, { ry: 0.8 });
  b.sphere('interior', 0.13, '#d8d2be', tx + 1.0, D + 0.93, tz + 0.16, {}, 7, 5);
  addCollider(collision, tx, tz, 1.3, 0.55, 'castle-prop', false, D + 1.15, D - 0.3);
  // Brazier beside it.
  const brx = -10.2, brz = -14.9;
  b.cyl('interior', 0.2, 0.3, 0.1, 8, IRON, brx, D + 0.05, brz);
  b.cyl('interior', 0.06, 0.1, 0.7, 8, IRON, brx, D + 0.45, brz);
  b.cyl('interior', 0.36, 0.2, 0.26, 10, '#443d36', brx, D + 0.88, brz);
  b.ico('glow', 0.24, '#ff9c3d', brx, D + 1.16, brz, { sy: 1.25 });
  b.ico('glow', 0.13, '#ffd76a', brx, D + 1.12, brz);
  addCollider(collision, brx, brz, 0.34, 0.34, 'castle-prop', false, D + 1.4, D - 0.3);

  // Hanging chains and an iron cage in the corridor.
  chainHang(b, -2.8, -13.0, topY, 1.3);
  chainHang(b, 0.6, -14.3, topY, 0.9);
  chainHang(b, 10.6, -13.2, topY, 1.1);
  // Small cage on the floor near the west cells.
  const cgx = -6.6, cgz = -14.4;
  b.box('interior', 1.5, 0.1, 1.5, '#3f3c38', cgx, D + 0.05, cgz);
  b.box('interior', 1.5, 0.09, 1.5, IRON, cgx, D + 1.85, cgz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('interior', 0.05, 0.05, 1.85, 6, IRON, cgx + sx * 0.7, D + 0.95, cgz + sz * 0.7);
  for (let i = -2; i <= 2; i++) {
    b.cyl('interior', 0.035, 0.035, 1.85, 5, IRON, cgx + i * 0.27, D + 0.95, cgz + 0.7);
    b.cyl('interior', 0.035, 0.035, 1.85, 5, IRON, cgx + 0.7, D + 0.95, cgz + i * 0.27);
    b.cyl('interior', 0.035, 0.035, 1.85, 5, IRON, cgx - 0.7, D + 0.95, cgz + i * 0.27);
    b.cyl('interior', 0.035, 0.035, 1.85, 5, IRON, cgx + i * 0.27, D + 0.95, cgz - 0.7);
  }
  addCollider(collision, cgx, cgz, 0.78, 0.78, 'castle-prop', false, D + 2.0, D - 0.3);

  // Barrels, crates and sacks along the corridor edges and the landing.
  const barrels = [[-15.3, -10.95, 0.4], [15.25, -11.05, 0.42], [13.9, -15.15, 0.36], [3.4, -15.15, 0.38]];
  for (const [x, z, r] of barrels) {
    b.cyl('interior', r * 0.92, r * 0.92, 1.05, 10, '#5c4530', x, D + 0.53, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 10, IRON, x, D + 0.26, z);
    b.cyl('interior', r + 0.02, r + 0.02, 0.1, 10, IRON, x, D + 0.82, z);
    addCollider(collision, x, z, r + 0.05, r + 0.05, 'castle-prop', false, D + 1.1, D - 0.3);
  }
  for (const [x, z, s, ry] of [[-15.3, -14.95, 0.7, 0.2], [-13.8, -22.7, 0.75, 0.1], [13.9, -22.6, 0.7, -0.15], [-9.2, -10.85, 0.62, 0.3]]) {
    b.box('interior', s, s, s, '#5a4630', x, D + s / 2, z, { ry });
    b.box('interior', s + 0.08, 0.1, s + 0.08, '#3f3325', x, D + s - 0.05, z, { ry });
    addCollider(collision, x, z, s * 0.72, s * 0.72, 'castle-prop', false, D + s + 0.05, D - 0.3);
  }
  for (const [x, z, s] of [[5.3, -20.6, 0.5], [10.5, -19.8, 0.42], [-14.9, -12.2, 0.45]]) {
    b.ico('interior', s, '#9a865c', x, D + s * 0.7, z, { sy: 0.85 });
    b.ico('interior', 0.1, '#7d6b47', x, D + s * 1.42, z);
  }
  // Landing straw and a water trough.
  for (let i = 0; i < 4; i++) {
    b.box('interior', 1.5, 0.09, 0.7, '#b0904e', 7.7 + (rng() - 0.5) * 2.4, D + 0.06, -23.2 + rng() * 0.4, { ry: rng() * 1.2 });
  }
  b.box('interior', 1.8, 0.5, 0.7, '#4a3a29', 7.7, D + 0.25, -18.9);
  b.box('interior', 1.6, 0.08, 0.5, '#3b4a4f', 7.7, D + 0.46, -18.9);
  addCollider(collision, 7.7, -18.9, 0.94, 0.4, 'castle-prop', false, D + 0.7, D - 0.3);
  // Glow strip above the stair bottom so the landing reads clearly.
  b.box('glow', 0.9, 0.14, 0.34, '#ffb45e', 7.7, D + 2.62, -22.8);
}
