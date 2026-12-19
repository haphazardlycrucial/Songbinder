/**
 * VillagerModels — baked low-poly people for the four human villages.
 *
 * Every role is one merged geometry with painted vertex colours, drawn with
 * InstancedMesh (one draw call per role for the whole world). Facing is +Z and
 * feet rest at y = 0 so the routine walkers can place them straight on the
 * village plateau.
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { makeRng } from '../core/MathUtils.js';

const SKIN = '#d5a57c';
const SKIN_DARK = '#b9855f';
const BOOT = '#392b1f';
const STEEL = '#9aa2a5';
const WOOD = '#6b4d2e';
const DARK = '#2c2622';

export const VILLAGER_TYPES = ['child', 'farmer', 'crafter', 'merchant', 'guard', 'elder', 'noble'];

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
const ball = (r) => new THREE.IcosahedronGeometry(r, 0);
const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);

function baked(rng, parts) {
  return merge(
    parts.map(({ geo, color, ...transform }) => {
      const g = paint(flatten(geo), color, rng, 0.055);
      place(g, transform);
      return g;
    })
  );
}

/** Legs, boots, arms and a head shared by the adult builds. */
function bodyParts(parts, c) {
  for (const side of [-1, 1]) {
    const x = side * 0.12;
    parts.push({ geo: cyl(0.085, 0.075, 0.78, 6), color: c.pants, x, y: 0.43 });
    parts.push({ geo: box(0.18, 0.15, 0.28), color: c.boot ?? BOOT, x, y: 0.08, z: 0.045 });
    parts.push({ geo: ball(0.095), color: c.sleeve ?? c.tunic, x: side * 0.3, y: 1.28 });
    parts.push({ geo: cyl(0.072, 0.06, 0.44, 6), color: c.sleeve ?? c.tunic, x: side * 0.32, y: 1.04, rz: side * -0.06 });
    parts.push({ geo: ball(0.068), color: SKIN, x: side * 0.335, y: 0.79 });
  }
  parts.push({ geo: box(0.45, 0.52, 0.28), color: c.tunic, y: 1.08 });
  parts.push({ geo: box(0.47, 0.07, 0.3), color: c.belt ?? '#3d2f22', y: 0.86 });
  // Head, nose, eyes and a simple brow shadow.
  parts.push({ geo: new THREE.SphereGeometry(0.145, 8, 6), color: SKIN, y: 1.56, z: 0.01 });
  parts.push({ geo: box(0.045, 0.045, 0.05), color: SKIN, y: 1.55, z: 0.15 });
  for (const side of [-1, 1]) {
    parts.push({ geo: box(0.025, 0.026, 0.012), color: DARK, x: side * 0.052, y: 1.59, z: 0.142 });
    parts.push({ geo: box(0.045, 0.014, 0.014), color: c.hair ?? '#5a402b', x: side * 0.052, y: 1.635, z: 0.14 });
  }
}

function buildChild(rng) {
  const p = [];
  const tunic = '#5f9a91';
  const pants = '#6a5b48';
  for (const side of [-1, 1]) {
    p.push({ geo: cyl(0.075, 0.066, 0.5, 6), color: pants, x: side * 0.105, y: 0.3 });
    p.push({ geo: box(0.155, 0.12, 0.24), color: BOOT, x: side * 0.105, y: 0.06, z: 0.04 });
    p.push({ geo: box(0.115, 0.38, 0.14), color: tunic, x: side * 0.27, y: 0.75, rz: side * -0.08 });
    p.push({ geo: ball(0.06), color: SKIN, x: side * 0.29, y: 0.54 });
  }
  p.push({ geo: box(0.36, 0.4, 0.24), color: tunic, y: 0.79 });
  p.push({ geo: box(0.38, 0.065, 0.26), color: '#9b5a3e', y: 0.62 });
  p.push({ geo: new THREE.SphereGeometry(0.16, 8, 6), color: SKIN, y: 1.15, z: 0.015 });
  p.push({ geo: new THREE.SphereGeometry(0.168, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.52), color: '#7a5534', y: 1.19, z: -0.02 });
  p.push({ geo: box(0.04, 0.04, 0.045), color: SKIN, y: 1.135, z: 0.165 });
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.026, 0.028, 0.012), color: DARK, x: side * 0.057, y: 1.175, z: 0.155 });
  }
  return baked(rng, p);
}

function buildFarmer(rng) {
  const p = [];
  bodyParts(p, { tunic: '#67764a', sleeve: '#7d8a57', pants: '#584b3a', belt: '#4a3624', hair: '#6a4c30' });
  // Dark work vest and straw hat.
  p.push({ geo: box(0.47, 0.46, 0.07), color: '#4a3d2b', y: 1.09, z: -0.13 });
  p.push({ geo: box(0.16, 0.34, 0.04), color: '#4a3d2b', x: -0.16, y: 1.12, z: 0.145 });
  p.push({ geo: box(0.16, 0.34, 0.04), color: '#4a3d2b', x: 0.16, y: 1.12, z: 0.145 });
  p.push({ geo: cyl(0.28, 0.3, 0.045, 9), color: '#d4b263', y: 1.72 });
  p.push({ geo: cyl(0.135, 0.17, 0.16, 8), color: '#c4a052', y: 1.8 });
  p.push({ geo: cyl(0.14, 0.14, 0.035, 8), color: '#8e6b3c', y: 1.685 });
  p.push({ geo: box(0.09, 0.09, 0.05), color: '#5a4630', y: 1.48, z: 0.145 });
  // Pitchfork held upright on the right.
  p.push({ geo: cyl(0.022, 0.028, 1.95, 5), color: WOOD, x: 0.42, y: 0.98, z: 0.08, rz: 0.03 });
  p.push({ geo: box(0.24, 0.045, 0.045), color: STEEL, x: 0.38, y: 1.95, z: 0.08 });
  for (const dx of [-0.1, 0, 0.1]) {
    p.push({ geo: box(0.032, 0.22, 0.032), color: STEEL, x: 0.38 + dx, y: 2.05, z: 0.08 });
  }
  return baked(rng, p);
}

function buildCrafter(rng) {
  const p = [];
  bodyParts(p, { tunic: '#99593b', sleeve: '#b06b48', pants: '#4c4338', hair: '#4a3324' });
  // Leather apron, flat cap and a hammer tucked in the belt.
  p.push({ geo: box(0.34, 0.72, 0.035), color: '#c3ab80', y: 1.0, z: 0.16 });
  p.push({ geo: box(0.1, 0.12, 0.045), color: '#8f7750', x: -0.13, y: 1.25, z: 0.16 });
  p.push({ geo: box(0.1, 0.12, 0.045), color: '#8f7750', x: 0.13, y: 1.25, z: 0.16 });
  p.push({ geo: cyl(0.165, 0.185, 0.085, 8), color: '#5c4631', y: 1.7 });
  p.push({ geo: box(0.27, 0.035, 0.15), color: '#5c4631', y: 1.675, z: 0.13, rx: 0.12 });
  p.push({ geo: cyl(0.022, 0.024, 0.36, 5), color: WOOD, x: 0.26, y: 0.84, z: 0.1, rz: -0.5 });
  p.push({ geo: box(0.18, 0.09, 0.09), color: STEEL, x: 0.36, y: 0.69, z: 0.1, rz: -0.5 });
  // Rolled sleeve cuffs.
  p.push({ geo: cyl(0.076, 0.076, 0.07, 6), color: '#e3d5b8', x: 0.325, y: 0.9, rz: 0.06 });
  p.push({ geo: cyl(0.076, 0.076, 0.07, 6), color: '#e3d5b8', x: -0.325, y: 0.9, rz: -0.06 });
  return baked(rng, p);
}

function buildMerchant(rng) {
  const p = [];
  bodyParts(p, { tunic: '#3e5d7d', sleeve: '#4d7195', pants: '#3d3a43', belt: '#b18a3e', hair: '#5d4129' });
  // Mustard cloak, wide hat, money pouch and a hand basket.
  p.push({ geo: box(0.56, 0.78, 0.075), color: '#b4873e', y: 1.02, z: -0.19 });
  p.push({ geo: box(0.62, 0.17, 0.24), color: '#c1974a', y: 1.36, z: -0.04 });
  p.push({ geo: cyl(0.26, 0.28, 0.045, 9), color: '#3d4e5e', y: 1.72 });
  p.push({ geo: cyl(0.135, 0.17, 0.17, 8), color: '#4a5f73', y: 1.82 });
  p.push({ geo: box(0.32, 0.035, 0.04), color: '#b98a3a', y: 1.735 });
  p.push({ geo: ball(0.09), color: '#8f6a38', x: 0.23, y: 0.84, z: 0.13 });
  p.push({ geo: cyl(0.024, 0.024, 0.36, 5), color: '#6c4d2b', x: 0.23, y: 0.94, z: 0.13 });
  p.push({ geo: box(0.3, 0.24, 0.26), color: '#a57b45', x: -0.42, y: 0.82, z: 0.09 });
  p.push({ geo: box(0.22, 0.05, 0.05), color: '#6c4d2b', x: -0.42, y: 0.97, z: 0.09 });
  p.push({ geo: ball(0.06), color: '#a23f38', x: -0.4, y: 0.9, z: 0.13 });
  return baked(rng, p);
}

function buildGuard(rng) {
  const p = [];
  bodyParts(p, { tunic: '#3f4855', sleeve: '#4d5866', pants: '#353841', belt: '#2b2521', hair: '#413023' });
  // Cuirass, tabard, kettle helm, spear and shield.
  p.push({ geo: box(0.5, 0.4, 0.32), color: '#8b9296', y: 1.17 });
  p.push({ geo: box(0.3, 0.5, 0.035), color: '#9a3f33', y: 1.02, z: 0.165 });
  p.push({ geo: box(0.1, 0.5, 0.04), color: '#d0b06a', y: 1.02, z: 0.17 });
  for (const side of [-1, 1]) {
    p.push({ geo: ball(0.13), color: '#7e868b', x: side * 0.29, y: 1.36 });
  }
  p.push({ geo: cyl(0.15, 0.17, 0.2, 8), color: '#8d9498', y: 1.71 });
  p.push({ geo: cyl(0.24, 0.255, 0.04, 9), color: '#7e8589', y: 1.635 });
  p.push({ geo: cone(0.155, 0.16, 8), color: '#969da1', y: 1.88 });
  p.push({ geo: box(0.035, 0.17, 0.035), color: '#d0b06a', y: 1.84, z: 0.16 });
  // Spear.
  p.push({ geo: cyl(0.026, 0.032, 2.35, 5), color: WOOD, x: 0.4, y: 1.18, z: 0.08 });
  p.push({ geo: cone(0.075, 0.3, 4), color: STEEL, x: 0.4, y: 2.5, z: 0.08 });
  p.push({ geo: box(0.03, 0.24, 0.2), color: '#9a3f33', x: 0.4, y: 2.22, z: -0.09 });
  // Kite shield on the left arm.
  p.push({ geo: box(0.08, 0.58, 0.44), color: '#733b32', x: -0.37, y: 1.06, z: 0.11, rz: 0.05 });
  p.push({ geo: box(0.1, 0.07, 0.46), color: STEEL, x: -0.375, y: 1.32, z: 0.11 });
  p.push({ geo: ball(0.075), color: '#b3b8ba', x: -0.42, y: 1.08, z: 0.11 });
  return baked(rng, p);
}

function buildElder(rng) {
  const p = [];
  // Long robe instead of trousers.
  p.push({ geo: cyl(0.25, 0.35, 1.25, 8), color: '#66586b', y: 0.66 });
  p.push({ geo: cyl(0.36, 0.36, 0.06, 8), color: '#4c4052', y: 0.07 });
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.17, 0.12, 0.26), color: BOOT, x: side * 0.11, y: 0.06, z: 0.05 });
    p.push({ geo: cyl(0.075, 0.062, 0.52, 6), color: '#7a6a7d', x: side * 0.28, y: 1.08, rz: side * -0.1 });
    p.push({ geo: ball(0.066), color: SKIN, x: side * 0.315, y: 0.8 });
  }
  p.push({ geo: box(0.5, 0.23, 0.33), color: '#8a7a60', y: 1.33 });
  p.push({ geo: box(0.46, 0.07, 0.31), color: '#4a3828', y: 1.15 });
  p.push({ geo: new THREE.SphereGeometry(0.145, 8, 6), color: SKIN_DARK, y: 1.54, z: 0.02 });
  p.push({ geo: new THREE.SphereGeometry(0.155, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), color: '#d2cdc2', y: 1.57, z: -0.015 });
  p.push({ geo: cone(0.11, 0.28, 5), color: '#d2cdc2', y: 1.36, z: 0.11, rx: Math.PI });
  p.push({ geo: box(0.04, 0.04, 0.05), color: SKIN_DARK, y: 1.53, z: 0.155 });
  for (const side of [-1, 1]) {
    p.push({ geo: box(0.026, 0.02, 0.012), color: DARK, x: side * 0.052, y: 1.575, z: 0.143 });
  }
  // Walking staff.
  p.push({ geo: cyl(0.026, 0.034, 1.8, 5), color: '#6f5436', x: 0.4, y: 0.9, z: 0.08 });
  p.push({ geo: ball(0.08), color: '#7d6040', x: 0.4, y: 1.8, z: 0.08 });
  return baked(rng, p);
}

function buildNoble(rng) {
  const p = [];
  bodyParts(p, { tunic: '#7c2f3f', sleeve: '#8f3a4b', pants: '#2e2c35', belt: '#c7a34f', boot: '#252027', hair: '#4d3524' });
  // Fine coat, gold trim, short shoulder cape and a feathered cap.
  p.push({ geo: box(0.5, 0.54, 0.32), color: '#6d2837', y: 1.09, z: -0.015 });
  p.push({ geo: box(0.09, 0.54, 0.035), color: '#c7a34f', y: 1.09, z: 0.17 });
  p.push({ geo: box(0.5, 0.07, 0.34), color: '#c7a34f', y: 0.87 });
  p.push({ geo: box(0.57, 0.2, 0.36), color: '#452b4a', y: 1.37, z: -0.04 });
  p.push({ geo: box(0.68, 0.56, 0.075), color: '#4b2d50', y: 1.08, z: -0.22 });
  p.push({ geo: cyl(0.17, 0.17, 0.16, 8), color: '#37243c', y: 1.79 });
  p.push({ geo: cyl(0.26, 0.27, 0.035, 9), color: '#37243c', y: 1.72 });
  p.push({ geo: box(0.07, 0.28, 0.035), color: '#e5d6ad', x: 0.14, y: 1.92, z: 0.02, rz: -0.5 });
  p.push({ geo: ball(0.06), color: SKIN, x: -0.33, y: 0.8, z: 0.06 });
  // Rapier at the left hip.
  p.push({ geo: box(0.035, 0.75, 0.05), color: '#b8bfc1', x: -0.3, y: 0.62, z: 0.06, rz: 0.34 });
  p.push({ geo: box(0.15, 0.045, 0.06), color: '#c7a34f', x: -0.2, y: 0.98, z: 0.06, rz: 0.34 });
  return baked(rng, p);
}

const BUILDERS = {
  child: buildChild,
  farmer: buildFarmer,
  crafter: buildCrafter,
  merchant: buildMerchant,
  guard: buildGuard,
  elder: buildElder,
  noble: buildNoble,
};

/* ---- Winter clothing ---------------------------------------------------
 * A second baked layer per role: wool coat, shoulder mantle, scarf, mittens
 * and a fur cap with ear flaps. Villagers draws it as one extra InstancedMesh
 * per role and fades its shared material in with the winter weight. It is
 * built large enough to cover every hat, helmet and hairdo underneath.
 */
const WINTER_WEAR = {
  child: { coat: '#4f6c7a', cap: '#3c5462', scarf: '#b55a3d' },
  farmer: { coat: '#5a5f4a', cap: '#474c3a', scarf: '#a8442f' },
  crafter: { coat: '#5c4a3c', cap: '#47382c', scarf: '#c58a3a' },
  merchant: { coat: '#3f5066', cap: '#33455a', scarf: '#b28a3e' },
  guard: { coat: '#3f4348', cap: '#32363b', scarf: '#7f2f2a' },
  elder: { coat: '#5c5266', cap: '#4a4053', scarf: '#9c7b4a' },
  noble: { coat: '#4a2c44', cap: '#37243c', scarf: '#c7a34f' },
};
const FUR = '#d8cfbf';
const FUR_DARK = '#b9ad98';

function winterParts(type) {
  const wear = WINTER_WEAR[type] ?? WINTER_WEAR.farmer;
  const p = [];
  const child = type === 'child';
  if (child) {
    // Small build: shorter torso, arms and head.
    p.push({ geo: box(0.48, 0.4, 0.36), color: wear.coat, y: 0.8 });
    p.push({ geo: box(0.56, 0.13, 0.4), color: wear.coat, y: 1.0 });
    p.push({ geo: box(0.32, 0.085, 0.32), color: wear.scarf, y: 1.1 });
    p.push({ geo: box(0.075, 0.28, 0.045), color: wear.scarf, x: 0.11, y: 0.96, z: 0.17, rz: -0.08 });
    for (const side of [-1, 1]) {
      p.push({ geo: cyl(0.062, 0.075, 0.36, 6), color: wear.coat, x: side * 0.275, y: 0.76, rz: side * -0.08 });
      p.push({ geo: ball(0.068), color: wear.scarf, x: side * 0.29, y: 0.555 });
      p.push({ geo: box(0.06, 0.18, 0.15), color: FUR, x: side * 0.2, y: 1.11, z: -0.01 });
    }
    p.push({ geo: cyl(0.19, 0.205, 0.27, 8), color: wear.cap, y: 1.3 });
    p.push({ geo: cyl(0.228, 0.24, 0.07, 9), color: FUR, y: 1.185 });
    p.push({ geo: ball(0.05), color: FUR, y: 1.45 });
    return p;
  }
  // Adult build, sized to swallow every role's hat and helmet.
  p.push({ geo: box(0.62, 0.62, 0.4), color: wear.coat, y: 1.06 });
  p.push({ geo: box(0.72, 0.17, 0.45), color: wear.coat, y: 1.36 });
  p.push({ geo: box(0.71, 0.045, 0.46), color: FUR_DARK, y: 1.275 });
  p.push({ geo: box(0.38, 0.095, 0.37), color: wear.scarf, y: 1.5 });
  p.push({ geo: box(0.09, 0.38, 0.05), color: wear.scarf, x: 0.13, y: 1.31, z: 0.2, rz: -0.07 });
  p.push({ geo: box(0.09, 0.2, 0.055), color: wear.scarf, x: 0.14, y: 1.08, z: 0.21, rz: 0.08 });
  // Fur-trimmed front placket down the coat.
  p.push({ geo: box(0.075, 0.58, 0.03), color: FUR_DARK, y: 1.06, z: 0.215 });
  for (const side of [-1, 1]) {
    // Bulkier sleeves and wool mittens over the bare hands.
    p.push({ geo: cyl(0.088, 0.078, 0.44, 6), color: wear.coat, x: side * 0.32, y: 1.04, rz: side * -0.06 });
    p.push({ geo: ball(0.085), color: wear.scarf, x: side * 0.335, y: 0.79 });
    // Ear flaps.
    p.push({ geo: box(0.065, 0.22, 0.17), color: FUR, x: side * 0.2, y: 1.63, z: -0.01 });
    p.push({ geo: box(0.07, 0.06, 0.19), color: FUR_DARK, x: side * 0.2, y: 1.52, z: -0.01 });
  }
  // Tall fur cap: crown, thick fur brim and a fur top knob.
  p.push({ geo: cyl(0.2, 0.218, 0.38, 8), color: wear.cap, y: 1.87 });
  p.push({ geo: cyl(0.252, 0.262, 0.08, 9), color: FUR, y: 1.74 });
  p.push({ geo: ball(0.062), color: FUR, y: 2.08 });
  return p;
}

const WINTER_CACHE = new Map();

/** One shared baked winter clothing layer per role. */
export function winterVillagerGeometry(type) {
  if (!WINTER_CACHE.has(type)) {
    const rng = makeRng(9700 + VILLAGER_TYPES.indexOf(type) * 67);
    const geo = baked(rng, winterParts(type));
    geo.computeBoundingSphere();
    WINTER_CACHE.set(type, geo);
  }
  return WINTER_CACHE.get(type);
}

const CACHE = new Map();

/** One shared baked geometry per role. */
export function villagerGeometry(type) {
  if (!CACHE.has(type)) {
    const rng = makeRng(9100 + VILLAGER_TYPES.indexOf(type) * 53);
    const geo = (BUILDERS[type] ?? buildFarmer)(rng);
    geo.computeBoundingSphere();
    CACHE.set(type, geo);
  }
  return CACHE.get(type);
}
