/**
 * FarmAnimals — the six kinds of stock, each one baked merged geometry.
 *
 * Every animal is a single flat-shaded mesh built from painted primitives, and
 * the farm draws each kind as one InstancedMesh. Feet sit on y = 0 and the
 * animal faces +Z, so a farm can pose it with one matrix (position, yaw, bob).
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { makeRng } from '../core/MathUtils.js';

/** Wander pace, turn rate and body bob for each kind. */
export const ANIMAL_INFO = {
  cow: { speed: 0.45, turn: 1.8, bob: 0.014 },
  pig: { speed: 0.55, turn: 2.3, bob: 0.02 },
  sheep: { speed: 0.5, turn: 2.0, bob: 0.015 },
  chicken: { speed: 0.85, turn: 3.4, bob: 0.03 },
  duck: { speed: 0.7, turn: 3.0, bob: 0.024 },
  horse: { speed: 0.7, turn: 1.7, bob: 0.018 },
};

let cache = null;

function bake(seed, parts) {
  const rng = makeRng(seed);
  return merge(
    parts.map(({ geo, color, ...transform }) => {
      const g = paint(flatten(geo), color, rng, 0.07);
      place(g, transform);
      return g;
    })
  );
}

function box(w, h, d, color, x, y, z, opts = {}) {
  return { geo: new THREE.BoxGeometry(w, h, d), color, x, y, z, ...opts };
}

function ico(r, color, x, y, z, opts = {}) {
  return { geo: new THREE.IcosahedronGeometry(r, 0), color, x, y, z, ...opts };
}

function cyl(rt, rb, h, seg, color, x, y, z, opts = {}) {
  return { geo: new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, ...opts };
}

function legs(list, color, x, z, h, r, spreadX, spreadZ) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      list.push(cyl(r, r * 1.15, h, 5, color, sx * spreadX, h / 2, z + sz * spreadZ));
    }
  }
}

function cow() {
  const coat = '#d8d0c0';
  const patch = '#7a5138';
  const leg = '#8d8170';
  const horn = '#e8dfc6';
  const snout = '#c99f96';
  const dark = '#3b2c22';
  const parts = [
    box(1.1, 0.8, 1.9, coat, 0, 1.15, 0),
    box(1.12, 0.06, 1.0, patch, 0, 1.57, 0.1),
    box(0.06, 0.45, 0.65, patch, 0.56, 1.15, -0.35),
    box(0.06, 0.35, 0.5, patch, -0.56, 1.15, 0.45),
    box(0.6, 0.55, 0.6, coat, 0, 1.3, 1.08),
    box(0.5, 0.42, 0.5, coat, 0, 1.36, 1.45),
    box(0.38, 0.24, 0.28, snout, 0, 1.24, 1.73),
    box(0.07, 0.07, 0.04, dark, -0.14, 1.44, 1.71),
    box(0.07, 0.07, 0.04, dark, 0.14, 1.44, 1.71),
    box(0.18, 0.1, 0.24, coat, -0.31, 1.5, 1.44),
    box(0.18, 0.1, 0.24, coat, 0.31, 1.5, 1.44),
    cyl(0.035, 0.055, 0.24, 5, horn, -0.2, 1.64, 1.42),
    cyl(0.035, 0.055, 0.24, 5, horn, 0.2, 1.64, 1.42),
    cyl(0.14, 0.15, 0.22, 6, snout, 0, 0.78, -0.25),
    cyl(0.035, 0.02, 0.8, 4, dark, 0, 1.05, -1.0, { rx: 0.32 }),
    box(0.09, 0.18, 0.09, dark, 0, 0.66, -1.13),
  ];
  legs(parts, leg, 0, 0, 0.8, 0.1, 0.38, 0.64);
  return bake(8801, parts);
}

function pig() {
  const skin = '#c9958b';
  const dark = '#a87670';
  const snout = '#d9a79a';
  const parts = [
    ico(0.5, skin, 0, 0.65, 0, { sx: 1.1, sy: 0.9, sz: 1.55 }),
    box(0.46, 0.4, 0.5, skin, 0, 0.7, 0.95),
    box(0.26, 0.2, 0.18, snout, 0, 0.6, 1.22),
    box(0.05, 0.05, 0.03, dark, -0.08, 0.63, 1.31),
    box(0.05, 0.05, 0.03, dark, 0.08, 0.63, 1.31),
    box(0.16, 0.22, 0.1, dark, -0.18, 0.9, 0.88, { rz: 0.35 }),
    box(0.16, 0.22, 0.1, dark, 0.18, 0.9, 0.88, { rz: -0.35 }),
    cyl(0.02, 0.015, 0.3, 4, dark, 0, 0.78, -0.96, { rx: -0.9 }),
    cyl(0.02, 0.02, 0.16, 4, dark, 0, 0.9, -1.1, { rx: 0.6 }),
  ];
  legs(parts, dark, 0, 0, 0.35, 0.07, 0.28, 0.5);
  return bake(8802, parts);
}

function sheep() {
  const wool = '#e4dfd0';
  const woolShade = '#cfc8b6';
  const face = '#4f4438';
  const parts = [
    ico(0.48, wool, 0, 0.88, 0, { sx: 1.05, sy: 0.85, sz: 1.5 }),
    ico(0.36, woolShade, -0.28, 0.98, -0.35),
    ico(0.34, wool, 0.3, 0.92, 0.35),
    ico(0.32, wool, -0.32, 0.85, 0.45),
    ico(0.3, woolShade, 0.3, 0.86, -0.5),
    box(0.32, 0.36, 0.5, face, 0, 0.95, 0.78),
    box(0.1, 0.16, 0.22, face, -0.22, 1.05, 0.72, { rz: 0.5 }),
    box(0.1, 0.16, 0.22, face, 0.22, 1.05, 0.72, { rz: -0.5 }),
    box(0.06, 0.06, 0.03, '#191510', -0.09, 1.0, 1.03),
    box(0.06, 0.06, 0.03, '#191510', 0.09, 1.0, 1.03),
  ];
  legs(parts, face, 0, 0, 0.55, 0.07, 0.28, 0.52);
  return bake(8803, parts);
}

function chicken() {
  const feather = '#e8e1cf';
  const red = '#c04a3a';
  const beak = '#d8a04b';
  const leg = '#c9984f';
  return bake(8804, [
    ico(0.24, feather, 0, 0.34, 0, { sx: 1, sy: 0.92, sz: 1.2 }),
    ico(0.13, feather, 0, 0.61, 0.16),
    box(0.05, 0.1, 0.12, red, 0, 0.73, 0.16),
    box(0.05, 0.08, 0.07, red, 0, 0.54, 0.27),
    cyl(0.01, 0.07, 0.12, 4, beak, 0, 0.6, 0.31, { rx: Math.PI / 2 }),
    box(0.1, 0.22, 0.06, feather, -0.15, 0.42, -0.2, { rz: 0.5 }),
    box(0.1, 0.24, 0.06, feather, 0.15, 0.44, -0.22, { rz: -0.4 }),
    cyl(0.02, 0.02, 0.2, 4, leg, -0.08, 0.1, 0),
    cyl(0.02, 0.02, 0.2, 4, leg, 0.08, 0.1, 0),
  ]);
}

function duck() {
  const feather = '#d9d2bd';
  const bill = '#d8a04b';
  const legs = '#c47c42';
  return bake(8805, [
    ico(0.27, feather, 0, 0.3, 0, { sx: 1, sy: 0.82, sz: 1.3 }),
    cyl(0.09, 0.12, 0.26, 6, feather, 0, 0.49, 0.16),
    ico(0.12, '#6a7c4e', 0, 0.65, 0.2),
    box(0.18, 0.06, 0.2, bill, 0, 0.63, 0.36),
    box(0.12, 0.14, 0.2, feather, 0, 0.34, -0.34, { rx: -0.5 }),
    cyl(0.02, 0.025, 0.16, 4, legs, -0.09, 0.08, 0.02),
    cyl(0.02, 0.025, 0.16, 4, legs, 0.09, 0.08, 0.02),
  ]);
}

function horse() {
  const coat = '#8a5e3c';
  const dark = '#5a3a26';
  const mane = '#3d2a1c';
  const hoof = '#2c2119';
  const parts = [
    box(0.9, 0.85, 2.0, coat, 0, 1.35, 0),
    box(0.5, 0.95, 0.5, coat, 0, 1.75, 0.95, { rx: -0.2 }),
    box(0.44, 0.48, 0.72, coat, 0, 2.12, 1.28),
    box(0.32, 0.3, 0.34, dark, 0, 1.98, 1.63),
    box(0.08, 0.22, 0.14, coat, -0.16, 2.4, 1.14, { rz: 0.25 }),
    box(0.08, 0.22, 0.14, coat, 0.16, 2.4, 1.14, { rz: -0.25 }),
    box(0.1, 0.6, 0.16, mane, 0, 2.15, 1.0),
    box(0.16, 0.12, 0.7, mane, 0, 2.3, 0.7, { rx: -0.4 }),
    cyl(0.06, 0.02, 0.9, 4, mane, 0, 1.55, -1.05, { rx: -0.35 }),
  ];
  legs(parts, dark, 0, 0, 1.0, 0.1, 0.34, 0.7);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(box(0.22, 0.12, 0.24, hoof, sx * 0.34, 0.06, sz * 0.7));
    }
  }
  return bake(8806, parts);
}

const BUILDERS = { cow, pig, sheep, chicken, duck, horse };

export function animalGeometry(kind) {
  if (!cache) cache = new Map();
  if (!cache.has(kind)) {
    const build = BUILDERS[kind];
    if (!build) throw new Error(`FarmAnimals: unknown kind ${kind}`);
    cache.set(kind, build());
  }
  return cache.get(kind);
}
