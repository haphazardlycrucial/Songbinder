/**
 * KingdomModels.js — baked low-poly people of Crownmere: royalty, courtiers,
 * guards, servants and townsfolk of every ring. Each role is one merged
 * geometry with painted vertex colours, drawn with one InstancedMesh.
 * Standing figures face +Z with feet at y = 0. The seated king and queen use
 * the seat surface as y = 0 (feet reach down toward the dais).
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { makeRng } from '../core/MathUtils.js';

const SKIN = '#d5a57c';
const SKIN_TAN = '#c9956e';
const SKIN_PALE = '#e0c2a2';
const SKIN_DARK = '#a9794f';
const DARK = '#2c2622';
const GOLD = '#c9a44b';
const STEEL = '#9aa2a5';
const STEEL_D = '#7c8488';
const BOOT = '#392b1f';

export const KINGDOM_ROLES = [
  'king', 'queen', 'royal_guard', 'servant', 'cook', 'nobleman', 'noblewoman',
  'merchant', 'artisan', 'townsman', 'townswoman', 'poor_man', 'poor_woman',
  'poor_child', 'stablehand', 'prisoner', 'minstrel',
];

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
const ball = (r) => new THREE.IcosahedronGeometry(r, 0);
const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const sph = (r, ws = 8, hs = 6) => new THREE.SphereGeometry(r, ws, hs);

function baked(rng, parts) {
  return merge(
    parts.map(({ geo, color, ...transform }) => {
      const g = paint(flatten(geo), color, rng, 0.055);
      place(g, transform);
      return g;
    })
  );
}

/* -------------------------------------------------------------------------- */
/*  Standing body helpers                                                      */

function adultBody(parts, c) {
  const boot = c.boot ?? BOOT;
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.085, 0.075, 0.78, 6), color: c.pants, x: side * 0.12, y: 0.43 });
    parts.push({ geo: box(0.18, 0.15, 0.28), color: boot, x: side * 0.12, y: 0.08, z: 0.045 });
    parts.push({ geo: ball(0.095), color: c.sleeve ?? c.tunic, x: side * 0.3, y: 1.28 });
    parts.push({ geo: cyl(0.072, 0.06, 0.44, 6), color: c.sleeve ?? c.tunic, x: side * 0.32, y: 1.04, rz: side * -0.06 });
    parts.push({ geo: ball(0.068), color: c.skin ?? SKIN, x: side * 0.335, y: 0.79 });
  }
  const skin = c.skin ?? SKIN;
  const tw = c.torsoW ?? 0.45;
  parts.push({ geo: box(tw, 0.54, 0.28), color: c.tunic, y: 1.08 });
  parts.push({ geo: box(tw + 0.02, 0.07, 0.3), color: c.belt ?? '#3d2f22', y: 0.85 });
  parts.push({ geo: sphere(0.145), color: skin, y: 1.56, z: 0.01 });
  parts.push({ geo: box(0.045, 0.045, 0.05), color: skin, y: 1.55, z: 0.15 });
  for (const side of [-1, 1]) {
    parts.push({ geo: box(0.025, 0.026, 0.012), color: DARK, x: side * 0.052, y: 1.59, z: 0.142 });
    parts.push({ geo: box(0.045, 0.014, 0.014), color: c.hair ?? '#5a402b', x: side * 0.052, y: 1.635, z: 0.14 });
  }
  if (c.hairCap !== false) {
    parts.push({ geo: new THREE.SphereGeometry(0.158, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), color: c.hair ?? '#5a402b', y: 1.59, z: -0.02 });
  }
}

function sphere(r, ws = 8, hs = 6) {
  return sph(r, ws, hs);
}

function gownBody(parts, c) {
  const skin = c.skin ?? SKIN;
  const dress = c.dress;
  const hem = c.hem ?? dress;
  // Full skirt from waist to the ground.
  parts.push({ geo: cyl(0.24, 0.42, 1.32, 10), color: dress, y: 0.68 });
  parts.push({ geo: cyl(0.44, 0.45, 0.12, 10), color: hem, y: 0.07 });
  parts.push({ geo: cyl(0.42, 0.44, 0.06, 10), color: c.trim ?? hem, y: 0.16 });
  // Feet peeking under the hem.
  for (const side of [-1, 1]) parts.push({ geo: box(0.14, 0.09, 0.26), color: c.shoe ?? BOOT, x: side * 0.11, y: 0.05, z: 0.17 });
  // Bodice and waistband.
  parts.push({ geo: box(0.4, 0.46, 0.25), color: dress, y: 1.3 });
  parts.push({ geo: box(0.42, 0.09, 0.27), color: c.trim ?? GOLD, y: 1.1 });
  // Sleeves and hands.
  for (const side of [-1, 1]) {
    parts.push({ geo: ball(0.105), color: c.sleeve ?? dress, x: side * 0.26, y: 1.43 });
    parts.push({ geo: cyl(0.065, 0.055, 0.44, 6), color: c.sleeve ?? dress, x: side * 0.3, y: 1.16, rz: side * -0.08 });
    parts.push({ geo: ball(0.06), color: skin, x: side * 0.325, y: 0.92 });
  }
  parts.push({ geo: sphere(0.14), color: skin, y: 1.68, z: 0.01 });
  parts.push({ geo: box(0.04, 0.04, 0.045), color: skin, y: 1.67, z: 0.145 });
  for (const side of [-1, 1]) {
    parts.push({ geo: box(0.024, 0.025, 0.012), color: DARK, x: side * 0.05, y: 1.71, z: 0.137 });
    parts.push({ geo: box(0.042, 0.013, 0.014), color: c.hair ?? '#5a402b', x: side * 0.05, y: 1.75, z: 0.135 });
  }
  if (c.hairStyle !== 'bare') {
    parts.push({ geo: new THREE.SphereGeometry(0.152, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.6), color: c.hair ?? '#5a402b', y: 1.71, z: -0.02 });
  }
}

/* -------------------------------------------------------------------------- */
/*  Seated royalty                                                             */

function buildKing(rng) {
  const p = [];
  const crimson = '#7a1f2d';
  const crimsonD = '#5a1622';
  const fur = '#efeae0';
  // Legs: thighs forward, shins down to the dais, pointed royal shoes.
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.22, 0.22, 0.56), color: crimsonD, x: side * 0.17, y: 0.1, z: 0.28 });
    p.push({ geo: box(0.18, 0.56, 0.18), color: '#3a2a1e', x: side * 0.17, y: -0.2, z: 0.52 });
    p.push({ geo: box(0.22, 0.1, 0.2), color: GOLD, x: side * 0.17, y: 0.02, z: 0.52 });
    p.push({ geo: box(0.22, 0.15, 0.32), color: '#3a2a1e', x: side * 0.17, y: -0.44, z: 0.63 });
    p.push({ geo: ball(0.075), color: GOLD, x: side * 0.17, y: -0.42, z: 0.76 });
  }
  // Ermine cape spilling behind and over the shoulders.
  p.push({ geo: box(0.78, 0.86, 0.1), color: fur, y: 0.2, z: -0.25 });
  for (let i = 0; i < 9; i++) {
    p.push({ geo: box(0.055, 0.08, 0.11), color: '#26221f', x: -0.32 + (i % 3) * 0.32, y: 0.5 - Math.floor(i / 3) * 0.28, z: -0.26 });
  }
  p.push({ geo: box(0.84, 0.16, 0.46), color: fur, y: 0.73, z: -0.08 });
  p.push({ geo: box(0.86, 0.07, 0.48), color: GOLD, y: 0.66, z: -0.08 });
  for (const side of [-1, 1]) p.push({ geo: ball(0.115), color: fur, x: side * 0.39, y: 0.74, z: 0.04 });
  // Royal doublet.
  p.push({ geo: box(0.56, 0.6, 0.34), color: crimson, y: 0.44, z: 0.02 });
  p.push({ geo: box(0.1, 0.58, 0.05), color: GOLD, y: 0.44, z: 0.2 });
  p.push({ geo: box(0.035, 0.46, 0.06), color: '#f1e6cc', y: 0.46, z: 0.205 });
  for (const yy of [0.3, 0.44, 0.56]) p.push({ geo: ball(0.03), color: GOLD, x: 0.13, y: yy, z: 0.21 });
  p.push({ geo: box(0.58, 0.09, 0.36), color: GOLD, y: 0.15, z: 0.03 });
  p.push({ geo: ico(0.07), color: '#e7e2d2', y: 0.15, z: 0.22 });
  // Arms resting on the throne arms.
  for (const side of [-1, 1]) {
    p.push({ geo: cyl(0.095, 0.085, 0.34, 6), color: crimson, x: side * 0.35, y: 0.52, z: 0.0 });
    p.push({ geo: box(0.15, 0.13, 0.4), color: crimson, x: side * 0.36, y: 0.35, z: 0.2 });
    p.push({ geo: box(0.16, 0.05, 0.12), color: GOLD, x: side * 0.36, y: 0.36, z: 0.36 });
    p.push({ geo: ball(0.075), color: SKIN, x: side * 0.36, y: 0.35, z: 0.43 });
  }
  // Head, hair and full beard.
  p.push({ geo: sphere(0.17), color: SKIN_PALE, y: 0.98, z: 0.03 });
  p.push({ geo: sphere(0.178, 8, 4), color: '#6a5a4a', y: 1.0, z: -0.02 });
  p.push({ geo: box(0.05, 0.055, 0.055), color: SKIN_PALE, y: 0.97, z: 0.2 });
  p.push({ geo: box(0.28, 0.24, 0.14), color: '#7a6a58', y: 0.84, z: 0.11 });
  p.push({ geo: cone(0.13, 0.2, 6), color: '#7a6a58', y: 0.69, z: 0.13, rx: Math.PI });
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.03, 0.03, 0.014), color: DARK, x: side * 0.06, y: 1.0, z: 0.185 });
    p.push({ geo: box(0.06, 0.018, 0.016), color: '#d8d2c2', x: side * 0.06, y: 1.045, z: 0.18, rz: side * 0.12 });
    p.push({ geo: box(0.06, 0.2, 0.12), color: '#7a6a58', x: side * 0.15, y: 0.9, z: 0.05 });
  }
  // Crown.
  p.push({ geo: cyl(0.185, 0.175, 0.17, 10), color: GOLD, y: 1.19 });
  p.push({ geo: cyl(0.16, 0.17, 0.07, 10), color: crimsonD, y: 1.27 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.push({ geo: cone(0.05, 0.2, 5), color: '#e0bb55', x: Math.sin(a) * 0.16, y: 1.36, z: Math.cos(a) * 0.16 });
    p.push({ geo: ball(0.03), color: '#f1e6cc', x: Math.sin(a) * 0.16, y: 1.47, z: Math.cos(a) * 0.16 });
    p.push({ geo: ball(0.035), color: ['#b43a3a', '#3558a8', '#3a8a5a'][i % 3], x: Math.sin(a) * 0.185, y: 1.19, z: Math.cos(a) * 0.185 });
  }
  p.push({ geo: ico(0.065), color: GOLD, y: 1.42, z: 0.05 });
  return baked(rng, p);
}

function buildQueen(rng) {
  const p = [];
  const blue = '#35407f';
  const blueD = '#252d5e';
  const purple = '#4a2c5c';
  // Spread gown skirt reaching the dais floor.
  p.push({ geo: cyl(0.27, 0.56, 0.72, 12), color: blue, y: -0.2, z: 0.14 });
  p.push({ geo: cyl(0.57, 0.58, 0.12, 12), color: '#d7b55c', y: -0.49, z: 0.14 });
  p.push({ geo: cyl(0.45, 0.53, 0.03, 12), color: '#e7d9b8', y: -0.1, z: 0.14 });
  p.push({ geo: box(0.5, 0.12, 0.5), color: blueD, y: 0.16, z: 0.16 });
  // Over-skirt front panel with gold embroidery.
  p.push({ geo: box(0.26, 0.62, 0.08), color: '#e7d9b8', y: -0.22, z: 0.5, rx: -0.24 });
  p.push({ geo: box(0.08, 0.55, 0.09), color: '#d7b55c', y: -0.22, z: 0.52, rx: -0.24 });
  p.push({ geo: box(0.2, 0.1, 0.09), color: '#d7b55c', y: 0.02, z: 0.55, rx: -0.24 });
  // Cape behind.
  p.push({ geo: box(0.72, 0.8, 0.1), color: purple, y: 0.22, z: -0.26 });
  p.push({ geo: box(0.74, 0.08, 0.12), color: '#d7b55c', y: -0.15, z: -0.26 });
  // Bodice.
  p.push({ geo: box(0.44, 0.52, 0.3), color: blue, y: 0.47, z: 0.02 });
  p.push({ geo: box(0.2, 0.2, 0.06), color: SKIN_PALE, y: 0.62, z: 0.16 });
  p.push({ geo: box(0.3, 0.07, 0.33), color: '#d7b55c', y: 0.71, z: 0.02 });
  p.push({ geo: cone(0.11, 0.2, 4), color: '#7a1f2d', y: 0.2, z: 0.2 });
  // Necklace.
  p.push({ geo: box(0.28, 0.045, 0.045), color: GOLD, y: 0.7, z: 0.18 });
  for (const xx of [-0.09, 0, 0.09]) p.push({ geo: ball(0.032), color: '#f1e6cc', x: xx, y: 0.65, z: 0.185 });
  // Puffed sleeves and folded hands on the lap.
  for (const side of [-1, 1]) {
    p.push({ geo: ball(0.12), color: blue, x: side * 0.3, y: 0.62, z: 0.0 });
    p.push({ geo: ball(0.1), color: '#d7b55c', x: side * 0.33, y: 0.56, z: 0.0 });
    p.push({ geo: cyl(0.075, 0.06, 0.34, 6), color: blue, x: side * 0.3, y: 0.44, z: 0.18 });
    p.push({ geo: box(0.12, 0.11, 0.3), color: blue, x: side * 0.2, y: 0.32, z: 0.32 });
    p.push({ geo: box(0.13, 0.04, 0.09, 4), color: GOLD, x: side * 0.14, y: 0.33, z: 0.34 });
    p.push({ geo: ball(0.065), color: SKIN_PALE, x: side * 0.07, y: 0.32, z: 0.45 });
    p.push({ geo: ball(0.022), color: '#3a2a6a', x: side * 0.29, y: 0.74, z: 0.12 });
  }
  // Head, braided hair, tiara.
  p.push({ geo: sphere(0.155), color: SKIN_PALE, y: 0.99, z: 0.03 });
  p.push({ geo: box(0.04, 0.04, 0.05), color: SKIN_PALE, y: 0.98, z: 0.18 });
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.028, 0.028, 0.013), color: DARK, x: side * 0.056, y: 1.01, z: 0.168 });
    p.push({ geo: box(0.05, 0.012, 0.015), color: '#8a6a4a', x: side * 0.056, y: 1.055, z: 0.16, rz: side * 0.12 });
    // Hair coils with gold nets.
    p.push({ geo: sphere(0.095), color: '#8a5a36', x: side * 0.15, y: 1.02, z: -0.02 });
    p.push({ geo: sphere(0.09), color: '#8a5a36', x: side * 0.17, y: 0.86, z: -0.06 });
    p.push({ geo: ball(0.03), color: GOLD, x: side * 0.18, y: 0.9, z: 0.01 });
    p.push({ geo: ball(0.028), color: '#f1e6cc', x: side * 0.23, y: 0.6, z: 0.11 });
  }
  p.push({ geo: sphere(0.16, 8, 5), color: '#8a5a36', y: 1.05, z: -0.04 });
  p.push({ geo: box(0.22, 0.08, 0.15), color: '#8a5a36', y: 1.16, z: -0.03 });
  // Tiara.
  p.push({ geo: cyl(0.17, 0.16, 0.05, 10), color: GOLD, y: 1.17, z: 0.0 });
  for (let i = -2; i <= 2; i++) {
    p.push({ geo: cone(0.036, i === 0 ? 0.19 : 0.13, 5), color: '#e0bb55', x: i * 0.062, y: 1.24, z: 0.13 - Math.abs(i) * 0.025 });
    p.push({ geo: ball(0.026), color: i === 0 ? '#b43a3a' : '#e7e2d2', x: i * 0.062, y: i === 0 ? 1.36 : 1.32, z: 0.15 - Math.abs(i) * 0.025 });
  }
  p.push({ geo: box(0.06, 0.22, 0.035), color: '#f1e6cc', x: 0.16, y: 1.26, z: -0.08, rz: -0.5 });
  return baked(rng, p);
}

function ico(r) {
  return new THREE.IcosahedronGeometry(r, 0);
}

/* -------------------------------------------------------------------------- */
/*  Castle household                                                           */

function buildRoyalGuard(rng) {
  const p = [];
  adultBody(p, { tunic: '#3f4855', sleeve: '#4d5866', pants: '#2f333c', belt: '#2b2521', hair: '#413023' });
  // Half cape, polished cuirass and fauld.
  p.push({ geo: box(0.62, 0.62, 0.07), color: '#6d2230', y: 1.08, z: -0.2 });
  p.push({ geo: box(0.54, 0.4, 0.34), color: '#9199a0', y: 1.21 });
  p.push({ geo: box(0.5, 0.12, 0.32), color: GOLD, y: 1.04 });
  p.push({ geo: box(0.46, 0.3, 0.3), color: '#7f878d', y: 0.87 });
  p.push({ geo: box(0.1, 0.66, 0.04), color: GOLD, y: 1.12, z: 0.185 });
  p.push({ geo: box(0.34, 0.46, 0.045), color: '#6d2230', y: 1.12, z: 0.175 });
  p.push({ geo: box(0.12, 0.12, 0.05), color: GOLD, y: 1.2, z: 0.2, rz: Math.PI / 4 });
  for (const side of [-1, 1]) {
    p.push({ geo: ball(0.15), color: '#8b9399', x: side * 0.31, y: 1.4 });
    p.push({ geo: cyl(0.082, 0.074, 0.44, 6), color: '#8b9399', x: side * 0.32, y: 1.06, rz: side * -0.06 });
    p.push({ geo: ball(0.085), color: '#8b9399', x: side * 0.335, y: 0.84 });
  }
  // Helmet with visor, comb and crimson plume.
  p.push({ geo: cyl(0.17, 0.19, 0.12, 8), color: '#7f878d', y: 1.68 });
  p.push({ geo: cyl(0.15, 0.17, 0.24, 8), color: '#a2aab0', y: 1.82 });
  p.push({ geo: box(0.24, 0.09, 0.1), color: '#4a5055', y: 1.82, z: 0.15 });
  p.push({ geo: box(0.05, 0.36, 0.44), color: '#b08a3d', y: 2.0, z: -0.02 });
  p.push({ geo: cone(0.11, 0.42, 6), color: '#8f2f3d', y: 2.16, z: -0.24, rx: -1.1 });
  p.push({ geo: cone(0.08, 0.3, 6), color: '#8f2f3d', y: 2.2, z: -0.46, rx: -1.5 });
  p.push({ geo: box(0.04, 0.2, 0.035), color: GOLD, y: 1.84, z: 0.21 });
  // Halberd.
  p.push({ geo: cyl(0.026, 0.034, 2.55, 5), color: '#6b4d2e', x: 0.42, y: 1.28, z: 0.08 });
  p.push({ geo: cone(0.07, 0.32, 4), color: STEEL, x: 0.42, y: 2.72, z: 0.08 });
  p.push({ geo: box(0.36, 0.46, 0.06), color: '#b9c0c4', x: 0.62, y: 2.34, z: 0.08 });
  p.push({ geo: box(0.2, 0.2, 0.07), color: '#b9c0c4', x: 0.5, y: 2.56, z: 0.08, rz: 0.4 });
  p.push({ geo: box(0.36, 0.08, 0.1), color: GOLD, x: 0.42, y: 2.12, z: 0.08 });
  // Kite shield on the left arm.
  p.push({ geo: box(0.08, 0.62, 0.46), color: '#6d2230', x: -0.39, y: 1.04, z: 0.13, rz: 0.05 });
  p.push({ geo: box(0.1, 0.09, 0.48), color: GOLD, x: -0.4, y: 1.32, z: 0.13 });
  p.push({ geo: box(0.1, 0.48, 0.08, 4), color: GOLD, x: -0.4, y: 1.08, z: 0.13 });
  p.push({ geo: ball(0.08), color: '#c3c9cc', x: -0.45, y: 1.1, z: 0.13 });
  return baked(rng, p);
}

function buildServant(rng) {
  const p = [];
  const green = '#315247';
  adultBody(p, { tunic: green, sleeve: '#3d6154', pants: '#3a342c', belt: '#d7cfbd', boot: '#25211d', hair: '#6a4c30', skin: SKIN_TAN });
  // Neat livery: cream apron, white collar, brass buttons, cap.
  p.push({ geo: box(0.34, 0.7, 0.045), color: '#e9e1cf', y: 1.02, z: 0.155 });
  p.push({ geo: box(0.44, 0.36, 0.46), color: '#e9e1cf', y: 0.73, z: 0.0 });
  p.push({ geo: box(0.37, 0.06, 0.05), color: '#cfc5b0', y: 0.86, z: 0.17 });
  for (const yy of [1.18, 1.28]) p.push({ geo: ball(0.028), color: GOLD, x: 0.15, y: yy, z: 0.15 });
  p.push({ geo: box(0.3, 0.09, 0.31), color: '#f1e9d8', y: 1.39 });
  for (const side of [-1, 1]) {
    p.push({ geo: cyl(0.076, 0.076, 0.08, 6), color: '#e9e1cf', x: side * 0.32, y: 0.86, rz: side * -0.06 });
  }
  // Servant's cap and neat bun / short hair.
  p.push({ geo: cyl(0.17, 0.18, 0.1, 8), color: green, y: 1.74 });
  p.push({ geo: box(0.22, 0.035, 0.2), color: green, y: 1.7, z: 0.12 });
  p.push({ geo: ball(0.07), color: GOLD, x: 0.08, y: 1.79, z: 0.05 });
  return baked(rng, p);
}

function buildCook(rng) {
  const p = [];
  adultBody(p, { tunic: '#8c7a5f', sleeve: '#a89373', pants: '#4c4338', belt: '#5e4a35', hair: '#5a402b', torsoW: 0.54, skin: SKIN_TAN });
  // Round belly and huge white apron.
  p.push({ geo: sphere(0.27), color: '#8c7a5f', y: 1.04, z: 0.07 });
  p.push({ geo: box(0.46, 0.74, 0.06), color: '#f0eadb', y: 1.1, z: 0.23 });
  p.push({ geo: cyl(0.3, 0.4, 0.72, 10), color: '#f0eadb', y: 0.68, z: 0.02 });
  p.push({ geo: box(0.46, 0.08, 0.32), color: '#8c7a5f', y: 1.38 });
  p.push({ geo: box(0.06, 0.06, 0.32), color: '#f0eadb', x: -0.18, y: 1.4 });
  p.push({ geo: box(0.06, 0.06, 0.32), color: '#f0eadb', x: 0.18, y: 1.4 });
  // Red neckerchief and moustache.
  p.push({ geo: box(0.36, 0.09, 0.33), color: '#a83a32', y: 1.43, z: 0.02 });
  p.push({ geo: cone(0.11, 0.24, 4), color: '#a83a32', y: 1.31, z: 0.17, rx: Math.PI });
  p.push({ geo: box(0.18, 0.045, 0.055), color: '#6a4c30', y: 1.51, z: 0.155 });
  // Tall white toque.
  p.push({ geo: cyl(0.18, 0.185, 0.1, 8), color: '#f0eadb', y: 1.72 });
  p.push({ geo: cyl(0.165, 0.17, 0.26, 8), color: '#f6f1e4', y: 1.9 });
  p.push({ geo: cylinderOrPuff(), color: '#f6f1e4', y: 2.08 });
  // Rolled sleeves and a wooden spoon at the belt.
  for (const side of [-1, 1]) {
    p.push({ geo: cyl(0.08, 0.08, 0.09, 6), color: '#e3d5b8', x: side * 0.33, y: 0.9, rz: side * -0.06 });
  }
  p.push({ geo: cyl(0.022, 0.03, 0.5, 5), color: '#8a623d', x: 0.27, y: 0.86, z: 0.1, rz: -0.4 });
  p.push({ geo: ball(0.08), color: '#8a623d', x: 0.37, y: 0.61, z: 0.1 });
  return baked(rng, p);
}

function cylinderOrPuff() {
  return new THREE.IcosahedronGeometry(0.21, 1);
}

function buildNobleman(rng) {
  const p = [];
  const violet = '#553778';
  adultBody(p, { tunic: violet, sleeve: '#6b4a92', pants: '#d7cbb4', belt: GOLD, boot: '#2a2229', hair: '#4d3524', torsoW: 0.47 });
  // Puffed trunk hose over pale stockings.
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.24, 0.24, 0.32), color: violet, x: side * 0.12, y: 0.74, z: 0.02 });
    p.push({ geo: box(0.22, 0.05, 0.3), color: GOLD, x: side * 0.12, y: 0.6, z: 0.02 });
    p.push({ geo: box(0.19, 0.3, 0.25), color: '#2a2229', x: side * 0.12, y: 0.28, z: 0.03 });
  }
  // Brocade trim, ruff collar, gold chain.
  p.push({ geo: box(0.09, 0.54, 0.04), color: GOLD, y: 1.09, z: 0.165 });
  p.push({ geo: box(0.49, 0.06, 0.31), color: GOLD, y: 0.87 });
  for (let i = 0; i < 4; i++) p.push({ geo: ball(0.028), color: GOLD, x: 0.14, y: 1.0 + i * 0.1, z: 0.17 });
  p.push({ geo: cyl(0.22, 0.25, 0.1, 10), color: '#f1e9d8', y: 1.4 });
  p.push({ geo: cyl(0.2, 0.24, 0.06, 10), color: '#f1e9d8', y: 1.46 });
  p.push({ geo: box(0.34, 0.06, 0.05), color: GOLD, y: 1.24, z: 0.17 });
  p.push({ geo: ico(0.06), color: GOLD, y: 1.21, z: 0.19 });
  // Short cape with gold edge over one shoulder.
  p.push({ geo: box(0.68, 0.78, 0.075), color: '#2f4f63', y: 1.08, z: -0.22 });
  p.push({ geo: box(0.7, 0.07, 0.09), color: GOLD, y: 0.72, z: -0.22 });
  p.push({ geo: box(0.72, 0.18, 0.37), color: '#2f4f63', y: 1.37, z: -0.04 });
  p.push({ geo: box(0.74, 0.05, 0.38), color: GOLD, y: 1.28, z: -0.04 });
  // Feathered cap and curled moustache.
  p.push({ geo: cyl(0.27, 0.29, 0.045, 10), color: '#2a2440', y: 1.74 });
  p.push({ geo: cyl(0.15, 0.18, 0.17, 8), color: '#332b52', y: 1.83 });
  p.push({ geo: box(0.075, 0.36, 0.035), color: '#e7d9b8', x: 0.19, y: 2.0, z: -0.02, rz: -0.5 });
  p.push({ geo: ico(0.04), color: '#bf3a3a', x: 0.19, y: 1.86, z: 0.04 });
  p.push({ geo: box(0.16, 0.035, 0.045), color: '#4d3524', y: 1.5, z: 0.15 });
  p.push({ geo: cone(0.07, 0.16, 4), color: '#4d3524', y: 1.42, z: 0.15, rx: Math.PI });
  // Rapier at the hip.
  p.push({ geo: box(0.03, 0.82, 0.045), color: '#c3c9cc', x: -0.3, y: 0.6, z: 0.08, rz: 0.32 });
  p.push({ geo: box(0.16, 0.045, 0.06), color: GOLD, x: -0.2, y: 0.98, z: 0.08, rz: 0.32 });
  p.push({ geo: ball(0.045), color: GOLD, x: -0.14, y: 1.08, z: 0.08 });
  return baked(rng, p);
}

function buildNoblewoman(rng) {
  const p = [];
  const green = '#2f6b58';
  gownBody(p, { dress: green, sleeve: '#3f8068', hem: '#245246', trim: '#d7b55c', hair: '#7a5334', skin: SKIN_PALE });
  // Gold-embroidered over-skirt and hanging sleeves.
  p.push({ geo: box(0.3, 0.86, 0.06), color: '#e7d9b8', y: 0.72, z: 0.3, rx: -0.24 });
  p.push({ geo: box(0.09, 0.7, 0.07), color: GOLD, y: 0.72, z: 0.32, rx: -0.24 });
  p.push({ geo: box(0.24, 0.09, 0.08), color: GOLD, y: 1.02, z: 0.25, rx: -0.24 });
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.13, 0.52, 0.22), color: '#3f8068', x: side * 0.4, y: 1.18, z: -0.02, rz: side * 0.12 });
    p.push({ geo: box(0.15, 0.06, 0.24), color: GOLD, x: side * 0.43, y: 0.91, z: -0.02 });
    p.push({ geo: box(0.13, 0.05, 0.26), color: '#f1e9d8', x: side * 0.2, y: 1.5, z: 0.01 });
  }
  // Lace shawl across the shoulders, necklace and fan.
  p.push({ geo: box(0.56, 0.13, 0.34), color: '#e9dfca', y: 1.49, z: 0.0 });
  p.push({ geo: box(0.56, 0.08, 0.36), color: '#d7b55c', y: 1.42, z: 0.0 });
  for (let i = -2; i <= 2; i++) p.push({ geo: ball(0.026), color: '#f3ecdd', x: i * 0.055, y: 1.55, z: 0.145 });
  // Styled hair, jeweled pin and tall plume.
  p.push({ geo: sphere(0.165, 8, 5), color: '#7a5334', y: 1.74, z: -0.04 });
  p.push({ geo: cyl(0.16, 0.17, 0.1, 8), color: '#7a5334', y: 1.84, z: -0.02 });
  p.push({ geo: cyl(0.2, 0.2, 0.04, 10), color: GOLD, y: 1.79, z: -0.01 });
  for (const side of [-1, 1]) {
    p.push({ geo: sphere(0.1), color: '#7a5334', x: side * 0.16, y: 1.68, z: -0.03 });
    p.push({ geo: ball(0.03), color: GOLD, x: side * 0.15, y: 1.81, z: 0.02 });
    p.push({ geo: ball(0.03), color: '#e7e2d2', x: side * 0.3, y: 0.9, z: 0.08 });
  }
  p.push({ geo: box(0.06, 0.34, 0.035), color: '#f1e9d8', x: 0.16, y: 1.98, z: -0.04, rz: -0.45 });
  p.push({ geo: ico(0.04), color: '#bf3a3a', x: 0.15, y: 1.86, z: 0.02 });
  // Folded fan in the left hand.
  p.push({ geo: box(0.03, 0.24, 0.14), color: GOLD, x: -0.35, y: 0.93, z: 0.1, rz: 0.3 });
  p.push({ geo: cone(0.12, 0.25, 5), color: '#e7d9b8', x: -0.36, y: 1.02, z: 0.11, rz: 0.7 });
  return baked(rng, p);
}

/* -------------------------------------------------------------------------- */
/*  Middle ring: trades and townsfolk                                         */

function buildMerchant(rng) {
  const p = [];
  const blue = '#3e5d7d';
  adultBody(p, { tunic: blue, sleeve: '#4d7195', pants: '#3d3a43', belt: '#b18a3e', boot: '#2e2926', hair: '#5d4129', torsoW: 0.48 });
  // Long town coat, fur collar, brass buttons and purse.
  p.push({ geo: box(0.5, 0.42, 0.33), color: '#35526f', y: 0.66, z: 0.0 });
  p.push({ geo: box(0.52, 0.06, 0.35), color: GOLD, y: 0.87 });
  p.push({ geo: box(0.09, 0.58, 0.04), color: '#2c4763', y: 1.08, z: 0.16 });
  for (let i = 0; i < 4; i++) p.push({ geo: ball(0.028), color: GOLD, x: 0.11, y: 0.98 + i * 0.11, z: 0.17 });
  p.push({ geo: box(0.58, 0.12, 0.36), color: '#d8cfbf', y: 1.38, z: 0.0 });
  p.push({ geo: box(0.7, 0.52, 0.08), color: '#b4873e', y: 1.14, z: -0.2 });
  p.push({ geo: ball(0.09), color: '#8f6a38', x: 0.25, y: 0.82, z: 0.16 });
  p.push({ geo: cyl(0.022, 0.022, 0.3, 5), color: '#6c4d2b', x: 0.25, y: 0.98, z: 0.16, rz: 0.2 });
  // Wide hat with a small feather, wallet and sample roll.
  p.push({ geo: cyl(0.26, 0.28, 0.05, 10), color: '#2f4055', y: 1.72 });
  p.push({ geo: cyl(0.14, 0.17, 0.17, 8), color: '#3a4f68', y: 1.82 });
  p.push({ geo: box(0.36, 0.035, 0.05), color: GOLD, y: 1.74, z: 0.02 });
  p.push({ geo: box(0.05, 0.24, 0.03), color: '#d7b55c', x: 0.16, y: 1.94, z: -0.02, rz: -0.4 });
  p.push({ geo: box(0.26, 0.32, 0.08), color: '#7a4c2c', x: -0.3, y: 0.96, z: 0.12, rz: 0.1 });
  p.push({ geo: cyl(0.09, 0.09, 0.52, 8), color: '#a23f38', x: -0.37, y: 0.84, z: 0.04, rz: 0.1 });
  return baked(rng, p);
}

function buildArtisan(rng) {
  const p = [];
  adultBody(p, { tunic: '#99593b', sleeve: '#b06b48', pants: '#4c4338', belt: '#3b2c1f', hair: '#4a3324' });
  // Leather apron with pockets, pencil and rolled cuffs.
  p.push({ geo: box(0.34, 0.5, 0.035), color: '#c3ab80', y: 1.12, z: 0.155 });
  p.push({ geo: box(0.4, 0.5, 0.04), color: '#b69b6d', y: 0.64, z: 0.17 });
  p.push({ geo: box(0.1, 0.18, 0.045), color: '#8f7750', x: -0.11, y: 1.14, z: 0.16 });
  p.push({ geo: box(0.1, 0.14, 0.045), color: '#8f7750', x: 0.11, y: 1.12, z: 0.16 });
  p.push({ geo: box(0.05, 0.05, 0.32), color: '#c3ab80', x: -0.16, y: 1.38, z: 0.0 });
  p.push({ geo: box(0.05, 0.05, 0.32), color: '#c3ab80', x: 0.16, y: 1.38, z: 0.0 });
  for (const side of [-1, 1]) p.push({ geo: cyl(0.076, 0.076, 0.08, 6), color: '#e3d5b8', x: side * 0.32, y: 0.88, rz: side * -0.06 });
  // Flat cap, belt tools and a mallet tucked away.
  p.push({ geo: cyl(0.185, 0.2, 0.085, 8), color: '#5c4631', y: 1.7 });
  p.push({ geo: box(0.28, 0.035, 0.16), color: '#5c4631', y: 1.67, z: 0.14, rx: 0.14 });
  p.push({ geo: cyl(0.022, 0.025, 0.36, 5), color: '#6b4d2e', x: 0.26, y: 0.82, z: 0.1, rz: -0.5 });
  p.push({ geo: box(0.18, 0.09, 0.09), color: STEEL, x: 0.36, y: 0.67, z: 0.1, rz: -0.5 });
  p.push({ geo: box(0.18, 0.12, 0.07), color: '#8f7750', x: -0.25, y: 0.84, z: 0.04 });
  p.push({ geo: box(0.31, 0.045, 0.055), color: '#6a4c30', y: 1.3, z: 0.16, rz: 0.15 });
  // A rolled plan under one arm.
  p.push({ geo: cyl(0.06, 0.06, 0.5, 6), color: '#e3d5b8', x: -0.36, y: 1.02, z: 0.02, rx: 0.3 });
  p.push({ geo: cyl(0.063, 0.063, 0.05, 6), color: '#9a3f33', x: -0.36, y: 1.11, z: 0.23, rx: 0.3 });
  return baked(rng, p);
}

function buildTownsman(rng) {
  const p = [];
  adultBody(p, { tunic: '#6d7a4f', sleeve: '#7f8d5e', pants: '#5a4a3a', belt: '#4a3624', boot: '#3a2c20', hair: '#6a4c30' });
  // Simple wool jerkin, neck scarf and soft cap.
  p.push({ geo: box(0.49, 0.42, 0.31), color: '#4a3d2b', y: 1.12, z: -0.01 });
  p.push({ geo: box(0.1, 0.44, 0.04), color: '#3f3324', y: 1.1, z: 0.16 });
  p.push({ geo: box(0.32, 0.09, 0.3), color: '#8d5a3a', y: 1.39 });
  p.push({ geo: box(0.09, 0.3, 0.045), color: '#8d5a3a', x: 0.11, y: 1.23, z: 0.16, rz: -0.08 });
  p.push({ geo: cyl(0.175, 0.195, 0.11, 8), color: '#4e4030', y: 1.71 });
  p.push({ geo: box(0.2, 0.035, 0.16), color: '#4e4030', y: 1.675, z: 0.12 });
  p.push({ geo: ball(0.085), color: '#7a5a36', x: 0.24, y: 0.83, z: 0.1 });
  return baked(rng, p);
}

function buildTownswoman(rng) {
  const p = [];
  const rose = '#8a5a6e';
  gownBody(p, { dress: rose, sleeve: '#9d6c80', hem: '#6f4658', trim: '#d9c9a8', hair: '#6a4a30', skin: SKIN });
  // Cream apron, folded shawl, kerchief and market basket.
  p.push({ geo: box(0.32, 0.78, 0.055), color: '#e3d8c2', y: 0.7, z: 0.28, rx: -0.24 });
  p.push({ geo: box(0.3, 0.07, 0.06), color: '#cfc2a7', y: 1.06, z: 0.2 });
  p.push({ geo: box(0.46, 0.1, 0.3), color: GOLD, y: 1.09 });
  p.push({ geo: box(0.52, 0.15, 0.33), color: '#d9c9a8', y: 1.45, z: 0.0 });
  p.push({ geo: cone(0.19, 0.34, 5), color: '#cbb997', y: 1.22, z: -0.2, rx: 1.2 });
  p.push({ geo: cyl(0.165, 0.175, 0.12, 9), color: '#e7dcc8', y: 1.76, z: -0.01 });
  p.push({ geo: box(0.1, 0.3, 0.05), color: '#e7dcc8', x: 0.1, y: 1.62, z: -0.14, rz: -0.25 });
  for (const side of [-1, 1]) p.push({ geo: ball(0.03), color: GOLD, x: side * 0.1, y: 1.77, z: 0.16 });
  // Basket hooked over the left arm.
  p.push({ geo: cyl(0.21, 0.15, 0.24, 8), color: '#b08a54', x: -0.45, y: 0.86, z: 0.06 });
  p.push({ geo: cyl(0.22, 0.22, 0.04, 8), color: '#8f6c3e', x: -0.45, y: 0.98, z: 0.06 });
  p.push({ geo: ball(0.09), color: '#c94f3a', x: -0.45, y: 1.02, z: 0.06 });
  p.push({ geo: ball(0.08), color: '#d9a95c', x: -0.36, y: 1.0, z: 0.1 });
  p.push({ geo: cyl(0.025, 0.025, 0.34, 5), color: '#8f6c3e', x: -0.45, y: 1.09, z: 0.06, rz: 0.9 });
  return baked(rng, p);
}

/* -------------------------------------------------------------------------- */
/*  Lower ring: the poor quarter                                                 */

function buildPoorMan(rng) {
  const p = [];
  adultBody(p, { tunic: '#6b6254', sleeve: '#756c5d', pants: '#4e463d', belt: '#9a8763', boot: '#3a2f26', hair: '#4a3a2a', skin: SKIN_TAN });
  // Patched, ragged tunic with torn hem and a thin rope belt.
  p.push({ geo: box(0.2, 0.18, 0.035), color: '#8a7c66', x: -0.11, y: 1.16, z: 0.16 });
  p.push({ geo: box(0.16, 0.14, 0.035), color: '#4e463d', x: 0.12, y: 0.98, z: 0.16 });
  p.push({ geo: box(0.15, 0.14, 0.035), color: '#80715b', x: 0.12, y: 0.6, z: 0.1 });
  p.push({ geo: box(0.14, 0.16, 0.035), color: '#5c5245', x: -0.14, y: 0.7, z: 0.09 });
  for (let i = 0; i < 5; i++) {
    p.push({ geo: box(0.08, 0.16 + (i % 2) * 0.06, 0.035), color: i % 2 ? '#5f574b' : '#746a5c', x: -0.18 + i * 0.09, y: 0.76, z: 0.155 });
  }
  for (const side of [-1, 1]) {
    // Torn trouser ends with wrapped calves.
    p.push({ geo: cyl(0.085, 0.085, 0.1, 6), color: '#b7a98e', x: side * 0.12, y: 0.27 });
    p.push({ geo: box(0.07, 0.16, 0.03), color: '#4e463d', x: side * 0.12, y: 0.5, z: 0.09 });
  }
  // Floppy hood and stubble.
  p.push({ geo: sphere(0.17, 8, 4), color: '#5c5346', y: 1.61, z: -0.03 });
  p.push({ geo: cone(0.1, 0.26, 5), color: '#5c5346', y: 1.66, z: -0.15, rx: 1.1 });
  p.push({ geo: box(0.16, 0.08, 0.05), color: '#6a5c4a', y: 1.49, z: 0.135 });
  return baked(rng, p);
}

function buildPoorWoman(rng) {
  const p = [];
  const dress = '#74645a';
  gownBody(p, { dress, sleeve: '#807063', hem: '#5e5047', trim: '#8a7a6a', hair: '#5a4533', skin: SKIN_TAN });
  // Frayed hem, stained apron and patched skirt.
  p.push({ geo: box(0.26, 0.7, 0.05), color: '#a89982', y: 0.72, z: 0.28, rx: -0.24 });
  p.push({ geo: box(0.18, 0.15, 0.04), color: '#7c7062', x: 0.17, y: 0.54, z: 0.26, rx: -0.24 });
  p.push({ geo: box(0.16, 0.14, 0.04), color: '#6a5d51', x: -0.4, y: 0.5, z: 0.2, ry: 0.6 });
  for (let i = 0; i < 7; i++) {
    const a = -0.5 + i * 0.17;
    p.push({ geo: box(0.1, 0.16 + (i % 2) * 0.07, 0.04), color: i % 2 ? '#65574d' : '#7d6d61', x: Math.sin(a) * 0.41, y: 0.07, z: Math.cos(a) * 0.41, ry: a });
  }
  // Worn shawl wrapped tight and a headscarf.
  p.push({ geo: box(0.5, 0.17, 0.35), color: '#8a7a6e', y: 1.46, z: 0.0 });
  p.push({ geo: box(0.1, 0.34, 0.05), color: '#8a7a6e', x: -0.2, y: 1.3, z: 0.16, rz: 0.12 });
  p.push({ geo: box(0.1, 0.3, 0.05), color: '#8a7a6e', x: 0.2, y: 1.32, z: 0.16, rz: -0.12 });
  p.push({ geo: sphere(0.17, 8, 5), color: '#7a6a5e', y: 1.7, z: -0.03 });
  p.push({ geo: box(0.33, 0.3, 0.12), color: '#7a6a5e', y: 1.55, z: -0.16 });
  p.push({ geo: box(0.07, 0.26, 0.05), color: '#7a6a5e', x: 0.14, y: 1.52, z: 0.08, rz: -0.3 });
  // Small bundle slung at the hip.
  p.push({ geo: ball(0.15), color: '#8f7e66', x: -0.33, y: 0.88, z: -0.06 });
  return baked(rng, p);
}

function buildPoorChild(rng) {
  const p = [];
  const tunic = '#6f6658';
  for (const side of [-1, 1]) {
    p.push({ geo: cyl(0.075, 0.066, 0.5, 6), color: '#595046', x: side * 0.105, y: 0.3 });
    p.push({ geo: cyl(0.075, 0.07, 0.08, 6), color: '#3f362d', x: side * 0.105, y: 0.2 });
    p.push({ geo: box(0.15, 0.11, 0.24), color: SKIN_TAN, x: side * 0.105, y: 0.055, z: 0.05 });
    p.push({ geo: box(0.115, 0.38, 0.14), color: tunic, x: side * 0.27, y: 0.75, rz: side * -0.08 });
    p.push({ geo: cyl(0.055, 0.055, 0.07, 6), color: tunic, x: side * 0.285, y: 0.7, rz: side * -0.08 });
    p.push({ geo: ball(0.06), color: SKIN_TAN, x: side * 0.29, y: 0.54 });
  }
  p.push({ geo: box(0.36, 0.4, 0.24), color: tunic, y: 0.79 });
  for (let i = 0; i < 4; i++) p.push({ geo: box(0.08, 0.13, 0.035), color: i % 2 ? '#847966' : '#575046', x: -0.12 + i * 0.08, y: 0.58, z: 0.125 });
  p.push({ geo: box(0.16, 0.14, 0.035), color: '#8a7c66', x: 0.08, y: 0.9, z: 0.13 });
  p.push({ geo: box(0.38, 0.065, 0.26), color: '#9a8763', y: 0.62 });
  p.push({ geo: box(0.03, 0.2, 0.03), color: '#9a8763', x: 0.14, y: 0.54, z: 0.125, rz: 0.2 });
  // Big head, tousled hair and dirty cheeks.
  p.push({ geo: sphere(0.165), color: SKIN_TAN, y: 1.15, z: 0.015 });
  p.push({ geo: sphere(0.17, 8, 4), color: '#5c4936', y: 1.19, z: -0.02 });
  p.push({ geo: ico(0.07), color: '#5c4936', x: 0.09, y: 1.29, z: 0.04 });
  p.push({ geo: ico(0.06), color: '#5c4936', x: -0.11, y: 1.25, z: -0.02 });
  p.push({ geo: box(0.04, 0.04, 0.045), color: SKIN_TAN, y: 1.13, z: 0.17 });
  for (const side of [-1, 1]) p.push({ geo: box(0.026, 0.028, 0.012), color: DARK, x: side * 0.057, y: 1.175, z: 0.16 });
  p.push({ geo: box(0.06, 0.04, 0.02), color: '#8a6f55', x: 0.09, y: 1.07, z: 0.145 });
  return baked(rng, p);
}

/* -------------------------------------------------------------------------- */
/*  Stables, dungeon and stage                                                 */

function buildStablehand(rng) {
  const p = [];
  adultBody(p, { tunic: '#8a7a56', sleeve: '#9c8b65', pants: '#5c4a35', belt: '#4a3828', boot: '#4a3423', hair: '#7a5a32' });
  // Leather jerkin, straw hat, neckerchief and pitchfork.
  p.push({ geo: box(0.49, 0.46, 0.31), color: '#6a4a2f', y: 1.12, z: 0.0 });
  p.push({ geo: box(0.1, 0.46, 0.04), color: '#573b25', y: 1.1, z: 0.16 });
  p.push({ geo: box(0.32, 0.09, 0.3), color: '#9a3f33', y: 1.39 });
  p.push({ geo: cyl(0.28, 0.3, 0.05, 9), color: '#d4b263', y: 1.73 });
  p.push({ geo: cyl(0.14, 0.17, 0.16, 8), color: '#c4a052', y: 1.82 });
  p.push({ geo: cyl(0.145, 0.145, 0.04, 8), color: '#8e6b3c', y: 1.7 });
  p.push({ geo: box(0.16, 0.05, 0.05), color: '#8e6b3c', y: 1.72, z: 0.05 });
  p.push({ geo: box(0.14, 0.25, 0.06), color: '#c9a858', x: 0.2, y: 1.05, z: 0.17, rz: -0.2 });
  p.push({ geo: cyl(0.024, 0.03, 1.95, 5), color: '#6b4d2e', x: 0.42, y: 0.98, z: 0.06, rz: 0.03 });
  p.push({ geo: box(0.24, 0.045, 0.045), color: STEEL, x: 0.38, y: 1.95, z: 0.06 });
  for (const dx of [-0.1, 0, 0.1]) p.push({ geo: box(0.032, 0.22, 0.032), color: STEEL, x: 0.38 + dx, y: 2.05, z: 0.06 });
  return baked(rng, p);
}

function buildPrisoner(rng) {
  const p = [];
  adultBody(p, { tunic: '#7d776b', sleeve: '#8a8478', pants: '#5f594f', belt: '#6a6254', boot: '#4a4036', hair: '#4a3f33', skin: SKIN_PALE });
  // Torn hem, patches, bare shins and shackles.
  for (let i = 0; i < 4; i++) p.push({ geo: box(0.09, 0.16 + (i % 2) * 0.05, 0.035), color: i % 2 ? '#6a6459' : '#8f887b', x: -0.15 + i * 0.1, y: 0.76, z: 0.155 });
  p.push({ geo: box(0.18, 0.15, 0.035), color: '#97907f', x: 0.1, y: 1.12, z: 0.155 });
  p.push({ geo: box(0.15, 0.14, 0.035), color: '#5f594f', x: -0.12, y: 0.98, z: 0.155 });
  for (const side of [-1, 1]) {
    p.push({ geo: cyl(0.07, 0.065, 0.36, 6), color: SKIN_PALE, x: side * 0.12, y: 0.27 });
    p.push({ geo: cyl(0.09, 0.09, 0.075, 8), color: IRON_C, x: side * 0.12, y: 0.12 });
    p.push({ geo: cyl(0.085, 0.085, 0.07, 8), color: IRON_C, x: side * 0.325, y: 0.8 });
    p.push({ geo: box(0.16, 0.055, 0.17), color: SKIN_PALE, x: side * 0.12, y: 0.43, z: 0.02 });
  }
  // Long unkempt hair and beard.
  p.push({ geo: sphere(0.17, 8, 5), color: '#4a3f33', y: 1.6, z: -0.03 });
  p.push({ geo: box(0.3, 0.5, 0.1), color: '#4a3f33', y: 1.32, z: -0.17 });
  p.push({ geo: box(0.24, 0.22, 0.12), color: '#54483a', y: 1.44, z: 0.11 });
  p.push({ geo: cone(0.11, 0.18, 5), color: '#54483a', y: 1.31, z: 0.13, rx: Math.PI });
  // A short chain slung between the wrist cuffs.
  for (let i = 0; i < 5; i++) p.push({ geo: box(0.035, 0.035, 0.08), color: IRON_C, x: -0.26 + i * 0.055, y: 0.71 + Math.sin(i * 1.3) * 0.04, z: 0.2 });
  return baked(rng, p);
}

const IRON_C = '#55585c';

function buildMinstrel(rng) {
  const p = [];
  const red = '#8f2f3d';
  const teal = '#2f6a78';
  adultBody(p, { tunic: red, sleeve: red, pants: '#3f4a52', belt: GOLD, boot: '#2a2229', hair: '#6a4a30', skin: SKIN });
  // Motley: right half teal, split hose, one teal sleeve.
  p.push({ geo: box(0.225, 0.56, 0.3), color: teal, x: 0.115, y: 1.08, z: 0.0 });
  p.push({ geo: box(0.47, 0.07, 0.32), color: GOLD, y: 0.86 });
  p.push({ geo: box(0.47, 0.07, 0.32), color: GOLD, y: 1.35 });
  p.push({ geo: cyl(0.075, 0.065, 0.46, 6), color: teal, x: 0.32, y: 1.04, rz: -0.06 });
  p.push({ geo: ball(0.1), color: teal, x: 0.3, y: 1.28 });
  p.push({ geo: cyl(0.09, 0.08, 0.6, 6), color: teal, x: 0.12, y: 0.5 });
  p.push({ geo: cyl(0.09, 0.08, 0.6, 6), color: red, x: -0.12, y: 0.5 });
  // Jagged bells on the hem and collar points.
  p.push({ geo: box(0.36, 0.1, 0.36), color: red, y: 1.4, z: 0.0 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p.push({ geo: cone(0.06, 0.2, 4), color: i % 2 ? teal : red, x: Math.sin(a) * 0.25, y: 1.3, z: Math.cos(a) * 0.2 });
    p.push({ geo: ball(0.03), color: GOLD, x: Math.sin(a) * 0.25, y: 1.18, z: Math.cos(a) * 0.2 });
  }
  for (let i = 0; i < 6; i++) p.push({ geo: box(0.07, 0.15, 0.035), color: i % 2 ? teal : red, x: -0.17 + (i % 3) * 0.17, y: 0.72, z: i < 3 ? 0.16 : -0.16 });
  // Floppy beret with a long feather.
  p.push({ geo: sphere(0.2, 8, 5), color: teal, y: 1.8, z: -0.02 });
  p.push({ geo: cyl(0.19, 0.2, 0.07, 9), color: red, y: 1.72 });
  p.push({ geo: box(0.07, 0.46, 0.035), color: '#f1e6cc', x: 0.22, y: 1.96, z: -0.04, rz: -0.62 });
  p.push({ geo: ico(0.05), color: GOLD, x: 0.12, y: 1.84, z: 0.08 });
  p.push({ geo: box(0.16, 0.035, 0.045), color: '#6a4a30', y: 1.5, z: 0.15 });
  p.push({ geo: cone(0.06, 0.14, 4), color: '#6a4a30', y: 1.42, z: 0.14, rx: Math.PI });
  // Lute held across the front.
  p.push({ geo: sphere(0.21, 8, 6), color: '#b58545', x: -0.08, y: 1.04, z: 0.26 });
  p.push({ geo: cyl(0.13, 0.13, 0.07, 10), color: '#d9b06a', x: -0.08, y: 1.04, z: 0.26, rx: Math.PI / 2 });
  p.push({ geo: cyl(0.035, 0.03, 0.42, 6), color: '#6e4c2c', x: 0.22, y: 1.24, z: 0.27, rz: -0.9 });
  p.push({ geo: box(0.08, 0.1, 0.06), color: '#6e4c2c', x: 0.43, y: 1.41, z: 0.27, rz: -0.9 });
  for (let i = 0; i < 3; i++) p.push({ geo: box(0.012, 0.62, 0.012), color: '#f1e6cc', x: 0.06 + i * 0.022, y: 1.12, z: 0.36, rz: -0.9 + i * 0.02 });
  p.push({ geo: cyl(0.1, 0.08, 0.06, 8), color: '#3a2a1e', x: -0.08, y: 1.04, z: 0.36, rx: Math.PI / 2 });
  return baked(rng, p);
}

const BUILDERS = {
  king: buildKing,
  queen: buildQueen,
  royal_guard: buildRoyalGuard,
  servant: buildServant,
  cook: buildCook,
  nobleman: buildNobleman,
  noblewoman: buildNoblewoman,
  merchant: buildMerchant,
  artisan: buildArtisan,
  townsman: buildTownsman,
  townswoman: buildTownswoman,
  poor_man: buildPoorMan,
  poor_woman: buildPoorWoman,
  poor_child: buildPoorChild,
  stablehand: buildStablehand,
  prisoner: buildPrisoner,
  minstrel: buildMinstrel,
};

const CACHE = new Map();

/** One shared baked geometry per role. */
export function kingdomPersonGeometry(role) {
  if (!CACHE.has(role)) {
    const rng = makeRng(8800 + KINGDOM_ROLES.indexOf(role) * 71);
    const geo = (BUILDERS[role] ?? buildTownsman)(rng);
    geo.computeBoundingSphere();
    CACHE.set(role, geo);
  }
  return CACHE.get(role);
}

