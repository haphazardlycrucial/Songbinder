/**
 * WildCamp — a wild tribe's camp. One builder, four looks, driven by the camp
 * data in WorldData: the Thornclaw's ring of hide huts, Ashfang's charred
 * lean-tos round a pit of coals, Tidecall's driftwood shelters round a standing
 * pool, and Bonecairn's fur tents round a skull-topped cairn.
 *
 * Same rules as the logging camp: the static scenery merges into one mesh with
 * baked vertex colours, and each fire is a small glow decal plus (optionally) a
 * point light, so a whole camp costs a handful of draw calls. People are not
 * built here; they spawn from WorldData.
 */
import * as THREE from 'three';
import { boulderGeometry, flatten, merge, paint, place } from '../render/GeoUtils.js';
import { makeRng, rngRange, TAU } from '../core/MathUtils.js';

/**
 * One palette per style. `fire` colours the point light, `glow` the ground
 * decal; everything else is painted into the merged mesh.
 */
const STYLES = {
  // Hide, ochre paint and bone: the original Thornclaw look.
  thornclaw: {
    hide: '#8b6a43',
    hideDark: '#6f5233',
    hideLight: '#a5855a',
    pole: '#7a5f3d',
    poleDark: '#5c462b',
    rope: '#b09a6a',
    stone: '#6d665a',
    ash: '#4d4740',
    ember: '#c8542a',
    paint: '#a8472f',
    paint2: '#c08a3a',
    bone: '#d8ccb0',
    log: '#7a5a36',
    reed: '#9c8a5c',
    fire: '#ff9a4a',
    glow: '#ffb066',
    pool: '#6f8f7a',
  },
  // Char, basalt and coal: the burnt camp.
  ember: {
    hide: '#4a4038',
    hideDark: '#332c26',
    hideLight: '#635649',
    pole: '#453a30',
    poleDark: '#2b241f',
    rope: '#8a7452',
    stone: '#39342e',
    ash: '#241f1c',
    ember: '#e0662a',
    paint: '#b23a20',
    paint2: '#d08a34',
    bone: '#cbbfa2',
    log: '#463525',
    reed: '#6f5c41',
    fire: '#ff6a2a',
    glow: '#ff8a3c',
    pool: '#3a2f28',
  },
  // Bleached driftwood, shell and reed: the water camp.
  tide: {
    hide: '#9aa39b',
    hideDark: '#76817a',
    hideLight: '#b9c0b4',
    pole: '#a2957c',
    poleDark: '#7d7462',
    rope: '#cabd9a',
    stone: '#6f7a76',
    ash: '#5a6160',
    ember: '#c2653a',
    paint: '#3f7d84',
    paint2: '#c9b06a',
    bone: '#e6e2d0',
    log: '#8d8271',
    reed: '#b8a878',
    fire: '#ffb878',
    glow: '#ffcf9a',
    pool: '#5f8f90',
  },
  // Pale stone, lichen and fur: the hill camp.
  cairn: {
    hide: '#a89b86',
    hideDark: '#8a7d69',
    hideLight: '#cfc4ad',
    pole: '#857a66',
    poleDark: '#655c4c',
    rope: '#d8cdb4',
    stone: '#8e9095',
    ash: '#6b6a66',
    ember: '#bd6a3a',
    paint: '#6c7d8c',
    paint2: '#b8b06e',
    bone: '#efe8d6',
    log: '#7d7464',
    reed: '#a89c7c',
    fire: '#ffa050',
    glow: '#ffc082',
    pool: '#7f8f8c',
  },
  // Wet reed, peat and black water: the far-north fen camp.
  mire: {
    hide: '#5b6b4a',
    hideDark: '#3f4c36',
    hideLight: '#7d8a5e',
    pole: '#6e6a4a',
    poleDark: '#4a4a36',
    rope: '#9c9866',
    stone: '#4e584e',
    ash: '#2e332c',
    ember: '#b06a3a',
    paint: '#6f7d4a',
    paint2: '#b3a35a',
    bone: '#cfc9a8',
    log: '#4e4a36',
    reed: '#8f9462',
    fire: '#ffb36a',
    glow: '#ffc98a',
    pool: '#222b25',
  },
  // Straw, gold and cream canvas: the bright east camp.
  sun: {
    hide: '#b9975a',
    hideDark: '#8f7444',
    hideLight: '#d8bd82',
    pole: '#8a6b42',
    poleDark: '#6b5132',
    rope: '#d8c39a',
    stone: '#8a806a',
    ash: '#6b6152',
    ember: '#e08a3a',
    paint: '#d9a63a',
    paint2: '#f0d27a',
    bone: '#efe4c6',
    log: '#7d5f3a',
    reed: '#c9b06a',
    fire: '#ffc06a',
    glow: '#ffd89a',
    pool: '#7d9a8a',
  },
  // Dark timber and pale wing cloth: the deep south-west camp.
  moth: {
    hide: '#4a3f4e',
    hideDark: '#332c38',
    hideLight: '#cbbfd2',
    pole: '#564456',
    poleDark: '#3a2f3c',
    rope: '#b9a8c6',
    stone: '#5c5763',
    ash: '#2f2b36',
    ember: '#d08a5a',
    paint: '#8a6aa8',
    paint2: '#d8c8a8',
    bone: '#e8e0d0',
    log: '#4a3a44',
    reed: '#a89ab0',
    fire: '#ffb87a',
    glow: '#ffd0a0',
    pool: '#3a3444',
  },
  // Blue-grey slate, cold chisel marks: the south quarry camp.
  slate: {
    hide: '#6f7a80',
    hideDark: '#4f5a60',
    hideLight: '#9aa6ac',
    pole: '#6a7076',
    poleDark: '#464c52',
    rope: '#b8b4a8',
    stone: '#5c666c',
    ash: '#3f464a',
    ember: '#c07a4a',
    paint: '#5c7d8a',
    paint2: '#b8a86a',
    bone: '#d8d4c4',
    log: '#5c5648',
    reed: '#8a8a76',
    fire: '#ffae62',
    glow: '#ffc48a',
    pool: '#4a5a60',
  },
};

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const ball = (r, seg = 6) => new THREE.SphereGeometry(r, seg, Math.max(3, seg - 2));

/**
 * Tip a geometry about its own X axis before the part is turned to its yaw.
 * `place` applies yaw first and pitch last, so a roof that needs both has to
 * arrive already tilted or it would lean the same way whichever way it faces.
 */
function tilt(geo, rx) {
  return place(geo, { rx });
}

/** A point in a hut's local frame, turned to its yaw and moved to its origin. */
function local(x, z, ry, lx, lz) {
  return { x: x + lx * Math.cos(ry) + lz * Math.sin(ry), z: z - lx * Math.sin(ry) + lz * Math.cos(ry) };
}

/** Paint, place and flatten one part into a vertex-coloured geometry. */
function piece(rng, geo, color, t = {}) {
  const g = paint(flatten(geo), color, rng, 0.1);
  return place(g, t);
}

/** Paint, place and merge a whole section into one geometry. */
function baked(rng, parts) {
  return merge(parts.map(({ geo, color, ...t }) => piece(rng, geo, color, t)));
}

/** A flat ground patch, level, built by hand so it merges like the rest. */
function groundDisc(x, y, z, r, seg = 10) {
  const pos = [];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU;
    const a1 = ((i + 1) / seg) * TAU;
    pos.push(x, y, z);
    pos.push(x + Math.cos(a1) * r, y, z + Math.sin(a1) * r);
    pos.push(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A soft warm disc, painted once and shared by each fire's ground glow. */
const glow = { texture: null };
function glowTexture() {
  if (glow.texture) return glow.texture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 190, 110, 0.85)');
  grad.addColorStop(0.45, 'rgba(255, 140, 60, 0.32)');
  grad.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  glow.texture = new THREE.CanvasTexture(canvas);
  glow.texture.colorSpace = THREE.SRGBColorSpace;
  return glow.texture;
}

/* ------------------------------------------------------------------ */
/* Shelters — one silhouette per tribe                                 */
/* ------------------------------------------------------------------ */

/** Thornclaw: a round hide hut, staked at the base, poles at the crown. */
function hutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  parts.push({ geo: cone(r, h, 7), color: S.hide, x, y: y + h * 0.5 - 0.15, z, ry });
  parts.push({ geo: cyl(r * 0.98, r * 1.02, 0.45, 7), color: S.hideDark, x, y: y + 0.22, z, ry });
  // A painted stripe up one side, so each hut reads as claimed.
  parts.push({ geo: box(0.34, h * 0.62, 0.06), color: rng() > 0.5 ? S.paint2 : S.paint, x, y: y + h * 0.34, z: z + r * 0.62, rx: 0.36 });
  for (let i = 0; i < 4; i++) {
    const a = ry + (i / 4) * TAU + 0.3;
    const lean = rngRange(rng, 0.12, 0.26);
    parts.push({
      geo: cyl(0.04, 0.06, rngRange(rng, 0.9, 1.5), 4),
      color: S.poleDark,
      x: x + Math.cos(a) * 0.18,
      y: y + h + 0.4,
      z: z + Math.sin(a) * 0.18,
      rx: Math.sin(a) * lean,
      rz: -Math.cos(a) * lean,
    });
  }
  if (watch) {
    parts.push({ geo: box(r * 0.9, 0.1, 0.34), color: S.pole, x, y: y + h * 0.72, z: z + r * 0.5 });
    for (let i = 0; i < 6; i++) {
      parts.push({ geo: box(r * 0.8, 0.06, 0.06), color: S.poleDark, x, y: y + 0.3 + i * 0.32, z: z + r * 0.92 - i * 0.09 });
    }
  } else {
    const a = ry;
    parts.push({ geo: cyl(0.05, 0.07, 1.2, 4), color: S.bone, x: x + Math.cos(a) * r * 0.3, y: y + h + 0.5, z: z + Math.sin(a) * r * 0.3 });
    parts.push({ geo: box(0.3, 0.22, 0.22), color: S.bone, x: x + Math.cos(a) * r * 0.3, y: y + h + 1.15, z: z + Math.sin(a) * r * 0.3 });
  }
  return parts;
}

/** Ashfang: a wedged lean-to of charred hide, its seams still glowing. */
function emberHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  // Slimmer and a little lower than the other tribes' shelters, so the charred
  // wedge reads as a lean-to and not as a wall of black.
  const w = r * 1.5;
  const dep = r * 1.3;
  const hh = h * 0.88;
  const beta = Math.atan2(hh, dep / 2);
  const len = Math.hypot(hh, dep / 2);

  // Two charred roof panels falling from the ridge to the ground either side.
  for (const side of [-1, 1]) {
    const c = local(x, z, ry, 0, (side * dep) / 4);
    parts.push({ geo: tilt(box(w, 0.12, len), side * beta), color: side < 0 ? S.hide : S.hideDark, x: c.x, y: y + hh / 2, z: c.z, ry });
    // A skirt of charred hide pegged out along the foot of each panel.
    const foot = local(x, z, ry, 0, (side * dep) / 2);
    parts.push({ geo: box(w * 0.96, 0.3, 0.08), color: S.hideDark, x: foot.x, y: y + 0.16, z: foot.z, ry });
  }

  // The ridge pole, and a stepped hide curtain closing the back gable.
  parts.push({ geo: box(w * 1.04, 0.09, 0.09), color: S.poleDark, x, y: y + hh + 0.02, z, ry });
  for (let i = 0; i < 3; i++) {
    const c = local(x, z, ry, (-w / 2) * 0.94, 0);
    parts.push({
      geo: box(0.1, hh * 0.34, dep * (0.72 - i * 0.2)),
      color: i === 1 ? S.hide : S.hideDark,
      x: c.x,
      y: y + hh * (0.17 + i * 0.3),
      z: c.z,
      ry,
    });
  }
  // Two stakes holding the mouth open.
  for (const side of [-1, 1]) {
    const p = local(x, z, ry, side * w * 0.44, dep * 0.48);
    parts.push({ geo: cyl(0.05, 0.07, hh * 0.95, 4), color: S.pole, x: p.x, y: y + hh * 0.47, z: p.z });
  }

  // Glowing seams at the foot of the panels, and a coal heap at the door.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const c = local(x, z, ry, (i - 1) * 0.62, (side * dep) / 2 + side * 0.06);
      parts.push({ geo: box(0.4, 0.04, 0.06), color: S.ember, x: c.x, y: y + 0.05, z: c.z, ry });
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = ry + (i / 4) * TAU + 0.3;
    parts.push({
      geo: boulderGeometry(rngRange(rng, 0.12, 0.2), 0, rng, 0.4),
      color: i % 2 ? S.ash : S.stone,
      x: x + Math.sin(a) * (w * 0.55 + rng() * 0.3),
      y: y + 0.08,
      z: z + Math.cos(a) * (w * 0.55 + rng() * 0.3),
      sy: 0.5,
    });
  }

  if (watch) {
    // A fire-step: flat rock platform and a ladder of blackened poles.
    const p = local(x, z, ry, 0, dep * 0.55);
    parts.push({ geo: box(r * 1.0, 0.12, 0.4), color: S.stone, x: p.x, y: y + hh * 0.95, z: p.z, ry });
    for (let i = 0; i < 5; i++) {
      const s = local(x, z, ry, 0, dep * 0.9 - i * 0.1);
      parts.push({ geo: box(r * 0.8, 0.06, 0.06), color: S.poleDark, x: s.x, y: y + 0.35 + i * 0.34, z: s.z, ry });
    }
  } else {
    // A beast skull over the ridge, looking out of the door.
    const p = local(x, z, ry, 0, 0);
    parts.push({ geo: ball(0.26, 5), color: S.bone, x: p.x, y: y + hh + 0.2, z: p.z, sy: 0.7, sz: 1.15, ry });
    for (const side of [-1, 1]) {
      parts.push({ geo: cone(0.05, 0.34, 4), color: S.bone, x: p.x + Math.cos(ry) * side * 0.17, y: y + hh + 0.36, z: p.z - Math.sin(ry) * side * 0.17, rz: -side * 0.7 });
    }
  }
  return parts;
}

/** Tidecall: a driftwood lean-to, thatched with reed, shells at the door. */
function tideHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  const w = r * 1.5;
  const dep = r * 1.3;
  const hh = h * 0.82; // the tall side, at the front
  const drop = hh * 0.52; // how far the roof falls away at the back
  const beta = Math.atan2(drop, dep);
  const len = Math.hypot(drop, dep);

  // The roof: one plane of bleached planks, high at the mouth, low at the back.
  parts.push({ geo: tilt(box(w, 0.1, len), -beta), color: S.pole, x, y: y + hh - drop / 2, z, ry });
  for (const side of [-1, 1]) {
    const d = local(x, z, ry, side * w * 0.44, 0);
    parts.push({ geo: tilt(box(w * 0.12, 0.06, len * 0.98), -beta), color: S.poleDark, x: d.x, y: y + hh - drop / 2 + 0.07, z: d.z, ry });
  }

  // Reed thatch, four courses laid along the slope from the mouth to the back.
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    const c = local(x, z, ry, 0, dep * (0.5 - t));
    parts.push({
      geo: tilt(box(w * 0.96, 0.06, len / 4 + 0.05), -beta),
      color: i % 2 ? S.reed : S.hideLight,
      x: c.x,
      y: y + hh - drop * t + 0.08,
      z: c.z,
      ry,
    });
  }

  // Four posts: the two at the mouth tall, the two at the back short.
  for (const side of [-1, 1]) {
    const front = local(x, z, ry, side * w * 0.44, dep * 0.44);
    parts.push({ geo: cyl(0.07, 0.09, hh, 4), color: S.poleDark, x: front.x, y: y + hh * 0.5, z: front.z });
    const back = local(x, z, ry, side * w * 0.44, -dep * 0.44);
    parts.push({ geo: cyl(0.06, 0.08, hh - drop, 4), color: S.pole, x: back.x, y: y + (hh - drop) * 0.5, z: back.z });
  }

  // A hide windbreak on each flank, under the eaves.
  for (const side of [-1, 1]) {
    const wall = local(x, z, ry, side * w * 0.47, 0);
    parts.push({ geo: box(0.08, hh * 0.42, dep * 0.66), color: S.hide, x: wall.x, y: y + hh * 0.3, z: wall.z, ry });
  }

  // Shells strung under the eave, a hide mat and a fire-stone at the door.
  for (let i = 0; i < 3; i++) {
    const p = local(x, z, ry, (i - 1) * 0.4, dep * 0.46);
    parts.push({ geo: ball(0.09, 5), color: S.bone, x: p.x, y: y + hh * 0.9, z: p.z, sy: 0.5 });
  }
  const mat = local(x, z, ry, 0, dep * 0.78);
  parts.push({ geo: box(r * 0.85, 0.03, r * 0.6), color: S.hideLight, x: mat.x, y: y + 0.03, z: mat.z, ry });
  const stone = local(x, z, ry, 0, dep * 0.66);
  parts.push({ geo: boulderGeometry(0.24, 0, rng, 0.4), color: S.stone, x: stone.x, y: y + 0.14, z: stone.z, sy: 0.6 });

  if (watch) {
    // A stilted lookout deck, planked, with a ladder up the side.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = local(x, z, ry, sx * r * 0.6, sz * r * 0.6);
        parts.push({ geo: cyl(0.08, 0.1, 2.6, 5), color: S.poleDark, x: p.x, y: y + 1.3, z: p.z });
      }
    }
    parts.push({ geo: box(r * 1.6, 0.12, r * 1.6), color: S.pole, x, y: y + 2.6, z, ry });
    for (let i = 0; i < 5; i++) {
      const p = local(x, z, ry, 0, dep * 0.9 - i * 0.12);
      parts.push({ geo: box(r * 0.8, 0.06, 0.06), color: S.poleDark, x: p.x, y: y + 0.4 + i * 0.42, z: p.z, ry });
    }
  }
  return parts;
}

/** Bonecairn: a fur tent, pale skirts pegged out, antlers at the crown. */
function cairnHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  parts.push({ geo: cone(r, h, 7), color: S.hide, x, y: y + h * 0.5 - 0.1, z, ry });
  // The fur skirt: pale wedges pegged out round the base.
  for (let i = 0; i < 9; i++) {
    const a = ry + (i / 9) * TAU;
    parts.push({
      geo: cone(0.28, 1.1, 4),
      color: i % 3 === 0 ? S.bone : S.hideLight,
      x: x + Math.cos(a) * r * 0.86,
      y: y + 0.34,
      z: z + Math.sin(a) * r * 0.86,
      rz: Math.cos(a) * 0.55,
      rx: -Math.sin(a) * 0.55,
      sy: 0.8,
    });
  }
  // The crown: a smoke hole ring and forked antler poles.
  parts.push({ geo: cyl(r * 0.16, r * 0.2, 0.3, 6), color: S.poleDark, x, y: y + h + 0.05, z });
  for (let i = 0; i < 3; i++) {
    const a = ry + (i / 3) * TAU;
    const lean = rngRange(rng, 0.18, 0.32);
    parts.push({
      geo: cyl(0.03, 0.05, rngRange(rng, 0.9, 1.4), 4),
      color: S.bone,
      x: x + Math.cos(a) * 0.16,
      y: y + h + 0.55,
      z: z + Math.sin(a) * 0.16,
      rx: Math.sin(a) * lean,
      rz: -Math.cos(a) * lean,
    });
    parts.push({ geo: cone(0.04, 0.3, 4), color: S.bone, x: x + Math.cos(a) * 0.3, y: y + h + 1.1, z: z + Math.sin(a) * 0.3, rz: -Math.cos(a) * 0.5 });
  }
  // A bone stake and a painted panel at the door.
  parts.push({ geo: cyl(0.04, 0.06, 1.3, 4), color: S.bone, x: x + Math.cos(ry) * r * 0.7, y: y + 0.65, z: z - Math.sin(ry) * r * 0.7, rz: 0.12 });
  parts.push({ geo: box(0.5, 0.42, 0.05), color: S.paint, x: x + Math.cos(ry) * r * 0.42, y: y + h * 0.4, z: z - Math.sin(ry) * r * 0.42, ry });
  if (watch) {
    // A stone platform, stacked, and a ladder of lashed poles.
    parts.push({ geo: box(r * 1.0, 0.16, 0.5), color: S.stone, x, y: y + h * 0.92, z: z + r * 0.55 });
    parts.push({ geo: box(r * 0.7, 0.16, 0.3), color: S.stone, x, y: y + h * 1.02, z: z + r * 0.42 });
    for (let i = 0; i < 5; i++) {
      parts.push({ geo: box(r * 0.8, 0.06, 0.06), color: S.poleDark, x, y: y + 0.42 + i * 0.38, z: z + r * 0.98 - i * 0.11 });
    }
  }
  return parts;
}

/* ------------------------------------------------------------------ */
/* The middle of a camp                                                 */
/* ------------------------------------------------------------------ */

/** Thornclaw: a low gabled long house, and the fire ring in front of it. */
function thornclawHeart(rng, S, d, world, built, fire) {
  const rx = d.x;
  const rz = d.z - 1.2;
  const ry = world.heightAt(rx, rz);
  const w = 6.4;
  const len = 4.6;
  const wallH = 1.5;
  const parts = [];
  for (const side of [-1, 1]) {
    parts.push({ geo: box(w, 1.0, 0.1), color: S.hide, x: rx, y: ry + wallH * 0.5, z: rz + side * len * 0.5 });
    parts.push({ geo: box(w * 1.04, 0.12, len * 0.82), color: side < 0 ? S.hideLight : S.hideDark, x: rx, y: ry + wallH + 0.7, z: rz + side * len * 0.24, rx: side * 0.72 });
    parts.push({ geo: box(0.1, 1.5, len), color: S.hideDark, x: rx + side * w * 0.5, y: ry + wallH * 0.5, z: rz });
  }
  parts.push({ geo: box(w * 1.06, 0.12, 0.12), color: S.poleDark, x: rx, y: ry + wallH + 1.42, z: rz });
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.06, 0.08, wallH + 1.5, 4), color: S.poleDark, x: rx + side * w * 0.5, y: ry + (wallH + 1.5) * 0.5, z: rz });
  }
  parts.push({ geo: box(0.9, 1.1, 0.05), color: S.paint, x: rx, y: ry + 0.55, z: rz + len * 0.5 + 0.04 });
  for (let i = 0; i < 3; i++) {
    parts.push({
      geo: box(0.7, 0.9, 0.04),
      color: i === 1 ? S.hideLight : S.hide,
      x: rx + (i - 1) * 1.5,
      y: ry + wallH * 0.55,
      z: rz + len * 0.5 + 0.08,
      rz: rngRange(rng, -0.08, 0.08),
    });
  }
  built.push(baked(rng, parts));
  world.collision.addBox(rx, rz, w * 0.5 + 0.15, len * 0.5 + 0.1, 'tribe-hall');

  // The middle fire: stone ring, ash, coal, skull poles.
  const fx = d.x;
  const fz = d.z + 2.5;
  const fy = world.heightAt(fx, fz);
  const ring = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rngRange(rng, -0.05, 0.05);
    ring.push({
      geo: boulderGeometry(rngRange(rng, 0.2, 0.32), 0, rng, 0.4),
      color: S.stone,
      x: fx + Math.cos(a) * 1.05,
      y: fy + 0.1,
      z: fz + Math.sin(a) * 1.05,
      ry: rng() * TAU,
      sy: 0.6,
    });
  }
  ring.push({ geo: groundDisc(fx, fy + 0.06, fz, 1.0, 10), color: S.ash });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.4;
    ring.push({ geo: cyl(0.07, 0.09, 1.2, 5), color: S.poleDark, x: fx + Math.cos(a) * 0.3, y: fy + 0.35, z: fz + Math.sin(a) * 0.3, rx: Math.sin(a) * 1.15, rz: -Math.cos(a) * 1.15 });
  }
  ring.push({ geo: cone(0.42, 0.5, 5), color: S.ember, x: fx, y: fy + 0.22, z: fz });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 1.1;
    const px = fx + Math.cos(a) * 2.6;
    const pz = fz + Math.sin(a) * 2.6;
    const py = world.heightAt(px, pz);
    ring.push({ geo: cyl(0.06, 0.09, 2.1, 4), color: S.pole, x: px, y: py + 1.05, z: pz });
    ring.push({ geo: box(0.34, 0.3, 0.3), color: S.bone, x: px, y: py + 2.0, z: pz, ry: a });
    world.collision.addCircle(px, pz, 0.2, 'tribe-pole');
  }
  built.push(baked(rng, ring));
  fire(fx, fy, fz, 1);
  world.collision.addCircle(fx, fz, 1.25, 'tribe-fire');
}

/** Ashfang: a wide coal pit, basalt shards leaning in, the beast's ribs over it. */
function emberHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z + 1.4;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // Scorched bowl, wider than a normal fire ring.
  parts.push({ geo: groundDisc(fx, fy + 0.05, fz, 2.5, 12), color: S.ash });
  parts.push({ geo: cyl(1.05, 1.25, 0.16, 10), color: S.stone, x: fx, y: fy + 0.08, z: fz });
  parts.push({ geo: cone(0.78, 0.5, 7), color: S.ember, x: fx, y: fy + 0.22, z: fz });
  parts.push({ geo: cone(0.4, 0.3, 6), color: S.paint2, x: fx, y: fy + 0.36, z: fz });

  // Basalt shards leaning out of the rim, like teeth.
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU + rngRange(rng, -0.06, 0.06);
    const r = rngRange(rng, 1.5, 2.1);
    const h = rngRange(rng, 1.1, 2.2);
    parts.push({
      geo: cone(rngRange(rng, 0.11, 0.19), h, 4),
      color: i % 3 === 0 ? S.stone : S.hideDark,
      x: fx + Math.cos(a) * r,
      y: fy + h * 0.5 - 0.1,
      z: fz + Math.sin(a) * r,
      ry: rng() * TAU,
      rz: -Math.cos(a) * 0.26,
      rx: Math.sin(a) * 0.26,
    });
  }

  // The great ribs: an arch over the pit, a spine laid along the top.
  for (let i = 0; i < 5; i++) {
    const zz = fz - 2.6 + i * 1.3;
    const span = 2.35 - Math.abs(i - 2) * 0.16;
    const high = 3.1 - Math.abs(i - 2) * 0.2;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.5) / 5; // 0 at the ground, 1 at the crown
        const th = t * (Math.PI / 2);
        parts.push({
          geo: cyl(0.055, 0.085, 0.62, 4),
          color: S.bone,
          x: fx + side * span * Math.cos(th),
          y: fy + 0.15 + high * Math.sin(th),
          z: zz,
          rz: side * th,
        });
      }
    }
    parts.push({ geo: ball(0.11, 5), color: S.bone, x: fx, y: fy + 0.15 + high, z: zz });
  }
  parts.push({ geo: cyl(0.07, 0.1, 5.2, 4), color: S.bone, x: fx, y: fy + 3.15, z: fz, rx: Math.PI / 2 });

  // Smoke: three dark plumes of stacked cones.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.6;
    const sx = fx + Math.cos(a) * rngRange(rng, 0.4, 1.4);
    const sz = fz + Math.sin(a) * rngRange(rng, 0.4, 1.4);
    for (let k = 0; k < 3; k++) {
      parts.push({
        geo: cone(0.5 - k * 0.11, 0.9, 6),
        color: k === 0 ? S.hideDark : S.stone,
        x: sx + k * 0.12,
        y: fy + 1.1 + k * 0.9,
        z: sz + k * 0.08,
      });
    }
  }
  built.push(baked(rng, parts));
  fire(fx, fy, fz, 1.3);
  world.collision.addCircle(fx, fz, 2.2, 'tribe-fire');
}

/** Tidecall: a standing pool, stepping stones, a reed weir and a heron effigy. */
function tideHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z + 1.6;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // The pool: a shallow disc with a pebble rim.
  parts.push({ geo: groundDisc(fx, fy + 0.05, fz, 3.0, 12), color: S.ash });
  parts.push({ geo: cyl(2.5, 2.6, 0.1, 12), color: S.pool, x: fx, y: fy + 0.09, z: fz });
  parts.push({ geo: cyl(1.5, 1.6, 0.06, 10), color: S.hideLight, x: fx + 0.5, y: fy + 0.13, z: fz - 0.4 });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + rngRange(rng, -0.05, 0.05);
    const r = 2.65 + rngRange(rng, -0.12, 0.12);
    parts.push({
      geo: boulderGeometry(rngRange(rng, 0.12, 0.22), 0, rng, 0.4),
      color: i % 4 === 0 ? S.bone : S.stone,
      x: fx + Math.cos(a) * r,
      y: fy + 0.08,
      z: fz + Math.sin(a) * r,
      ry: rng() * TAU,
      sy: 0.5,
    });
  }
  // Stepping stones out into the pool.
  for (let i = 0; i < 4; i++) {
    parts.push({ geo: cyl(0.3 - i * 0.03, 0.34 - i * 0.03, 0.18, 6), color: S.stone, x: fx - 1.6 + i * 0.9, y: fy + 0.16, z: fz + 0.7 - i * 0.5 });
  }

  // The weir: three woven reed panels across the near edge.
  for (let i = 0; i < 3; i++) {
    const a = -0.5 + i * 0.42;
    const px = fx + Math.cos(a) * 3.5;
    const pz = fz + Math.sin(a) * 3.5;
    const py = world.heightAt(px, pz);
    parts.push({ geo: box(1.7, 0.9, 0.07), color: i % 2 ? S.reed : S.hideLight, x: px, y: py + 0.52, z: pz, ry: -a });
    for (let k = 0; k < 4; k++) {
      parts.push({ geo: box(0.05, 0.95, 0.1), color: S.poleDark, x: px - Math.cos(-a) * 0.7 + Math.cos(-a) * k * 0.46, y: py + 0.54, z: pz - Math.sin(-a) * 0.7 + Math.sin(-a) * k * 0.46, ry: -a });
    }
    for (const side of [-1, 1]) {
      parts.push({ geo: cyl(0.06, 0.08, 1.3, 4), color: S.pole, x: px + Math.cos(-a) * side * 0.85, y: py + 0.6, z: pz - Math.sin(-a) * side * 0.85 });
    }
    world.collision.addBox(px, pz, 0.9, 0.16, 'tribe-weir', false);
  }

  // A heron effigy on a tall pole, watching the water.
  const hx = fx + 4.4;
  const hz = fz - 1.2;
  const hy = world.heightAt(hx, hz);
  parts.push({ geo: cyl(0.06, 0.09, 3.4, 5), color: S.pole, x: hx, y: hy + 1.7, z: hz });
  parts.push({ geo: ball(0.2, 6), color: S.bone, x: hx, y: hy + 3.5, z: hz, sz: 1.3 });
  parts.push({ geo: cone(0.05, 0.7, 4), color: S.paint2, x: hx + 0.05, y: hy + 3.45, z: hz + 0.45, rx: Math.PI / 2 });
  for (let i = 0; i < 3; i++) {
    parts.push({ geo: box(0.03, 0.5, 0.03), color: S.rope, x: hx - 0.2, y: hy + 2.9 - i * 0.3, z: hz, rz: 0.2 });
    parts.push({ geo: ball(0.06, 4), color: S.bone, x: hx - 0.32, y: hy + 2.75 - i * 0.3, z: hz, sy: 1.3 });
  }
  world.collision.addCircle(hx, hz, 0.3, 'tribe-pole');

  // A small driftwood fire on the shingle, so the camp still has a heart.
  const cx = fx - 4.2;
  const cz = fz + 2.6;
  const cy = world.heightAt(cx, cz);
  parts.push({ geo: groundDisc(cx, cy + 0.04, cz, 0.9, 8), color: S.ash });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    parts.push({ geo: boulderGeometry(rngRange(rng, 0.1, 0.17), 0, rng, 0.4), color: S.stone, x: cx + Math.cos(a) * 0.8, y: cy + 0.07, z: cz + Math.sin(a) * 0.8, sy: 0.5 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.5;
    parts.push({ geo: cyl(0.05, 0.07, 0.9, 4), color: S.log, x: cx + Math.cos(a) * 0.28, y: cy + 0.26, z: cz + Math.sin(a) * 0.28, rx: Math.sin(a) * 1.1, rz: -Math.cos(a) * 1.1 });
  }
  parts.push({ geo: cone(0.32, 0.42, 5), color: S.ember, x: cx, y: cy + 0.2, z: cz });
  built.push(baked(rng, parts));
  fire(fx, fy, fz, 1.1, false);
  fire(cx, cy, cz, 0.8);
  world.collision.addCircle(cx, cz, 1.0, 'tribe-fire');
  world.collision.addCircle(fx, fz, 2.7, 'tribe-pool');
}

/** Bonecairn: a great skull-topped cairn, ringed by standing stones, with a fire. */
function cairnHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z - 1.0;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // The cairn: courses of stone, each smaller, stacked tight into a dome.
  let y = fy;
  let r = 1.55;
  for (let course = 0; course < 6; course++) {
    const count = 7 - Math.floor(course * 0.8);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + course * 0.4 + rngRange(rng, -0.06, 0.06);
      const rr = r * rngRange(rng, 0.82, 0.96);
      parts.push({
        geo: boulderGeometry(rngRange(rng, 0.3, 0.42), 0, rng, 0.5),
        color: i % 3 === 0 ? S.hideLight : S.stone,
        x: fx + Math.cos(a) * rr,
        y: y + 0.26,
        z: fz + Math.sin(a) * rr,
        ry: rng() * TAU,
        sy: 0.8,
      });
    }
    y += 0.5;
    r *= 0.74;
  }
  // A capstone, then the skull and its antlers, sovereign over the camp.
  parts.push({ geo: box(0.78, 0.2, 0.78), color: S.stone, x: fx, y: y + 0.06, z: fz });
  parts.push({ geo: box(0.6, 0.54, 0.66), color: S.bone, x: fx, y: y + 0.45, z: fz });
  parts.push({ geo: box(0.42, 0.2, 0.3), color: S.bone, x: fx, y: y + 0.16, z: fz + 0.34 });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      parts.push({
        geo: cone(0.05, 0.8 - k * 0.14, 4),
        color: S.bone,
        x: fx + side * (0.3 + k * 0.2),
        y: y + 0.9 + k * 0.1,
        z: fz,
        rz: -side * (0.5 + k * 0.3),
      });
    }
  }
  // Painted marks down the cairn's face.
  for (let i = 0; i < 3; i++) {
    parts.push({ geo: box(0.2, 0.16, 0.04), color: i % 2 ? S.paint : S.paint2, x: fx - 0.1 + i * 0.16, y: fy + 0.7 + i * 0.42, z: fz + 1.9 - i * 0.34, rx: 0.2 });
  }

  // The fire at its foot.
  parts.push({ geo: groundDisc(fx, fy + 0.04, fz + 2.9, 0.85, 8), color: S.ash });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    parts.push({ geo: boulderGeometry(rngRange(rng, 0.1, 0.18), 0, rng, 0.4), color: S.stone, x: fx + Math.cos(a) * 0.78, y: fy + 0.07, z: fz + 2.9 + Math.sin(a) * 0.78, sy: 0.5 });
  }
  parts.push({ geo: cone(0.36, 0.46, 5), color: S.ember, x: fx, y: fy + 0.2, z: fz + 2.9 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    parts.push({ geo: cyl(0.05, 0.07, 1.0, 4), color: S.log, x: fx + Math.cos(a) * 0.3, y: fy + 0.3, z: fz + 2.9 + Math.sin(a) * 0.3, rx: Math.sin(a) * 1.1, rz: -Math.cos(a) * 1.1 });
  }

  // Standing stones in a ring round the cairn, each with a painted band.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.35;
    const px = fx + Math.cos(a) * 4.6;
    const pz = fz + Math.sin(a) * 4.6;
    const py = world.heightAt(px, pz);
    const h = rngRange(rng, 1.9, 2.8);
    parts.push({ geo: box(rngRange(rng, 0.42, 0.6), h, rngRange(rng, 0.3, 0.42)), color: S.stone, x: px, y: py + h * 0.5, z: pz, ry: rng() * TAU, rz: rngRange(rng, -0.06, 0.06) });
    parts.push({ geo: box(0.46, 0.16, 0.34), color: i % 2 ? S.paint : S.paint2, x: px, y: py + h * 0.68, z: pz, ry: rng() * TAU });
    world.collision.addCircle(px, pz, 0.42, 'tribe-stone');
  }

  // Bone chimes strung between two tall poles.
  const chx = fx - 5.0;
  const chz = fz + 1.4;
  const chy = world.heightAt(chx, chz);
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.07, 0.1, 3.2, 5), color: S.pole, x: chx + side * 1.5, y: chy + 1.6, z: chz });
    parts.push({ geo: cone(0.08, 0.24, 4), color: S.bone, x: chx + side * 1.5, y: chy + 3.3, z: chz });
    world.collision.addCircle(chx + side * 1.5, chz, 0.2, 'tribe-pole');
  }
  parts.push({ geo: box(3.1, 0.05, 0.05), color: S.rope, x: chx, y: chy + 3.0, z: chz });
  for (let i = 0; i < 7; i++) {
    const px = chx - 1.35 + i * 0.45;
    const drop = rngRange(rng, 0.35, 0.8);
    parts.push({ geo: box(0.03, drop, 0.03), color: S.rope, x: px, y: chy + 2.98 - drop * 0.5, z: chz });
    parts.push({ geo: box(0.07, 0.26, 0.07), color: S.bone, x: px, y: chy + 2.98 - drop - 0.1, z: chz });
  }

  built.push(baked(rng, parts));
  fire(fx, fy, fz + 2.9, 1.1);
  world.collision.addCircle(fx, fz, 2.4, 'tribe-cairn');
}

/* ------------------------------------------------------------------ */
/* The working life of a camp                                           */
/* ------------------------------------------------------------------ */

function thornclawWork(rng, S, d, world, built) {
  const parts = [];
  // Cooking: an ember pit under a tripod, and a drying rack.
  const cx = d.x + 3.6;
  const cz = d.z + 5.6;
  const cy = world.heightAt(cx, cz);
  parts.push({ geo: groundDisc(cx, cy + 0.05, cz, 0.75, 8), color: S.ash });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    parts.push({ geo: boulderGeometry(rngRange(rng, 0.12, 0.2), 0, rng, 0.4), color: S.stone, x: cx + Math.cos(a) * 0.82, y: cy + 0.07, z: cz + Math.sin(a) * 0.82, sy: 0.5 });
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    parts.push({ geo: cyl(0.04, 0.06, 2.4, 4), color: S.pole, x: cx + Math.cos(a) * 0.55, y: cy + 1.1, z: cz + Math.sin(a) * 0.55, rx: Math.sin(a) * 0.28, rz: -Math.cos(a) * 0.28 });
  }
  parts.push({ geo: box(0.05, 0.7, 0.05), color: S.rope, x: cx, y: cy + 1.85, z: cz });
  parts.push({ geo: box(0.36, 0.5, 0.3), color: '#7d3f2c', x: cx, y: cy + 1.3, z: cz, ry: 0.5 });
  const rx = d.x - 4.2;
  const rz = d.z + 5.0;
  const ryy = world.heightAt(rx, rz);
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.05, 0.07, 1.9, 4), color: S.pole, x: rx + side * 1.4, y: ryy + 0.95, z: rz });
    parts.push({ geo: cone(0.07, 0.2, 4), color: S.pole, x: rx + side * 1.4, y: ryy + 1.95, z: rz });
  }
  parts.push({ geo: box(3.0, 0.06, 0.06), color: S.poleDark, x: rx, y: ryy + 1.82, z: rz });
  for (let i = 0; i < 6; i++) {
    parts.push({ geo: box(0.22, rngRange(rng, 0.4, 0.7), 0.03), color: i % 2 ? '#8a4a32' : '#7d3f2c', x: rx - 1.2 + i * 0.48, y: ryy + 1.5, z: rz, rz: rngRange(rng, -0.06, 0.06) });
  }
  world.collision.addCircle(cx, cz, 0.85, 'tribe-fire');
  world.collision.addBox(rx, rz, 1.5, 0.2, 'tribe-rack', false);

  // A rack of spears, leaning together.
  const sx = d.x - 9.4;
  const sz = d.z - 3.2;
  const sy = world.heightAt(sx, sz);
  parts.push({ geo: box(2.4, 0.08, 0.08), color: S.poleDark, x: sx, y: sy + 1.15, z: sz, ry: 0.4 });
  for (let i = 0; i < 6; i++) {
    const px = sx - 1.0 + i * 0.4;
    parts.push({ geo: cyl(0.025, 0.035, 2.4, 4), color: S.poleDark, x: px, y: sy + 1.15, z: sz, rz: 0.12, rx: rngRange(rng, -0.06, 0.06) });
    parts.push({ geo: cone(0.06, 0.26, 4), color: S.bone, x: px + 0.14, y: sy + 2.36, z: sz, rz: 0.12 });
  }
  world.collision.addBox(sx, sz, 1.3, 0.35, 'tribe-spears', false);

  // Drums: two hollow logs on stakes with hide heads.
  const dx = d.x + 6.6;
  const dz = d.z - 4.4;
  const dy = world.heightAt(dx, dz);
  for (let i = 0; i < 2; i++) {
    parts.push({ geo: cyl(0.5, 0.55, 1.0, 8), color: S.pole, x: dx + i * 1.4, y: dy + 0.75, z: dz, rx: 0.06 });
    parts.push({ geo: cyl(0.53, 0.53, 0.06, 8), color: S.hideLight, x: dx + i * 1.4, y: dy + 1.26, z: dz });
    parts.push({ geo: box(0.9, 0.12, 0.12), color: S.poleDark, x: dx + i * 1.4, y: dy + 0.2, z: dz });
  }
  world.collision.addBox(dx + 0.7, dz, 1.7, 0.7, 'tribe-drums', false);

  // Firewood, stacked by the door.
  const wx = d.x + 1.2;
  const wz = d.z + 11.2;
  const wy = world.heightAt(wx, wz);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) {
      parts.push({ geo: cyl(0.16, 0.16, 1.8, 5), color: S.log, x: wx + (i - (3 - row) / 2) * 0.34, y: wy + 0.18 + row * 0.3, z: wz, rx: Math.PI / 2, ry: rngRange(rng, -0.05, 0.05) });
    }
  }
  world.collision.addBox(wx, wz, 0.85, 1.0, 'tribe-wood', false);

  // Shields on a frame.
  const shx = d.x - 3.0;
  const shz = d.z - 7.2;
  const shy = world.heightAt(shx, shz);
  for (const s of [-1, 1]) parts.push({ geo: cyl(0.05, 0.06, 1.8, 4), color: S.pole, x: shx + s * 1.1, y: shy + 0.9, z: shz });
  parts.push({ geo: box(2.3, 0.06, 0.06), color: S.poleDark, x: shx, y: shy + 1.5, z: shz });
  for (let i = 0; i < 3; i++) {
    const px = shx - 0.8 + i * 0.8;
    parts.push({ geo: cyl(0.4, 0.4, 0.05, 8), color: i === 1 ? S.paint2 : S.hideLight, x: px, y: shy + 1.05, z: shz - 0.08, rx: Math.PI / 2 });
    parts.push({ geo: cyl(0.09, 0.09, 0.09, 6), color: S.poleDark, x: px, y: shy + 1.05, z: shz - 0.14, rx: Math.PI / 2 });
  }
  world.collision.addBox(shx, shz, 1.2, 0.25, 'tribe-shields', false);
  built.push(baked(rng, parts));
}

function emberWork(rng, S, d, world, built) {
  const parts = [];
  // The char pit: a shallow trough of blackened logs with live seams.
  const cx = d.x - 4.6;
  const cz = d.z + 4.4;
  const cy = world.heightAt(cx, cz);
  parts.push({ geo: groundDisc(cx, cy + 0.04, cz, 1.3, 10), color: S.ash });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    parts.push({ geo: cyl(0.14, 0.16, 2.0, 5), color: S.log, x: cx + Math.cos(a) * 0.45, y: cy + 0.2, z: cz + Math.sin(a) * 0.45, rx: Math.PI / 2, ry: a });
  }
  for (let i = 0; i < 4; i++) {
    parts.push({ geo: box(0.8, 0.03, 0.06), color: S.ember, x: cx - 0.3 + i * 0.24, y: cy + 0.08, z: cz + rngRange(rng, -0.2, 0.2), ry: rngRange(rng, -0.4, 0.4) });
  }

  // A slag anvil: a black block on a stump, with a stone hammer.
  const ax = d.x + 4.0;
  const az = d.z + 4.8;
  const ay = world.heightAt(ax, az);
  parts.push({ geo: cyl(0.4, 0.46, 0.5, 6), color: S.log, x: ax, y: ay + 0.25, z: az });
  parts.push({ geo: box(0.7, 0.28, 0.5), color: S.stone, x: ax, y: ay + 0.64, z: az, rz: 0.05 });
  parts.push({ geo: box(0.26, 0.2, 0.2), color: S.hideDark, x: ax + 0.5, y: ay + 0.56, z: az + 0.3 });
  parts.push({ geo: box(0.5, 0.06, 0.06), color: S.poleDark, x: ax + 0.4, y: ay + 0.7, z: az + 0.34, ry: 0.4 });
  world.collision.addBox(ax, az, 0.5, 0.4, 'tribe-anvil', false);

  // Coal baskets: dark boxes brimming with embers, set round the pit.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 1.4;
    const px = cx + Math.cos(a) * 2.0;
    const pz = cz + Math.sin(a) * 2.0;
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.3, 0.24, 0.4, 6), color: S.poleDark, x: px, y: py + 0.2, z: pz });
    parts.push({ geo: cyl(0.24, 0.24, 0.06, 6), color: S.ember, x: px, y: py + 0.42, z: pz });
    world.collision.addCircle(px, pz, 0.32, 'tribe-basket');
  }

  // A hide stretched on a frame, curing over the smoke.
  const hx = d.x + 7.4;
  const hz = d.z + 1.0;
  const hy = world.heightAt(hx, hz);
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.05, 0.07, 1.7, 4), color: S.pole, x: hx + side * 0.9, y: hy + 0.85, z: hz });
  }
  parts.push({ geo: box(1.9, 0.08, 0.08), color: S.poleDark, x: hx, y: hy + 1.66, z: hz });
  parts.push({ geo: box(1.5, 1.0, 0.04), color: S.hide, x: hx, y: hy + 1.1, z: hz, rx: 0.06 });
  parts.push({ geo: box(1.5, 0.1, 0.05), color: S.paint2, x: hx, y: hy + 1.2, z: hz + 0.02 });
  world.collision.addBox(hx, hz, 0.95, 0.15, 'tribe-frame', false);

  // Rack of blackened spears.
  const sx = d.x - 8.2;
  const sz = d.z - 2.0;
  const sy = world.heightAt(sx, sz);
  parts.push({ geo: box(2.2, 0.08, 0.08), color: S.poleDark, x: sx, y: sy + 1.1, z: sz, ry: 0.35 });
  for (let i = 0; i < 5; i++) {
    const px = sx - 0.9 + i * 0.45;
    parts.push({ geo: cyl(0.025, 0.035, 2.3, 4), color: S.log, x: px, y: sy + 1.1, z: sz, rz: 0.1 });
    parts.push({ geo: cone(0.055, 0.24, 4), color: S.ember, x: px + 0.12, y: sy + 2.28, z: sz, rz: 0.1 });
  }
  world.collision.addBox(sx, sz, 1.2, 0.3, 'tribe-spears', false);

  // Skull poles at the pit's edge.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.2;
    const px = d.x + Math.cos(a) * 5.4;
    const pz = d.z + 1.4 + Math.sin(a) * 5.4;
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.06, 0.08, 2.4, 4), color: S.pole, x: px, y: py + 1.2, z: pz });
    parts.push({ geo: ball(0.22, 5), color: S.bone, x: px, y: py + 2.4, z: pz, sy: 0.85, sz: 1.1 });
    parts.push({ geo: box(0.34, 0.1, 0.3), color: S.hideDark, x: px, y: py + 2.2, z: pz + 0.14 });
    world.collision.addCircle(px, pz, 0.18, 'tribe-pole');
  }
  built.push(baked(rng, parts));
}

function tideWork(rng, S, d, world, built) {
  const parts = [];
  // Fish drying rack: poles, crossbar, and a row of split fish.
  const rx = d.x - 4.4;
  const rz = d.z + 4.6;
  const ryy = world.heightAt(rx, rz);
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.05, 0.07, 2.0, 4), color: S.pole, x: rx + side * 1.6, y: ryy + 1.0, z: rz });
    parts.push({ geo: cone(0.07, 0.18, 4), color: S.poleDark, x: rx + side * 1.6, y: ryy + 2.04, z: rz });
  }
  parts.push({ geo: box(3.3, 0.06, 0.06), color: S.poleDark, x: rx, y: ryy + 1.9, z: rz });
  for (let i = 0; i < 6; i++) {
    const px = rx - 1.35 + i * 0.54;
    parts.push({ geo: box(0.03, 0.2, 0.03), color: S.rope, x: px, y: ryy + 1.8, z: rz });
    parts.push({ geo: box(0.16, 0.42, 0.07), color: i % 2 ? S.hideLight : S.bone, x: px, y: ryy + 1.52, z: rz, rz: rngRange(rng, -0.12, 0.12) });
    parts.push({ geo: cone(0.08, 0.22, 4), color: S.bone, x: px, y: ryy + 1.24, z: rz, rx: Math.PI });
  }
  world.collision.addBox(rx, rz, 1.7, 0.2, 'tribe-rack', false);

  // Net frames: two hoops of lash and a mesh of thin cord.
  const nx = d.x + 5.0;
  const nz = d.z + 3.4;
  const ny = world.heightAt(nx, nz);
  for (let side = 0; side < 2; side++) {
    const px = nx + side * 1.8;
    parts.push({ geo: cyl(0.05, 0.07, 1.9, 4), color: S.pole, x: px - 0.6, y: ny + 0.95, z: nz });
    parts.push({ geo: cyl(0.05, 0.07, 1.9, 4), color: S.pole, x: px + 0.6, y: ny + 0.95, z: nz });
    parts.push({ geo: box(1.4, 0.05, 0.05), color: S.poleDark, x: px, y: ny + 1.86, z: nz });
    for (let i = 0; i < 4; i++) {
      parts.push({ geo: box(1.25, 0.02, 0.02), color: S.rope, x: px, y: ny + 0.5 + i * 0.36, z: nz });
    }
    for (let i = 0; i < 4; i++) {
      parts.push({ geo: box(0.02, 1.5, 0.02), color: S.rope, x: px - 0.5 + i * 0.34, y: ny + 1.0, z: nz + 0.01 });
    }
    world.collision.addBox(px, nz, 0.75, 0.12, 'tribe-net', false);
  }

  // Reed bundles, stacked to dry; a shell midden beside them.
  const bx = d.x - 7.6;
  const bz = d.z - 1.6;
  const by = world.heightAt(bx, bz);
  for (let i = 0; i < 7; i++) {
    parts.push({ geo: cyl(0.1, 0.12, 1.8, 5), color: i % 2 ? S.reed : S.hideLight, x: bx + (i % 3) * 0.24 - 0.24, y: by + 0.18 + Math.floor(i / 3) * 0.22, z: bz + (i % 2) * 0.18, rx: Math.PI / 2, ry: rngRange(rng, -0.1, 0.1) });
  }
  for (let i = 0; i < 9; i++) {
    const a = rng() * TAU;
    const r = rng() * 0.7;
    parts.push({ geo: ball(rngRange(rng, 0.08, 0.15), 5), color: i % 2 ? S.bone : S.hideLight, x: d.x + 7.6 + Math.cos(a) * r, y: world.heightAt(d.x + 7.6, d.z - 2.4) + 0.1, z: d.z - 2.4 + Math.sin(a) * r, sy: 0.6 });
  }

  // A coracle, upturned on the shingle.
  const ox = d.x + 2.2;
  const oz = d.z - 7.0;
  const oy = world.heightAt(ox, oz);
  parts.push({ geo: cyl(0.9, 1.0, 0.35, 8), color: S.hide, x: ox, y: oy + 0.18, z: oz, rz: 0.06 });
  parts.push({ geo: cyl(0.94, 0.94, 0.06, 8), color: S.poleDark, x: ox, y: oy + 0.02, z: oz });
  parts.push({ geo: box(0.1, 0.1, 2.4), color: S.pole, x: ox, y: oy + 0.36, z: oz, ry: 0.4 });
  world.collision.addCircle(ox, oz, 1.0, 'tribe-boat');

  // Shell totems: a post strung with shell discs.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 1.0;
    const px = d.x + Math.cos(a) * 5.0;
    const pz = d.z + Math.sin(a) * 5.0;
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.06, 0.08, 2.2, 4), color: S.pole, x: px, y: py + 1.1, z: pz });
    for (let k = 0; k < 4; k++) {
      parts.push({ geo: cyl(0.16 - k * 0.015, 0.16 - k * 0.015, 0.04, 6), color: k % 2 ? S.bone : S.hideLight, x: px + 0.12, y: py + 0.9 + k * 0.28, z: pz, rz: 0.2 });
    }
    world.collision.addCircle(px, pz, 0.18, 'tribe-pole');
  }
  built.push(baked(rng, parts));
}

function cairnWork(rng, S, d, world, built) {
  const parts = [];
  // The skull rack: a frame with five skulls looking out.
  const rx = d.x - 5.2;
  const rz = d.z + 4.2;
  const ry = world.heightAt(rx, rz);
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.07, 0.09, 2.1, 4), color: S.pole, x: rx + side * 1.7, y: ry + 1.05, z: rz });
  }
  parts.push({ geo: box(3.5, 0.09, 0.09), color: S.poleDark, x: rx, y: ry + 1.95, z: rz });
  parts.push({ geo: box(3.5, 0.06, 0.06), color: S.poleDark, x: rx, y: ry + 1.2, z: rz });
  for (let i = 0; i < 5; i++) {
    const px = rx - 1.35 + i * 0.68;
    parts.push({ geo: box(0.3, 0.34, 0.3), color: S.bone, x: px, y: ry + 1.52, z: rz + 0.06 });
    parts.push({ geo: box(0.2, 0.12, 0.16), color: S.bone, x: px, y: ry + 1.34, z: rz + 0.2 });
    for (const s of [-0.07, 0.07]) {
      parts.push({ geo: box(0.06, 0.06, 0.04), color: S.hideDark, x: px + s, y: ry + 1.56, z: rz + 0.22 });
    }
  }
  world.collision.addBox(rx, rz, 1.8, 0.2, 'tribe-skulls', false);

  // A tanning frame with a hide stretched on it.
  const tx = d.x + 5.4;
  const tz = d.z + 3.0;
  const ty = world.heightAt(tx, tz);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({ geo: cyl(0.05, 0.07, 2.0, 4), color: S.pole, x: tx + sx * 1.1, y: ty + 1.0, z: tz + sz * 0.8 });
    }
  }
  parts.push({ geo: box(2.3, 0.06, 0.06), color: S.poleDark, x: tx, y: ty + 1.96, z: tz - 0.8 });
  parts.push({ geo: box(2.3, 0.06, 0.06), color: S.poleDark, x: tx, y: ty + 1.96, z: tz + 0.8 });
  parts.push({ geo: box(1.9, 1.5, 0.04), color: S.hideLight, x: tx, y: ty + 1.15, z: tz, rx: 0.04 });
  parts.push({ geo: box(0.5, 0.5, 0.05), color: S.paint, x: tx - 0.3, y: ty + 1.3, z: tz + 0.03, rz: 0.6 });
  world.collision.addBox(tx, tz, 1.2, 0.9, 'tribe-frame', false);

  // A heap of antlers, and a stack of split wood.
  const ax = d.x - 7.8;
  const az = d.z - 2.4;
  const ay = world.heightAt(ax, az);
  for (let i = 0; i < 6; i++) {
    const a = rng() * TAU;
    parts.push({ geo: cone(0.05, 1.0, 4), color: S.bone, x: ax + Math.cos(a) * 0.4, y: ay + 0.35 + i * 0.06, z: az + Math.sin(a) * 0.4, rz: Math.cos(a) * 1.1, rx: -Math.sin(a) * 1.1 });
  }
  const wx = d.x + 1.0;
  const wz = d.z + 8.2;
  const wy = world.heightAt(wx, wz);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) {
      parts.push({ geo: cyl(0.15, 0.15, 1.7, 5), color: S.log, x: wx + (i - (3 - row) / 2) * 0.32, y: wy + 0.17 + row * 0.28, z: wz, rx: Math.PI / 2 });
    }
  }
  world.collision.addBox(wx, wz, 0.8, 0.95, 'tribe-wood', false);
  built.push(baked(rng, parts));
}

/* ------------------------------------------------------------------ */
/* The rim: totems, banners and gates                                  */
/* ------------------------------------------------------------------ */

function thornclawRim(rng, S, d, world, built) {
  const parts = [];
  // Three carved totems, taller than the huts.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.7;
    const tx = d.x + Math.sin(a) * (d.radius + 1.5);
    const tz = d.z + Math.cos(a) * (d.radius + 1.5);
    const ty = world.heightAt(tx, tz);
    const h = rngRange(rng, 3.4, 4.4);
    parts.push({ geo: cyl(0.24, 0.34, h, 5), color: S.pole, x: tx, y: ty + h * 0.5, z: tz, ry: rng() * TAU });
    parts.push({ geo: box(0.7, 0.22, 0.5), color: S.poleDark, x: tx, y: ty + h * 0.72, z: tz, ry: a });
    parts.push({ geo: box(0.46, 0.34, 0.4), color: S.bone, x: tx, y: ty + h - 0.2, z: tz, ry: a });
    for (const s of [-1, 1]) {
      parts.push({ geo: cone(0.07, 0.5, 4), color: S.bone, x: tx + Math.cos(a) * s * 0.2, y: ty + h + 0.2, z: tz - Math.sin(a) * s * 0.2, rz: s * 0.6 });
    }
    for (let k = 0; k < 4; k++) {
      parts.push({ geo: box(0.16, 0.3, 0.02), color: k % 2 ? S.paint : S.paint2, x: tx + Math.cos(a) * 0.3, y: ty + 0.8 + k * 0.55, z: tz - Math.sin(a) * 0.3, ry: a + Math.PI / 2 });
    }
    world.collision.addCircle(tx, tz, 0.45, 'tribe-totem');
  }
  // The menhir.
  const mx = d.x - 7.6;
  const mz = d.z + 6.4;
  parts.push({ geo: cyl(0.55, 0.9, 3.6, 6), color: S.stone, x: mx, y: world.heightAt(mx, mz) + 1.7, z: mz, ry: 0.6, rz: 0.05 });
  world.collision.addCircle(mx, mz, 0.9, 'tribe-menhir');

  // Hide banners on poles round the rim.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.25;
    const px = d.x + Math.sin(a) * (d.radius - 0.5);
    const pz = d.z + Math.cos(a) * (d.radius - 0.5);
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.05, 0.07, 2.6, 4), color: S.pole, x: px, y: py + 1.3, z: pz });
    parts.push({ geo: box(0.04, 1.15, 0.9), color: i % 2 ? S.hideLight : S.paint, x: px + Math.cos(a) * 0.45, y: py + 2.1, z: pz - Math.sin(a) * 0.45, ry: a, rx: rngRange(rng, -0.06, 0.06) });
    parts.push({ geo: box(0.06, 0.06, 0.95), color: S.poleDark, x: px + Math.cos(a) * 0.45, y: py + 2.68, z: pz - Math.sin(a) * 0.45, ry: a });
    world.collision.addCircle(px, pz, 0.15, 'tribe-pole');
  }
  built.push(baked(rng, parts));
}

function emberRim(rng, S, d, world, built) {
  const parts = [];
  // Obsidian shard totems, taller than a person, bone lashed at the waist.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.45;
    const tx = d.x + Math.sin(a) * (d.radius + 1.0);
    const tz = d.z + Math.cos(a) * (d.radius + 1.0);
    const ty = world.heightAt(tx, tz);
    const h = rngRange(rng, 2.8, 3.8);
    parts.push({ geo: cone(0.34, h, 4), color: S.stone, x: tx, y: ty + h * 0.5, z: tz, ry: rng() * TAU, rz: rngRange(rng, -0.07, 0.07) });
    parts.push({ geo: cyl(0.3, 0.3, 0.16, 5), color: S.bone, x: tx, y: ty + h * 0.55, z: tz });
    parts.push({ geo: ball(0.2, 5), color: S.bone, x: tx, y: ty + h + 0.14, z: tz, sy: 0.8 });
    parts.push({ geo: box(0.03, 0.5, 0.03), color: S.rope, x: tx + 0.26, y: ty + h * 0.7, z: tz });
    world.collision.addCircle(tx, tz, 0.4, 'tribe-shard');
  }
  // Ember banners: dark cloth with a burning stripe.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.2;
    const px = d.x + Math.sin(a) * (d.radius - 0.6);
    const pz = d.z + Math.cos(a) * (d.radius - 0.6);
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.05, 0.07, 2.5, 4), color: S.pole, x: px, y: py + 1.25, z: pz });
    parts.push({ geo: box(0.04, 1.1, 0.85), color: S.hideDark, x: px + Math.cos(a) * 0.42, y: py + 2.05, z: pz - Math.sin(a) * 0.42, ry: a, rx: rngRange(rng, -0.07, 0.07) });
    parts.push({ geo: box(0.05, 0.16, 0.86), color: S.ember, x: px + Math.cos(a) * 0.42, y: py + 1.6, z: pz - Math.sin(a) * 0.42, ry: a });
    world.collision.addCircle(px, pz, 0.15, 'tribe-pole');
  }
  built.push(baked(rng, parts));
}

function tideRim(rng, S, d, world, built) {
  const parts = [];
  // A driftwood gate at the approach: two leaning logs and a crossbeam.
  const gx = d.x;
  const gz = d.z + d.radius + 1.2;
  const gy = world.heightAt(gx, gz);
  for (const side of [-1, 1]) {
    parts.push({ geo: cyl(0.16, 0.22, 3.4, 5), color: S.pole, x: gx + side * 1.9, y: gy + 1.6, z: gz, rz: -side * 0.18 });
  }
  parts.push({ geo: cyl(0.1, 0.12, 4.4, 5), color: S.poleDark, x: gx, y: gy + 3.1, z: gz, rz: Math.PI / 2 });
  for (let i = 0; i < 9; i++) {
    const px = gx - 1.7 + i * 0.42;
    const drop = rngRange(rng, 0.25, 0.75);
    parts.push({ geo: box(0.02, drop, 0.02), color: S.rope, x: px, y: gy + 3.05 - drop * 0.5, z: gz });
    parts.push({ geo: cyl(0.07, 0.07, 0.03, 5), color: S.bone, x: px, y: gy + 3.02 - drop, z: gz, rz: rngRange(rng, -0.4, 0.4) });
  }
  world.collision.addCircle(gx - 1.9, gz, 0.25, 'tribe-gate');
  world.collision.addCircle(gx + 1.9, gz, 0.25, 'tribe-gate');

  // Shell chime poles round the rim, teal banners between.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.4;
    const px = d.x + Math.sin(a) * (d.radius - 0.4);
    const pz = d.z + Math.cos(a) * (d.radius - 0.4);
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.05, 0.07, 2.4, 4), color: S.pole, x: px, y: py + 1.2, z: pz });
    parts.push({ geo: box(0.9, 0.05, 0.05), color: S.poleDark, x: px, y: py + 2.3, z: pz, ry: a });
    for (let k = 0; k < 4; k++) {
      const off = (k - 1.5) * 0.22;
      parts.push({ geo: box(0.02, 0.3, 0.02), color: S.rope, x: px + Math.cos(a) * off, y: py + 2.14, z: pz - Math.sin(a) * off });
      parts.push({ geo: cyl(0.08, 0.08, 0.03, 5), color: k % 2 ? S.bone : S.hideLight, x: px + Math.cos(a) * off, y: py + 1.98, z: pz - Math.sin(a) * off, rz: 0.3 });
    }
    world.collision.addCircle(px, pz, 0.15, 'tribe-pole');

    const a2 = ((i + 0.5) / 6) * TAU + 0.4;
    const bx = d.x + Math.sin(a2) * (d.radius - 0.8);
    const bz = d.z + Math.cos(a2) * (d.radius - 0.8);
    const by = world.heightAt(bx, bz);
    parts.push({ geo: cyl(0.04, 0.06, 2.2, 4), color: S.pole, x: bx, y: by + 1.1, z: bz });
    parts.push({ geo: box(0.03, 0.9, 0.8), color: S.paint, x: bx + Math.cos(a2) * 0.4, y: by + 1.7, z: bz - Math.sin(a2) * 0.4, ry: a2 });
    for (let k = 0; k < 3; k++) {
      parts.push({ geo: box(0.035, 0.07, 0.5 - k * 0.1), color: S.paint2, x: bx + Math.cos(a2) * 0.4, y: by + 1.4 + k * 0.16, z: bz - Math.sin(a2) * 0.4, ry: a2 });
    }
  }
  built.push(baked(rng, parts));
}

function cairnRim(rng, S, d, world, built) {
  const parts = [];
  // Antler arches: two posts, antlers meeting overhead.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.35;
    const ax = d.x + Math.sin(a) * (d.radius - 0.3);
    const az = d.z + Math.cos(a) * (d.radius - 0.3);
    const ay = world.heightAt(ax, az);
    for (const side of [-1, 1]) {
      parts.push({ geo: cyl(0.1, 0.14, 3.0, 5), color: S.pole, x: ax + Math.cos(a) * side * 1.5, y: ay + 1.5, z: az - Math.sin(a) * side * 1.5 });
      for (let k = 0; k < 3; k++) {
        parts.push({
          geo: cone(0.06, 0.85 - k * 0.14, 4),
          color: S.bone,
          x: ax + Math.cos(a) * side * (1.2 + k * 0.18),
          y: ay + 2.9 + k * 0.12,
          z: az - Math.sin(a) * side * (1.2 + k * 0.18),
          rx: -Math.sin(a) * side * 0.5,
          rz: Math.cos(a) * side * 0.5,
        });
      }
      world.collision.addCircle(ax + Math.cos(a) * side * 1.5, az - Math.sin(a) * side * 1.5, 0.2, 'tribe-pole');
    }
    parts.push({ geo: box(2.9, 0.07, 0.07), color: S.rope, x: ax, y: ay + 3.3, z: az, ry: -a });
  }

  // Small cairns at the rim, painted, each with a stone on top.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.75;
    const px = d.x + Math.sin(a) * (d.radius - 0.9);
    const pz = d.z + Math.cos(a) * (d.radius - 0.9);
    const py = world.heightAt(px, pz);
    let yy = py;
    for (let k = 0; k < 3; k++) {
      const rr = 0.32 - k * 0.07;
      parts.push({ geo: boulderGeometry(rr, 0, rng, 0.4), color: k === 1 ? S.hideLight : S.stone, x: px, y: yy + rr * 0.6, z: pz, sy: 0.7, ry: rng() * TAU });
      yy += rr * 0.95;
    }
    parts.push({ geo: box(0.2, 0.1, 0.05), color: i % 2 ? S.paint : S.paint2, x: px, y: yy - 0.1, z: pz + 0.3 });
    world.collision.addCircle(px, pz, 0.3, 'tribe-cairn');
  }
  built.push(baked(rng, parts));
}

/** Mirefen: a reed hut raised on stilts over black water, moss at the eaves. */
function mireHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  const deckY = y + 0.72;
  // Black water, and the stilt posts standing in it.
  parts.push({ geo: groundDisc(x, y + 0.02, z, r * 1.3, 10), color: S.pool });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = local(x, z, ry, sx * r * 0.6, sz * r * 0.56);
      parts.push({ geo: cyl(0.1, 0.14, 1.3, 5), color: S.poleDark, x: p.x, y: y + 0.6, z: p.z });
    }
  }
  // Split-plank deck.
  parts.push({ geo: box(r * 1.75, 0.12, r * 1.55), color: S.pole, x, y: deckY, z, ry });
  for (let i = 0; i < 5; i++) {
    const p = local(x, z, ry, (i - 2) * r * 0.33, 0);
    parts.push({ geo: box(r * 0.05, 0.04, r * 1.5), color: S.poleDark, x: p.x, y: deckY + 0.07, z: p.z, ry });
  }
  // Woven reed wall, tied with green cord, tapering under the roof.
  parts.push({ geo: cyl(r * 0.86, r * 0.98, h * 0.6, 7), color: S.reed, x, y: deckY + h * 0.3, z, ry });
  for (let i = 0; i < 7; i++) {
    const a = ry + (i / 7) * TAU;
    parts.push({ geo: box(0.09, h * 0.56, 0.05), color: i % 2 ? S.hide : S.hideDark, x: x + Math.cos(a) * r * 0.9, y: deckY + h * 0.3, z: z + Math.sin(a) * r * 0.9, ry: -a });
  }
  // Reed roof and a moss fringe.
  parts.push({ geo: cone(r * 1.2, h * 0.4, 7), color: S.hideLight, x, y: deckY + h * 0.6 + h * 0.2, z, ry });
  parts.push({ geo: cone(r * 0.26, 0.28, 6), color: S.poleDark, x, y: deckY + h * 0.6 + h * 0.4, z });
  for (let i = 0; i < 8; i++) {
    const a = ry + (i / 8) * TAU + 0.2;
    const drop = rngRange(rng, 0.25, 0.6);
    parts.push({ geo: box(0.14, drop, 0.04), color: i % 2 ? S.hide : S.reed, x: x + Math.cos(a) * r * 1.01, y: deckY + h * 0.58 - drop * 0.5, z: z + Math.sin(a) * r * 1.01, ry: -a });
  }
  // Door mat, stepping stone, a few drying reeds.
  const mat = local(x, z, ry, 0, r * 1.08);
  parts.push({ geo: box(r * 0.8, 0.04, r * 0.46), color: S.reed, x: mat.x, y: y + 0.22, z: mat.z, ry });
  parts.push({ geo: boulderGeometry(0.28, 0, rng, 0.4), color: S.stone, x: mat.x, y: y + 0.1, z: mat.z + 0.9, sy: 0.5 });
  for (let i = 0; i < 3; i++) {
    parts.push({ geo: box(0.05, rngRange(rng, 0.8, 1.2), 0.05), color: S.reed, x: mat.x + (i - 1) * 0.22, y: y + 0.55, z: mat.z + 0.55, ry, rx: rngRange(rng, -0.12, 0.12) });
  }
  if (watch) {
    // A stilted lookout deck with a reed rail.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = local(x, z, ry, sx * r * 0.66, sz * r * 0.62);
        parts.push({ geo: cyl(0.09, 0.12, 2.5, 5), color: S.poleDark, x: p.x, y: deckY + 1.25, z: p.z });
      }
    }
    parts.push({ geo: box(r * 1.7, 0.12, r * 1.55), color: S.pole, x, y: deckY + 2.5, z, ry });
    const rail = local(x, z, ry, 0, r * 0.7);
    parts.push({ geo: box(r * 1.6, 0.05, 0.05), color: S.reed, x: rail.x, y: deckY + 3.2, z: rail.z, ry });
    for (const side of [-1, 1]) {
      const p = local(x, z, ry, side * r * 0.78, r * 0.7);
      parts.push({ geo: box(0.05, 0.7, 0.05), color: S.poleDark, x: p.x, y: deckY + 2.9, z: p.z });
    }
    for (let i = 0; i < 6; i++) {
      const p = local(x, z, ry, 0, r * 1.05 - i * 0.1);
      parts.push({ geo: box(r * 0.65, 0.05, 0.05), color: S.poleDark, x: p.x, y: y + 0.4 + i * 0.42, z: p.z, ry });
    }
  } else {
    parts.push({ geo: box(r * 0.65, 0.07, 0.07), color: S.poleDark, x: mat.x, y: y + 0.04, z: mat.z + 0.3, ry });
    for (let i = 0; i < 3; i++) {
      parts.push({ geo: box(0.2, rngRange(rng, 0.35, 0.6), 0.03), color: i % 2 ? S.reed : S.hide, x: mat.x + (i - 1) * 0.28, y: y + 0.28, z: mat.z + 0.32, ry, rz: rngRange(rng, -0.1, 0.1) });
    }
  }
  return parts;
}

/** Sunhollow: a low round hut under a thick straw roof, cream canvas walls. */
function sunHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  // Stone foot, then a low cream canvas wall.
  parts.push({ geo: cyl(r * 0.98, r * 1.04, 0.3, 8), color: S.stone, x, y: y + 0.15, z, ry });
  parts.push({ geo: cyl(r * 0.9, r * 0.96, h * 0.52, 8), color: S.hideLight, x, y: y + 0.3 + h * 0.26, z, ry });
  // A thick straw roof with a golden brim.
  parts.push({ geo: cone(r * 1.18, h * 0.5, 8), color: S.hide, x, y: y + h * 0.66, z, ry });
  for (let i = 0; i < 14; i++) {
    const a = ry + (i / 14) * TAU;
    const rr = r * rngRange(rng, 0.55, 0.98);
    parts.push({ geo: box(0.08, rngRange(rng, 0.45, 0.8), 0.05), color: i % 2 ? S.reed : S.paint2, x: x + Math.cos(a) * rr, y: y + h * 0.5 + rngRange(rng, 0.05, 0.45), z: z + Math.sin(a) * rr, ry: -a, rx: 0.4 });
  }
  // A dark door, and the sun banner beside it.
  const door = local(x, z, ry, 0, r * 0.94);
  parts.push({ geo: box(r * 0.55, h * 0.38, 0.06), color: S.hideDark, x: door.x, y: y + h * 0.23, z: door.z, ry });
  const bp = local(x, z, ry, r * 1.2, r * 0.55);
  parts.push({ geo: cyl(0.05, 0.07, 2.5, 4), color: S.pole, x: bp.x, y: y + 1.25, z: bp.z });
  parts.push({ geo: cyl(0.3, 0.3, 0.04, 8), color: S.paint2, x: bp.x, y: y + 2.3, z: bp.z, rx: Math.PI / 2 });
  parts.push({ geo: box(0.7, 0.04, 0.04), color: S.paint, x: bp.x, y: y + 2.3, z: bp.z, ry: 0.5 });
  // Bee skeps by the door.
  for (let i = 0; i < 3; i++) {
    const p = local(x, z, ry, (i - 1) * 0.72, r * 1.2);
    parts.push({ geo: cyl(0.17, 0.3, 0.4, 6), color: S.reed, x: p.x, y: y + 0.2, z: p.z });
    parts.push({ geo: cyl(0.04, 0.17, 0.18, 6), color: S.hideLight, x: p.x, y: y + 0.49, z: p.z });
  }
  if (watch) {
    // A raised straw canopy over a low deck.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = local(x, z, ry, sx * r * 0.66, sz * r * 0.62);
        parts.push({ geo: cyl(0.08, 0.1, 2.6, 4), color: S.pole, x: p.x, y: y + 1.3, z: p.z });
      }
    }
    parts.push({ geo: box(r * 1.7, 0.12, r * 1.55), color: S.hideLight, x, y: y + 2.6, z, ry });
    parts.push({ geo: cone(r * 1.2, 1.0, 7), color: S.hide, x, y: y + 3.2, z, ry });
    for (let i = 0; i < 6; i++) {
      const p = local(x, z, ry, 0, r * 1.05 - i * 0.1);
      parts.push({ geo: box(r * 0.65, 0.05, 0.05), color: S.poleDark, x: p.x, y: y + 0.4 + i * 0.4, z: p.z, ry });
    }
  } else {
    // Straw bales stacked by the wall.
    const bale = local(x, z, ry, -r * 1.05, r * 0.3);
    for (let i = 0; i < 3; i++) {
      parts.push({ geo: cyl(0.3, 0.32, 0.62, 6), color: S.hide, x: bale.x, y: y + 0.32, z: bale.z + i * 0.7, rx: Math.PI / 2, ry });
    }
  }
  return parts;
}

/** Mothveil: a dark timber frame under pale moth-wing canopies, lamps below. */
function mothHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  const top = y + h * 0.9;
  // Four dark posts and a ridge beam.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = local(x, z, ry, sx * r * 0.6, sz * r * 0.56);
      parts.push({ geo: cyl(0.08, 0.11, h * 0.9, 4), color: S.poleDark, x: p.x, y: y + h * 0.45, z: p.z });
    }
  }
  parts.push({ geo: box(r * 1.4, 0.09, 0.09), color: S.pole, x, y: top, z, ry });
  // Two pale wing canopies, tilted like folded wings, with a painted eye on each.
  for (const side of [-1, 1]) {
    const c = local(x, z, ry, side * r * 0.55, 0);
    parts.push({ geo: tilt(box(r * 1.4, 0.06, r * 1.8), side * 0.42), color: S.hideLight, x: c.x, y: y + h * 0.62, z: c.z, ry });
    parts.push({ geo: cyl(0.24, 0.24, 0.02, 8), color: S.paint, x: c.x, y: y + h * 0.62 + 0.1, z: c.z, ry });
    parts.push({ geo: cyl(0.09, 0.09, 0.03, 8), color: S.paint2, x: c.x, y: y + h * 0.62 + 0.12, z: c.z, ry });
  }
  // A dark cloth wall at the back, and hanging lamps under the eaves.
  const back = local(x, z, ry, 0, -r * 0.56);
  parts.push({ geo: box(r * 1.25, h * 0.55, 0.06), color: S.hide, x: back.x, y: y + h * 0.3, z: back.z, ry });
  for (let i = 0; i < 3; i++) {
    const p = local(x, z, ry, (i - 1) * r * 0.52, r * 0.7);
    parts.push({ geo: box(0.02, 0.5, 0.02), color: S.rope, x: p.x, y: y + h * 0.6, z: p.z });
    parts.push({ geo: ball(0.11, 5), color: S.paint2, x: p.x, y: y + h * 0.6 - 0.32, z: p.z, sy: 1.2 });
    parts.push({ geo: cone(0.09, 0.12, 4), color: S.poleDark, x: p.x, y: y + h * 0.6 - 0.12, z: p.z });
  }
  // A cocoon cot and a folded wing mat at the door.
  const cot = local(x, z, ry, 0, r * 1.0);
  parts.push({ geo: cyl(0.3, 0.26, 1.15, 6), color: S.hideLight, x: cot.x, y: y + 0.2, z: cot.z, rx: Math.PI / 2, ry });
  parts.push({ geo: box(r * 0.72, 0.04, r * 0.5), color: S.hide, x: cot.x, y: y + 0.04, z: cot.z + 0.5, ry });
  if (watch) {
    // A raised platform under a low wing canopy.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = local(x, z, ry, sx * r * 0.64, sz * r * 0.6);
        parts.push({ geo: cyl(0.07, 0.1, 2.7, 4), color: S.poleDark, x: p.x, y: y + 1.35, z: p.z });
      }
    }
    parts.push({ geo: box(r * 1.65, 0.12, r * 1.5), color: S.pole, x, y: y + 2.7, z, ry });
    parts.push({ geo: tilt(box(r * 1.2, 0.05, r * 1.7), 0.35), color: S.hideLight, x, y: y + 2.9, z, ry });
    for (let i = 0; i < 6; i++) {
      const p = local(x, z, ry, 0, r * 1.05 - i * 0.1);
      parts.push({ geo: box(r * 0.65, 0.05, 0.05), color: S.poleDark, x: p.x, y: y + 0.4 + i * 0.42, z: p.z, ry });
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const p = local(x, z, ry, (i - 1) * 0.35, r * 1.25);
      parts.push({ geo: box(0.05, 0.7, 0.05), color: S.poleDark, x: p.x, y: y + 0.35, z: p.z });
      parts.push({ geo: ball(0.09, 5), color: S.paint2, x: p.x, y: y + 0.75, z: p.z });
    }
  }
  return parts;
}

/** Stonewake: courses of slate slabs, a flat slate roof, a stone bench. */
function slateHutParts(rng, S, { x, y, z, ry, r, h, watch }) {
  const parts = [];
  // Dry-stone foot and four courses of slate slab wall.
  parts.push({ geo: cyl(r * 1.02, r * 1.08, 0.26, 8), color: S.ash, x, y: y + 0.13, z, ry });
  let yy = y + 0.26;
  for (let course = 0; course < 4; course++) {
    const rr = r * (1 - course * 0.04);
    const hh = h * 0.155;
    for (let i = 0; i < 8; i++) {
      const a = ry + (i / 8) * TAU + course * 0.2;
      parts.push({
        geo: box(rr * 0.66, hh, 0.2),
        color: i % 3 === 0 ? S.hideLight : S.stone,
        x: x + Math.cos(a) * rr * 0.8,
        y: yy + hh * 0.5,
        z: z + Math.sin(a) * rr * 0.8,
        ry: -a,
      });
    }
    yy += hh;
  }
  // Two flat slate roof slabs with a ridge.
  parts.push({ geo: box(r * 1.75, 0.14, r * 1.5), color: S.hideDark, x, y: yy + 0.08, z, ry });
  parts.push({ geo: box(r * 1.25, 0.1, r * 1.1), color: S.stone, x, y: yy + 0.2, z, ry });
  parts.push({ geo: box(r * 1.3, 0.08, 0.12), color: S.ash, x, y: yy + 0.29, z, ry });
  // Lintel and a dark door.
  const door = local(x, z, ry, 0, r * 0.94);
  parts.push({ geo: box(r * 0.62, 0.1, 0.22), color: S.hideDark, x: door.x, y: yy - h * 0.1, z: door.z, ry });
  parts.push({ geo: box(r * 0.5, h * 0.3, 0.06), color: S.ash, x: door.x, y: y + 0.26 + h * 0.15, z: door.z, ry });
  // A bench and cut slates by the door.
  const bench = local(x, z, ry, -r * 1.05, r * 0.35);
  parts.push({ geo: box(r * 0.8, 0.12, 0.4), color: S.stone, x: bench.x, y: y + 0.42, z: bench.z, ry });
  for (const sx of [-1, 1]) parts.push({ geo: box(0.12, 0.36, 0.34), color: S.hideDark, x: bench.x + sx * r * 0.3, y: y + 0.18, z: bench.z, ry });
  for (let i = 0; i < 4; i++) {
    parts.push({ geo: box(0.5, 0.05, 0.4), color: i % 2 ? S.stone : S.hideLight, x: bench.x + (i % 2) * 0.1, y: y + 0.08 + i * 0.06, z: bench.z + 0.55, ry });
  }
  if (watch) {
    // A stone lookout deck on four piers.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = local(x, z, ry, sx * r * 0.66, sz * r * 0.62);
        parts.push({ geo: box(0.26, 2.6, 0.26), color: S.stone, x: p.x, y: y + 1.3, z: p.z });
      }
    }
    parts.push({ geo: box(r * 1.8, 0.16, r * 1.6), color: S.hideDark, x, y: y + 2.6, z, ry });
    for (let i = 0; i < 4; i++) {
      const p = local(x, z, ry, 0, r * 1.1 - i * 0.12);
      parts.push({ geo: box(r * 0.7, 0.07, 0.3), color: S.stone, x: p.x, y: y + 0.5 + i * 0.5, z: p.z, ry });
    }
  }
  return parts;
}

/* ------------------------------------------------------------------ */
/* Hearts — the middle of each new camp                                 */
/* ------------------------------------------------------------------ */

/** Mirefen: a black pool, reed weirs and a heron effigy. */
function mireHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z + 1.2;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // Black water inside a peat rim.
  parts.push({ geo: groundDisc(fx, fy + 0.04, fz, 3.0, 12), color: S.pool });
  parts.push({ geo: cyl(2.2, 2.3, 0.06, 12), color: S.ash, x: fx, y: fy + 0.07, z: fz });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + rngRange(rng, -0.05, 0.05);
    const r = 2.5 + rngRange(rng, -0.1, 0.1);
    parts.push({ geo: boulderGeometry(rngRange(rng, 0.12, 0.2), 0, rng, 0.4), color: i % 3 === 0 ? S.hide : S.stone, x: fx + Math.cos(a) * r, y: fy + 0.07, z: fz + Math.sin(a) * r, sy: 0.5 });
  }

  // Reed weirs across the near edge.
  for (let i = 0; i < 3; i++) {
    const a = -0.5 + i * 0.42;
    const px = fx + Math.cos(a) * 3.4;
    const pz = fz + Math.sin(a) * 3.4;
    const py = world.heightAt(px, pz);
    parts.push({ geo: box(1.6, 0.85, 0.06), color: i % 2 ? S.reed : S.hideLight, x: px, y: py + 0.5, z: pz, ry: -a });
    for (let k = 0; k < 4; k++) {
      parts.push({ geo: box(0.05, 0.9, 0.1), color: S.poleDark, x: px - Math.cos(-a) * 0.65 + Math.cos(-a) * k * 0.43, y: py + 0.52, z: pz - Math.sin(-a) * 0.65 + Math.sin(-a) * k * 0.43, ry: -a });
    }
    world.collision.addBox(px, pz, 0.85, 0.16, 'tribe-weir', false);
  }

  // A heron effigy on a tall pole.
  const hx = fx + 4.3;
  const hz = fz - 1.0;
  const hy = world.heightAt(hx, hz);
  parts.push({ geo: cyl(0.06, 0.09, 3.2, 5), color: S.pole, x: hx, y: hy + 1.6, z: hz });
  parts.push({ geo: ball(0.18, 6), color: S.bone, x: hx, y: hy + 3.3, z: hz, sz: 1.3 });
  parts.push({ geo: cone(0.04, 0.65, 4), color: S.paint2, x: hx + 0.04, y: hy + 3.26, z: hz + 0.42, rx: Math.PI / 2 });
  for (let i = 0; i < 3; i++) {
    parts.push({ geo: box(0.03, 0.45, 0.03), color: S.rope, x: hx - 0.18, y: hy + 2.75 - i * 0.28, z: hz, rz: 0.2 });
    parts.push({ geo: ball(0.06, 4), color: S.bone, x: hx - 0.3, y: hy + 2.6 - i * 0.28, z: hz, sy: 1.3 });
  }
  world.collision.addCircle(hx, hz, 0.3, 'tribe-pole');

  // A mossy fire on the bank.
  const cx = fx - 3.6;
  const cz = fz + 2.4;
  const cy = world.heightAt(cx, cz);
  parts.push({ geo: groundDisc(cx, cy + 0.04, cz, 0.85, 8), color: S.ash });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    parts.push({ geo: boulderGeometry(rngRange(rng, 0.1, 0.17), 0, rng, 0.4), color: S.stone, x: cx + Math.cos(a) * 0.78, y: cy + 0.07, z: cz + Math.sin(a) * 0.78, sy: 0.5 });
  }
  parts.push({ geo: cone(0.3, 0.4, 5), color: S.ember, x: cx, y: cy + 0.2, z: cz });

  built.push(baked(rng, parts));
  fire(fx, fy, fz, 1.1, false);
  fire(cx, cy, cz, 0.8);
  world.collision.addCircle(fx, fz, 2.6, 'tribe-pool');
  world.collision.addCircle(cx, cz, 0.9, 'tribe-fire');
}

/** Sunhollow: a golden sun disc on a stone altar, straw and bee skeps round it. */
function sunHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z + 1.2;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // A ring of flat stones, then the altar and its sun disc.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    parts.push({ geo: cyl(0.55, 0.55, 0.12, 6), color: i % 2 ? S.stone : S.hideDark, x: fx + Math.cos(a) * 3.1, y: fy + 0.06, z: fz + Math.sin(a) * 3.1, ry: rng() * TAU });
  }
  parts.push({ geo: cyl(0.9, 1.1, 0.5, 8), color: S.stone, x: fx, y: fy + 0.25, z: fz });
  parts.push({ geo: cyl(0.8, 0.8, 0.1, 8), color: S.paint2, x: fx, y: fy + 0.55, z: fz });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    parts.push({ geo: box(0.7, 0.05, 0.12), color: i % 2 ? S.paint : S.hide, x: fx + Math.cos(a) * 1.35, y: fy + 0.62, z: fz + Math.sin(a) * 1.35, ry: -a });
  }

  // Straw bales and bee skeps round the ring.
  for (let i = 0; i < 4; i++) {
    const a = 0.8 + i * 0.5;
    const px = fx + Math.cos(a) * 4.2;
    const pz = fz + Math.sin(a) * 4.2;
    const py = world.heightAt(px, pz);
    parts.push({ geo: cyl(0.35, 0.38, 0.8, 7), color: S.hide, x: px, y: py + 0.4, z: pz });
    parts.push({ geo: cone(0.38, 0.35, 7), color: S.reed, x: px, y: py + 0.9, z: pz });
    world.collision.addCircle(px, pz, 0.4, 'tribe-straw');
  }

  // A small fire in a stone bowl on the altar.
  parts.push({ geo: cyl(0.34, 0.26, 0.24, 7), color: S.ash, x: fx, y: fy + 0.72, z: fz });
  parts.push({ geo: cone(0.28, 0.34, 5), color: S.ember, x: fx, y: fy + 0.88, z: fz });

  built.push(baked(rng, parts));
  fire(fx, fy + 0.55, fz, 1.0);
  world.collision.addCircle(fx, fz, 1.4, 'tribe-altar');
}

/** Mothveil: a lamp tree with pale wing cloth, and a small fire beneath. */
function mothHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z + 1.2;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // The lamp tree: a tall dark pole with two cross-arms.
  parts.push({ geo: cyl(0.12, 0.18, 4.6, 5), color: S.poleDark, x: fx, y: fy + 2.3, z: fz });
  for (let level = 0; level < 2; level++) {
    const yy = fy + 2.6 + level * 0.9;
    parts.push({ geo: box(3.2 - level * 0.8, 0.08, 0.08), color: S.pole, x: fx, y: yy, z: fz, ry: level * 0.6 });
    const span = (3.2 - level * 0.8) / 2;
    for (const side of [-1, 1]) {
      const px = fx + Math.cos(level * 0.6) * side * span;
      const pz = fz - Math.sin(level * 0.6) * side * span;
      parts.push({ geo: box(0.02, 0.5, 0.02), color: S.rope, x: px, y: yy - 0.25, z: pz });
      parts.push({ geo: ball(0.13, 5), color: S.paint2, x: px, y: yy - 0.55, z: pz, sy: 1.2 });
    }
  }

  // Pale wing cloth hung from the arms.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    const px = fx + Math.cos(a) * 2.2;
    const pz = fz + Math.sin(a) * 2.2;
    parts.push({ geo: tilt(box(1.1, 0.04, 1.7), 0.35), color: S.hideLight, x: px, y: fy + 2.2 + (i % 2) * 0.5, z: pz, ry: -a });
    parts.push({ geo: cyl(0.16, 0.16, 0.02, 6), color: S.paint, x: px, y: fy + 2.26 + (i % 2) * 0.5, z: pz });
  }

  // A small fire under the tree, on a ring of stones.
  const cx = fx + 0.9;
  const cz = fz + 2.0;
  const cy = world.heightAt(cx, cz);
  parts.push({ geo: groundDisc(cx, cy + 0.04, cz, 0.8, 8), color: S.ash });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    parts.push({ geo: boulderGeometry(rngRange(rng, 0.1, 0.16), 0, rng, 0.4), color: S.stone, x: cx + Math.cos(a) * 0.72, y: cy + 0.07, z: cz + Math.sin(a) * 0.72, sy: 0.5 });
  }
  parts.push({ geo: cone(0.3, 0.4, 5), color: S.ember, x: cx, y: cy + 0.2, z: cz });

  built.push(baked(rng, parts));
  fire(fx, fy, fz, 0.9, false);
  fire(cx, cy, cz, 0.8);
  world.collision.addCircle(fx, fz, 0.5, 'tribe-lamp');
  world.collision.addCircle(cx, cz, 0.9, 'tribe-fire');
}

/** Stonewake: a slate kiln with a coal mouth, a chisel rack and an anvil. */
function slateHeart(rng, S, d, world, built, fire) {
  const fx = d.x;
  const fz = d.z + 1.2;
  const fy = world.heightAt(fx, fz);
  const parts = [];

  // The kiln: courses of slate stacked into a dome.
  let y = fy;
  let r = 1.5;
  for (let course = 0; course < 5; course++) {
    const count = 8 - course;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + course * 0.4;
      parts.push({ geo: box(r * 0.62, 0.34, 0.3), color: i % 3 === 0 ? S.hideLight : S.stone, x: fx + Math.cos(a) * r, y: y + 0.17, z: fz + Math.sin(a) * r, ry: -a });
    }
    y += 0.34;
    r *= 0.72;
  }
  parts.push({ geo: box(0.7, 0.16, 0.5), color: S.hideDark, x: fx, y: y + 0.08, z: fz });

  // The mouth, and the coals inside.
  parts.push({ geo: box(0.5, 0.42, 0.06), color: S.ash, x: fx, y: fy + 0.25, z: fz + 1.45 });
  parts.push({ geo: cone(0.28, 0.34, 5), color: S.ember, x: fx, y: fy + 0.22, z: fz + 1.5 });

  // The chisel rack and anvil beside it.
  const ax = fx - 4.2;
  const az = fz + 2.0;
  const ay = world.heightAt(ax, az);
  parts.push({ geo: box(0.9, 0.3, 0.6), color: S.stone, x: ax, y: ay + 0.35, z: az });
  for (const side of [-1, 1]) parts.push({ geo: cyl(0.04, 0.06, 2.0, 4), color: S.pole, x: ax + side * 1.2, y: ay + 1.0, z: az });
  parts.push({ geo: box(2.6, 0.06, 0.06), color: S.poleDark, x: ax, y: ay + 1.8, z: az });
  for (let i = 0; i < 5; i++) {
    parts.push({ geo: cyl(0.025, 0.04, 0.7, 4), color: S.bone, x: ax - 0.8 + i * 0.4, y: ay + 1.5, z: az });
  }

  // Cut slates stacked by the kiln.
  for (let i = 0; i < 5; i++) {
    parts.push({ geo: box(0.7, 0.06, 0.5), color: i % 2 ? S.stone : S.hideLight, x: fx + 3.0, y: fy + 0.06 + i * 0.065, z: fz + 1.6 });
  }

  built.push(baked(rng, parts));
  fire(fx, fy + 0.3, fz + 1.6, 1.2);
  world.collision.addCircle(fx, fz, 1.9, 'tribe-kiln');
  world.collision.addBox(ax, az, 1.4, 0.5, 'tribe-rack', false);
}

const SHELTERS = {
  thornclaw: hutParts,
  ember: emberHutParts,
  tide: tideHutParts,
  cairn: cairnHutParts,
  mire: mireHutParts,
  sun: sunHutParts,
  moth: mothHutParts,
  slate: slateHutParts,
};
const HEARTS = {
  thornclaw: thornclawHeart,
  ember: emberHeart,
  tide: tideHeart,
  cairn: cairnHeart,
  mire: mireHeart,
  sun: sunHeart,
  moth: mothHeart,
  slate: slateHeart,
};
const WORK = { thornclaw: thornclawWork, ember: emberWork, tide: tideWork, cairn: cairnWork };
const RIM = { thornclaw: thornclawRim, ember: emberRim, tide: tideRim, cairn: cairnRim };

export class WildCamp {
  constructor(scene, world, data) {
    this.world = world;
    this.data = data;
    this.style = STYLES[data.style] ?? STYLES.thornclaw;
    this.group = new THREE.Group();
    this.group.name = `wild-camp-${data.key ?? 'thornclaw'}`;
    scene.add(this.group);
    this.fires = [];
    this.glowMaterial = null;
    this._glowLevel = 0;
  }

  /** Built once the terrain exists. Lighting is handed in for the fire lights. */
  build(lighting) {
    const d = this.data;
    const S = this.style;
    const rng = makeRng(d.x * 977 + d.z * 311 + String(d.key).length * 61);
    const built = [];

    // ---- The shelters: one merged section, sat on the camp shelf ----
    const huts = [];
    const shelter = SHELTERS[d.style] ?? SHELTERS.thornclaw;
    for (const hut of d.huts) {
      const a = (hut.a * Math.PI) / 180;
      const x = d.x + Math.sin(a) * hut.r;
      const z = d.z + Math.cos(a) * hut.r;
      const y = this.world.heightAt(x, z);
      huts.push(
        ...shelter(rng, S, {
          x,
          y,
          z,
          ry: hut.ry,
          r: rngRange(rng, 2.1, 2.6),
          h: rngRange(rng, 2.9, 3.5),
          watch: hut.kind === 'watch',
        })
      );
      this.world.collision.addCircle(x, z, 2.0, 'tribe-hut');
    }
    built.push(baked(rng, huts));

    // ---- The heart of the camp, and its fire ----
    const fire = (x, y, z, scale = 1, light = true) => this.addFire(lighting, x, y, z, scale, light);
    (HEARTS[d.style] ?? HEARTS.thornclaw)(rng, S, d, this.world, built, fire);

    // ---- The working life: racks, drums, nets, skulls ----
    (WORK[d.style] ?? WORK.thornclaw)(rng, S, d, this.world, built);

    // ---- The rim: totems, banners, gates ----
    (RIM[d.style] ?? RIM.thornclaw)(rng, S, d, this.world, built);

    // One mesh for the whole camp. Each section arrives painted and flat, so
    // the merge is only ever gluing like with like.
    const mesh = new THREE.Mesh(merge(built), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.name = `wild-camp-mesh-${d.key ?? 'thornclaw'}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /**
   * A fire: a warm point light above it (unless the camp keeps that honour
   * for its heart alone), and a soft glow disc that comes up at dusk.
   */
  addFire(lighting, x, y, z, scale = 1, light = true) {
    const S = this.style;
    if (light) {
      const fire = lighting.addTorch({
        x,
        y: y + 0.9,
        z,
        color: S.fire,
        intensity: 16 * scale,
        distance: 20 * scale,
      });
      this.fires.push(fire);
    }

    if (!this.glowMaterial) {
      this.glowMaterial = new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: S.glow,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
    }
    const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2 * scale, 5.2 * scale), this.glowMaterial);
    glowMesh.rotation.x = -Math.PI / 2;
    glowMesh.position.set(x, y + 0.09, z);
    glowMesh.renderOrder = 1;
    this.group.add(glowMesh);
  }

  /** The fire glow follows the lantern's dusk curve, so day reads as embers. */
  setNight(night) {
    if (!this.glowMaterial) return;
    const level = 0.22 + 0.78 * Math.max(0, Math.min(1, night));
    if (Math.abs(level - this._glowLevel) < 0.002) return;
    this._glowLevel = level;
    const base = new THREE.Color(this.style.glow);
    this.glowMaterial.color.setRGB(base.r * level, base.g * level, base.b * level + 0.1);
  }
}
