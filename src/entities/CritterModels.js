/**
 * CritterModels — the small woodland people: squirrel, rabbit and fox.
 *
 * Each is one merged, vertex-coloured mesh (about 300 triangles) so a whole
 * population draws in one instanced call per type. Facing is +Z, the base sits
 * on y = 0, and the animation is a hop or bob of the whole body.
 */
import * as THREE from 'three';
import { box, ball } from './ModelUtils.js';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';

function add(parts, geo, color, transform = {}) {
  const g = flatten(geo);
  place(g, transform);
  paint(g, color, Math.random, 0.04);
  parts.push(g);
}

function squirrelGeo() {
  const parts = [];
  const FUR = '#8f5a33';
  const DARK = '#6b3f23';
  const BELLY = '#d9b98a';
  const EYE = '#1b130d';

  add(parts, box(0.05, 0.09, 0.05), DARK, { x: -0.07, y: 0.045, z: 0.05 });
  add(parts, box(0.05, 0.09, 0.05), DARK, { x: 0.07, y: 0.045, z: 0.05 });
  add(parts, ball(0.1, 0), FUR, { x: -0.07, y: 0.11, z: -0.04, sy: 1.2 });
  add(parts, ball(0.1, 0), FUR, { x: 0.07, y: 0.11, z: -0.04, sy: 1.2 });
  add(parts, ball(0.15, 0), FUR, { y: 0.17, sx: 0.9, sy: 0.95, sz: 1.3 });
  add(parts, ball(0.09, 0), BELLY, { y: 0.14, z: 0.1, sx: 0.8, sy: 0.8, sz: 0.7 });
  add(parts, ball(0.09, 0), FUR, { y: 0.28, z: 0.15 });
  add(parts, new THREE.ConeGeometry(0.032, 0.075, 4), FUR, { x: -0.05, y: 0.36, z: 0.14, rz: 0.16 });
  add(parts, new THREE.ConeGeometry(0.032, 0.075, 4), FUR, { x: 0.05, y: 0.36, z: 0.14, rz: -0.16 });
  add(parts, ball(0.016, 0), EYE, { x: -0.042, y: 0.3, z: 0.225 });
  add(parts, ball(0.016, 0), EYE, { x: 0.042, y: 0.3, z: 0.225 });
  add(parts, ball(0.012, 0), EYE, { y: 0.27, z: 0.238 });
  // The tail is the squirrel: two heavy lobes curving up behind the body.
  add(parts, ball(0.11, 0), DARK, { y: 0.26, z: -0.17, sx: 0.6, sy: 1.55, sz: 0.95, rx: -0.35 });
  add(parts, ball(0.075, 0), FUR, { y: 0.4, z: -0.13, sx: 0.6, sy: 1.1, sz: 0.9, rx: -0.4 });
  add(parts, ball(0.04, 0), BELLY, { y: 0.47, z: -0.1, sx: 0.7, sy: 0.9, sz: 0.8 });
  return merge(parts);
}

function rabbitGeo() {
  const parts = [];
  const FUR = '#9c9483';
  const DARK = '#6f685b';
  const BELLY = '#e6dfce';
  const INNER = '#d8b7a6';
  const EYE = '#1b1712';

  add(parts, box(0.04, 0.08, 0.07), DARK, { x: -0.06, y: 0.04, z: 0.03 });
  add(parts, box(0.04, 0.08, 0.07), DARK, { x: 0.06, y: 0.04, z: 0.03 });
  add(parts, ball(0.13, 0), FUR, { y: 0.16, sx: 0.88, sy: 0.92, sz: 1.35 });
  add(parts, ball(0.08, 0), BELLY, { y: 0.13, z: 0.11, sx: 0.9, sy: 0.8, sz: 0.8 });
  add(parts, ball(0.085, 0), FUR, { y: 0.26, z: 0.17 });
  add(parts, ball(0.04, 0), BELLY, { y: 0.235, z: 0.235, sz: 0.9 });
  add(parts, ball(0.014, 0), EYE, { x: -0.04, y: 0.285, z: 0.235 });
  add(parts, ball(0.014, 0), EYE, { x: 0.04, y: 0.285, z: 0.235 });
  add(parts, ball(0.012, 0), INNER, { y: 0.255, z: 0.26 });
  // Long ears, one slightly cocked.
  add(parts, box(0.035, 0.2, 0.022), FUR, { x: -0.04, y: 0.4, z: 0.13, rx: -0.12, rz: 0.06 });
  add(parts, box(0.035, 0.2, 0.022), FUR, { x: 0.04, y: 0.4, z: 0.13, rx: -0.2, rz: -0.1 });
  add(parts, box(0.018, 0.14, 0.006), INNER, { x: -0.04, y: 0.4, z: 0.143, rx: -0.12, rz: 0.06 });
  add(parts, box(0.018, 0.14, 0.006), INNER, { x: 0.04, y: 0.4, z: 0.143, rx: -0.2, rz: -0.1 });
  add(parts, ball(0.05, 0), '#f4efe2', { y: 0.16, z: -0.19 });
  return merge(parts);
}

function foxGeo() {
  const parts = [];
  const FUR = '#c26a32';
  const DARK = '#4a3022';
  const CREAM = '#efe3c8';
  const EYE = '#1b120c';

  for (const x of [-0.065, 0.065]) {
    for (const z of [-0.11, 0.11]) {
      add(parts, box(0.045, 0.1, 0.05), DARK, { x, y: 0.05, z });
    }
  }
  add(parts, ball(0.13, 0), FUR, { y: 0.2, sx: 0.9, sy: 0.8, sz: 1.4 });
  add(parts, ball(0.07, 0), CREAM, { y: 0.17, z: 0.14, sx: 0.8, sy: 0.8, sz: 0.8 });
  // The head sits proud of the chest and carries the pointed snout.
  add(parts, ball(0.095, 0), FUR, { y: 0.36, z: 0.3 });
  add(parts, ball(0.055, 0), CREAM, { y: 0.32, z: 0.4, sz: 1.7 });
  add(parts, ball(0.022, 0), DARK, { y: 0.32, z: 0.49 });
  add(parts, ball(0.015, 0), EYE, { x: -0.045, y: 0.38, z: 0.36 });
  add(parts, ball(0.015, 0), EYE, { x: 0.045, y: 0.38, z: 0.36 });
  // Tall ears with dark backs.
  add(parts, new THREE.ConeGeometry(0.045, 0.14, 4), FUR, { x: -0.06, y: 0.48, z: 0.28, rz: 0.08 });
  add(parts, new THREE.ConeGeometry(0.045, 0.14, 4), FUR, { x: 0.06, y: 0.48, z: 0.28, rz: -0.08 });
  add(parts, new THREE.ConeGeometry(0.025, 0.08, 4), DARK, { x: -0.06, y: 0.49, z: 0.3, rz: 0.08 });
  add(parts, new THREE.ConeGeometry(0.025, 0.08, 4), DARK, { x: 0.06, y: 0.49, z: 0.3, rz: -0.08 });
  // The brush.
  add(parts, ball(0.1, 0), FUR, { y: 0.22, z: -0.28, sx: 0.55, sy: 0.65, sz: 1.5 });
  add(parts, ball(0.055, 0), CREAM, { y: 0.22, z: -0.46, sx: 0.65, sy: 0.7, sz: 0.8 });
  return merge(parts);
}

function deerGeo() {
  const parts = [];
  const FUR = '#8a603d';
  const DARK = '#5c3e29';
  const BELLY = '#d8c3a2';
  const PALE = '#eadfca';
  const HOOF = '#2b2119';
  const ANTLER = '#cbb992';
  const EYE = '#17110c';

  for (const x of [-0.2, 0.2]) {
    for (const z of [-0.38, 0.4]) {
      add(parts, box(0.095, 0.72, 0.1), FUR, { x, y: 0.36, z });
      add(parts, box(0.105, 0.13, 0.115), HOOF, { x, y: 0.065, z: z + 0.01 });
      add(parts, box(0.11, 0.2, 0.12), DARK, { x, y: 0.64, z });
    }
  }
  add(parts, ball(0.32, 0), FUR, { y: 1.02, sx: 0.9, sy: 0.88, sz: 1.65 });
  add(parts, ball(0.3, 0), FUR, { y: 1.0, z: -0.25, sx: 0.92, sy: 0.9, sz: 1.0 });
  add(parts, ball(0.28, 0), FUR, { y: 1.05, z: 0.28, sx: 0.9, sy: 0.88, sz: 0.95 });
  add(parts, ball(0.23, 0), BELLY, { y: 0.85, z: 0.02, sx: 0.78, sy: 0.6, sz: 1.45 });
  add(parts, ball(0.09, 0), PALE, { y: 1.08, z: -0.57, sx: 0.8, sy: 1.2, sz: 0.8 });
  add(parts, box(0.2, 0.62, 0.22), FUR, { y: 1.34, z: 0.42, rx: 0.38 });
  add(parts, ball(0.16, 0), FUR, { y: 1.68, z: 0.6, sx: 0.85, sy: 0.9, sz: 1.3 });
  add(parts, ball(0.085, 0), BELLY, { y: 1.62, z: 0.78, sz: 1.45 });
  add(parts, ball(0.035, 0), EYE, { y: 1.63, z: 0.89 });
  add(parts, ball(0.022, 0), EYE, { x: -0.1, y: 1.72, z: 0.68 });
  add(parts, ball(0.022, 0), EYE, { x: 0.1, y: 1.72, z: 0.68 });
  add(parts, new THREE.ConeGeometry(0.06, 0.18, 4), FUR, { x: -0.13, y: 1.86, z: 0.52, rz: 0.35 });
  add(parts, new THREE.ConeGeometry(0.06, 0.18, 4), FUR, { x: 0.13, y: 1.86, z: 0.52, rz: -0.35 });
  // Branching antlers.
  for (const s of [-1, 1]) {
    add(parts, box(0.045, 0.52, 0.045), ANTLER, { x: s * 0.13, y: 1.98, z: 0.52, rz: -s * 0.28 });
    add(parts, box(0.035, 0.3, 0.035), ANTLER, { x: s * 0.27, y: 2.08, z: 0.52, rz: s * 0.35 });
    add(parts, box(0.035, 0.26, 0.035), ANTLER, { x: s * 0.2, y: 2.18, z: 0.43, rx: 0.35, rz: s * 0.12 });
  }
  return merge(parts);
}

function wolfGeo() {
  const parts = [];
  const FUR = '#666c6c';
  const DARK = '#3f4546';
  const LIGHT = '#b4b2a6';
  const CREAM = '#d8d0bd';
  const EYE = '#d7b563';
  const NOSE = '#171717';

  for (const x of [-0.16, 0.16]) {
    for (const z of [-0.35, 0.35]) {
      add(parts, box(0.08, 0.52, 0.085), DARK, { x, y: 0.26, z });
      add(parts, box(0.095, 0.08, 0.13), FUR, { x, y: 0.04, z: z + 0.015 });
    }
  }
  add(parts, ball(0.26, 0), FUR, { y: 0.68, sx: 0.82, sy: 0.85, sz: 1.65 });
  add(parts, ball(0.21, 0), FUR, { y: 0.68, z: 0.3, sx: 0.9, sy: 0.9, sz: 0.9 });
  add(parts, ball(0.2, 0), FUR, { y: 0.67, z: -0.3, sx: 0.9, sy: 0.9, sz: 0.9 });
  add(parts, ball(0.16, 0), LIGHT, { y: 0.54, z: 0.05, sx: 0.72, sy: 0.55, sz: 1.35 });
  add(parts, box(0.2, 0.34, 0.22), FUR, { y: 0.88, z: 0.4, rx: 0.25 });
  add(parts, ball(0.2, 0), LIGHT, { y: 0.78, z: 0.36, sx: 0.9, sy: 0.85, sz: 0.7 });
  add(parts, ball(0.16, 0), FUR, { y: 0.98, z: 0.57, sx: 0.95, sy: 0.9, sz: 1.05 });
  add(parts, ball(0.085, 0), CREAM, { y: 0.93, z: 0.74, sz: 1.55 });
  add(parts, ball(0.035, 0), NOSE, { y: 0.95, z: 0.88 });
  add(parts, ball(0.02, 0), EYE, { x: -0.08, y: 1.04, z: 0.67 });
  add(parts, ball(0.02, 0), EYE, { x: 0.08, y: 1.04, z: 0.67 });
  add(parts, new THREE.ConeGeometry(0.055, 0.17, 4), FUR, { x: -0.1, y: 1.16, z: 0.49, rz: 0.15 });
  add(parts, new THREE.ConeGeometry(0.055, 0.17, 4), FUR, { x: 0.1, y: 1.16, z: 0.49, rz: -0.15 });
  // Bushy tail carried low behind the rump.
  add(parts, ball(0.13, 0), DARK, { y: 0.66, z: -0.56, sx: 0.55, sy: 0.55, sz: 1.8, rx: -0.35 });
  add(parts, ball(0.085, 0), LIGHT, { y: 0.59, z: -0.78, sx: 0.55, sy: 0.55, sz: 1.1, rx: -0.35 });
  return merge(parts);
}

function bearGeo() {
  const parts = [];
  const FUR = '#5b4331';
  const DARK = '#3c2b20';
  const LIGHT = '#725741';
  const MUZZLE = '#b39676';
  const NOSE = '#151210';
  const EYE = '#120d09';

  for (const x of [-0.3, 0.3]) {
    for (const z of [-0.36, 0.36]) {
      add(parts, box(0.21, 0.56, 0.23), DARK, { x, y: 0.28, z });
      add(parts, box(0.24, 0.13, 0.28), FUR, { x, y: 0.065, z: z + 0.035 });
    }
  }
  add(parts, ball(0.48, 0), FUR, { y: 0.94, sx: 0.95, sy: 0.92, sz: 1.42 });
  add(parts, ball(0.3, 0), FUR, { y: 1.22, z: 0.18, sx: 0.95, sy: 0.8, sz: 1.1 });
  add(parts, ball(0.3, 0), LIGHT, { y: 0.8, z: 0.04, sx: 0.8, sy: 0.6, sz: 1.2 });
  add(parts, ball(0.36, 0), FUR, { y: 0.94, z: -0.3, sx: 0.9, sy: 0.9, sz: 0.95 });
  add(parts, ball(0.09, 0), DARK, { y: 0.94, z: -0.72 });
  add(parts, ball(0.28, 0), FUR, { y: 1.14, z: 0.48, sx: 0.9, sy: 0.85, sz: 0.85 });
  add(parts, ball(0.25, 0), FUR, { y: 1.3, z: 0.66, sx: 0.95, sy: 0.9, sz: 1.05 });
  add(parts, ball(0.14, 0), MUZZLE, { y: 1.21, z: 0.86, sx: 0.95, sy: 0.78, sz: 1.25 });
  add(parts, ball(0.06, 0), NOSE, { y: 1.25, z: 1.0 });
  add(parts, ball(0.075, 0), FUR, { x: -0.21, y: 1.52, z: 0.56 });
  add(parts, ball(0.075, 0), FUR, { x: 0.21, y: 1.52, z: 0.56 });
  add(parts, ball(0.045, 0), DARK, { x: -0.21, y: 1.53, z: 0.62 });
  add(parts, ball(0.045, 0), DARK, { x: 0.21, y: 1.53, z: 0.62 });
  add(parts, ball(0.026, 0), EYE, { x: -0.12, y: 1.37, z: 0.86 });
  add(parts, ball(0.026, 0), EYE, { x: 0.12, y: 1.37, z: 0.86 });
  return merge(parts);
}

const CACHE = new Map();

/** The six shared geometries, built once. */
export function critterGeometries() {
  if (!CACHE.size) {
    CACHE.set('squirrel', squirrelGeo());
    CACHE.set('rabbit', rabbitGeo());
    CACHE.set('fox', foxGeo());
    CACHE.set('deer', deerGeo());
    CACHE.set('wolf', wolfGeo());
    CACHE.set('bear', bearGeo());
  }
  return CACHE;
}

export function critterMaterial() {
  return new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
}
