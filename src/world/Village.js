/**
 * Village — one human settlement built from data in WorldData.villages.
 *
 * Small and medium villages are open hamlets; large and gigantic ones sit
 * inside stone walls with gate towers. Buildings line streets that radiate
 * from a market plaza with a well or fountain. Every building records a door
 * and work spots on a simple walk graph, so Villagers can follow real lanes
 * between home, work and the square.
 *
 * Geometry is baked per building and then merged into one mesh for the whole
 * village. Footprints are rotated collision boxes that match each building.
 */
import * as THREE from 'three';
import { makeRng, TAU } from '../core/MathUtils.js';
import { flatten, merge, paint, place, sceneryMaterial } from '../render/GeoUtils.js';
import { VILLAGE_PEOPLE } from '../systems/GoldData.js';

export { VILLAGE_PEOPLE };

const STYLES = {
  small: {
    wall: '#c8b48c',
    wall2: '#b7a17b',
    stone: '#918b7c',
    timber: '#6a5035',
    roof: '#b69a5a',
    roof2: '#9e8448',
    door: '#4a3523',
    window: '#e9c26d',
    awning: ['#9a5942', '#d4b270'],
    lane: '#8a785c',
    plaza: '#947f60',
    field: '#6d5a3e',
    crop: '#99a252',
    water: '#5d8790',
  },
  medium: {
    wall: '#d0be97',
    wall2: '#c0ac82',
    stone: '#8d897c',
    timber: '#624a32',
    roof: '#85604a',
    roof2: '#6f503f',
    door: '#493522',
    window: '#efc675',
    awning: ['#7e4452', '#d3b27b'],
    lane: '#897b64',
    plaza: '#968971',
    field: '#6b583d',
    crop: '#8fa24c',
    water: '#5d8790',
  },
  large: {
    wall: '#c9bfa7',
    wall2: '#b7ac92',
    stone: '#8b8a80',
    timber: '#5b4630',
    roof: '#78554a',
    roof2: '#61443b',
    door: '#3d2b1d',
    window: '#f2c874',
    awning: ['#8b3f37', '#d4b370'],
    lane: '#8d8576',
    plaza: '#9b9485',
    field: '#69573e',
    crop: '#88a14e',
    water: '#5d8790',
  },
  gigantic: {
    wall: '#d5ccb6',
    wall2: '#c3b89f',
    stone: '#9b998f',
    timber: '#58422e',
    roof: '#505d6c',
    roof2: '#404d5e',
    door: '#34261a',
    window: '#f6ce7c',
    awning: ['#3f5078', '#cba753'],
    lane: '#999283',
    plaza: '#a7a193',
    field: '#67563e',
    crop: '#809d4f',
    water: '#5f8d9b',
  },
};

const SIZE = {
  small: { plazaR: 5.0, roadHalf: 1.5, spokes: 3, rot: 0.45, gap: 0.9, endPad: 1.9, walled: false, stalls: 2 },
  medium: { plazaR: 7.0, roadHalf: 1.8, spokes: 4, rot: 0.58, gap: 1.1, endPad: 2.8, walled: false, stalls: 4 },
  large: { plazaR: 9.5, roadHalf: 2.1, spokes: 6, rot: 0.22, gap: 1.3, endPad: 4.4, walled: true, wallH: 3.2, wallT: 1.0, stalls: 6 },
  gigantic: { plazaR: 13.5, roadHalf: 2.5, spokes: 8, rot: 0.18, gap: 1.4, endPad: 4.8, walled: true, wallH: 4.2, wallT: 1.25, stalls: 8 },
};

/** Building plan per size. Order puts civic landmarks nearest the plaza. */
const PLANS = {
  small: [
    { kind: 'barn' },
    { kind: 'workshop', trade: 'carpenter' },
    { kind: 'house' }, { kind: 'house' }, { kind: 'house' }, { kind: 'house' },
    { kind: 'field' },
  ],
  medium: [
    { kind: 'chapel' },
    { kind: 'inn' },
    { kind: 'smithy' },
    { kind: 'bakery' },
    { kind: 'barn' },
    { kind: 'watchtower' },
    ...Array.from({ length: 9 }, () => ({ kind: 'house' })),
    { kind: 'field' }, { kind: 'field' },
  ],
  large: [
    { kind: 'hall' },
    { kind: 'chapel' },
    { kind: 'barracks' },
    { kind: 'inn' }, { kind: 'inn' },
    { kind: 'smithy' }, { kind: 'smithy' },
    { kind: 'workshop', trade: 'weaver' },
    { kind: 'workshop', trade: 'carpenter' },
    { kind: 'bakery' },
    { kind: 'barn' }, { kind: 'barn' },
    { kind: 'tenement' }, { kind: 'tenement' },
    ...Array.from({ length: 16 }, () => ({ kind: 'house' })),
    { kind: 'field' }, { kind: 'field' }, { kind: 'field' },
  ],
  gigantic: [
    { kind: 'keep' },
    { kind: 'cathedral' },
    { kind: 'guildhall' }, { kind: 'guildhall' },
    { kind: 'barracks' },
    { kind: 'inn' }, { kind: 'inn' }, { kind: 'inn' }, { kind: 'inn' },
    { kind: 'smithy' }, { kind: 'smithy' }, { kind: 'smithy' }, { kind: 'smithy' },
    { kind: 'workshop', trade: 'carpenter' }, { kind: 'workshop', trade: 'weaver' },
    { kind: 'workshop', trade: 'carpenter' }, { kind: 'workshop', trade: 'weaver' },
    { kind: 'bakery' }, { kind: 'bakery' },
    { kind: 'barn' }, { kind: 'barn' },
    { kind: 'tenement' }, { kind: 'tenement' }, { kind: 'tenement' }, { kind: 'tenement' },
    ...Array.from({ length: 6 }, () => ({ kind: 'townhouse' })),
    ...Array.from({ length: 20 }, () => ({ kind: 'house' })),
    { kind: 'field' }, { kind: 'field' }, { kind: 'field' }, { kind: 'field' },
  ],
};

const HOME_KINDS = new Set(['house', 'townhouse', 'tenement', 'inn', 'keep', 'guildhall']);
const CRAFT_SPOTS = { smithy: 3, bakery: 3, workshop: 3 };

function specFor(item, size) {
  switch (item.kind) {
    case 'house':
      return { w: 5.4, d: 4.4, h: size === 'small' ? 2.5 : 2.8, stories: 1, roofH: size === 'small' ? 2.1 : 1.9 };
    case 'townhouse':
      return { w: 5.9, d: 4.7, h: 5.2, stories: 2, roofH: 2.0 };
    case 'tenement':
      return { w: 6.4, d: 5.0, h: 6.6, stories: 3, roofH: 1.9 };
    case 'barn':
      return { w: 7.0, d: 5.2, h: 3.1, roofH: 2.4 };
    case 'smithy':
      return { w: 6.2, d: 4.8, h: 2.9, roofH: 1.9 };
    case 'bakery':
      return { w: 5.8, d: 4.4, h: 2.8, roofH: 1.9 };
    case 'workshop':
      return { w: 6.0, d: 4.6, h: 2.8, roofH: 1.9 };
    case 'inn':
      return { w: 6.6, d: 4.8, h: 5.0, stories: 2, roofH: 2.2 };
    case 'chapel':
      return { w: 6.4, d: 6.0, h: 4.2, roofH: 2.6 };
    case 'cathedral':
      return { w: 8.8, d: 8.2, h: 6.8, roofH: 3.2 };
    case 'hall':
      return { w: 8.4, d: 5.4, h: 5.0, roofH: 2.5 };
    case 'guildhall':
      return { w: 7.8, d: 5.2, h: 5.0, stories: 2, roofH: 2.3 };
    case 'keep':
      return { w: 11.0, d: 8.8, h: 7.4, roofH: 0 };
    case 'barracks':
      return { w: 7.8, d: 4.6, h: 3.1, roofH: 1.8 };
    case 'watchtower':
      return { w: 2.6, d: 2.6, h: 6.0, roofH: 0 };
    case 'field':
      return size === 'small' ? { w: 3.6, d: 3.0, h: 0, roofH: 0 } : { w: 4.8, d: 3.4, h: 0, roofH: 0 };
    default:
      return { w: 5.4, d: 4.4, h: 2.8, stories: 1, roofH: 1.9 };
  }
}

/** A clean triangular-prism gable roof: ridge along X, slopes falling to ±Z. */
function gableGeometry(w, d, h) {
  const A = [-w / 2, 0, d / 2];
  const B = [w / 2, 0, d / 2];
  const C = [w / 2, h, 0];
  const D = [-w / 2, h, 0];
  const E = [-w / 2, 0, -d / 2];
  const F = [w / 2, 0, -d / 2];
  const G = [w / 2, h, 0];
  const H = [-w / 2, h, 0];
  const tris = [
    A, B, C, A, C, D, // front slope
    F, E, H, F, H, G, // back slope
    D, E, A, // left gable
    C, B, F, // right gable
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

class Builder {
  constructor(village) {
    this.v = village;
    this.s = village.style;
    this.rng = village.rng;
    this.parts = [];
  }

  add(geo, color, t = {}) {
    const g = paint(flatten(geo), color, this.rng, 0.075);
    place(g, t);
    this.parts.push(g);
    return g;
  }

  box(w, h, d, color, t = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, t);
  }

  cyl(rt, rb, h, seg, color, t = {}) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, t);
  }

  cone(r, h, seg, color, t = {}) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, t);
  }

  ico(r, color, t = {}, detail = 0) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, t);
  }

  sphere(r, color, t = {}, ws = 8, hs = 6) {
    return this.add(new THREE.SphereGeometry(r, ws, hs), color, t);
  }

  gable(w, d, h, color, t = {}) {
    return this.add(gableGeometry(w, d, h), color, t);
  }

  /** Build geometry in local coordinates (front = +Z) and place it rotated. */
  buildAt(x, z, ry, fn) {
    const start = this.parts.length;
    fn();
    const local = this.parts.splice(start);
    if (!local.length) return;
    const g = merge(local);
    place(g, { x, y: 0.03, z, ry });
    this.parts.push(g);
  }

  window(x, y, z, { w = 0.6, h = 0.7, shutter = null } = {}) {
    const s = this.s;
    const sh = shutter ?? s.awning[0];
    this.box(w + 0.15, h + 0.15, 0.06, s.timber, { x, y, z: z + 0.005 });
    this.box(w, h, 0.08, s.window, { x, y, z: z + 0.022 });
    this.box(0.05, h, 0.09, s.timber, { x, y, z: z + 0.027 });
    this.box(w, 0.05, 0.09, s.timber, { x, y, z: z + 0.027 });
    this.box(0.2, h + 0.08, 0.05, sh, { x: x - w / 2 - 0.16, y, z: z + 0.02 });
    this.box(0.2, h + 0.08, 0.05, sh, { x: x + w / 2 + 0.16, y, z: z + 0.02 });
  }

  frontDoor(zf, { w = 0.95, h = 1.58, x = 0, color = null, step = true, frame = null } = {}) {
    const s = this.s;
    this.box(w + 0.18, h + 0.18, 0.07, frame ?? s.timber, { x, y: 0.32 + h / 2 + 0.02, z: zf + 0.005 });
    this.box(w, h, 0.085, color ?? s.door, { x, y: 0.32 + h / 2, z: zf + 0.02 });
    this.box(0.07, 0.07, 0.05, '#d0b060', { x: x + w * 0.27, y: 0.32 + h * 0.5, z: zf + 0.075 });
    if (step) this.box(w + 0.45, 0.14, 0.44, s.stone, { x, y: 0.17, z: zf + 0.22 });
  }

  awning(w, zFront, reach, y, accent) {
    const s = this.s;
    const count = 4;
    const span = w - 0.7;
    const segW = span / count;
    for (let i = 0; i < count; i++) {
      const x = -span / 2 + segW * (i + 0.5);
      this.box(segW + 0.03, 0.09, reach, i % 2 ? s.awning[1] : accent, {
        x,
        y,
        z: zFront + reach / 2,
        rx: 0.16,
      });
    }
    for (const side of [-1, 1]) {
      this.box(0.15, y - 0.23, 0.15, s.timber, {
        x: side * (w / 2 - 0.55),
        y: (y - 0.2) / 2,
        z: zFront + reach - 0.16,
      });
    }
  }

  house(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    const h = o.h ?? 2.7;
    const stories = o.stories ?? 1;
    const roofH = o.roofH ?? 1.9;
    const roofColor = o.roofColor ?? s.roof;
    const wall = o.wall ?? s.wall;
    const wall2 = o.wall2 ?? s.wall2;
    const timber = o.timber ?? true;
    const chimney = o.chimney ?? true;
    const door = o.door ?? true;
    const windows = o.windows ?? true;

    this.box(w + 0.28, 0.34, d + 0.28, s.stone, { y: 0.17 });
    const storyH = h / stories;
    for (let st = 0; st < stories; st++) {
      const sw = w + (st ? 0.16 : 0);
      const sd = d + (st ? 0.08 : 0);
      const y0 = 0.32 + st * storyH;
      const sy = y0 + storyH / 2;
      this.box(sw, storyH, sd, st ? wall2 : wall, { y: sy });
      this.box(sw + 0.06, 0.14, sd + 0.06, s.timber, { y: y0 + 0.07 });
      if (st === stories - 1) this.box(sw + 0.06, 0.13, sd + 0.06, s.timber, { y: y0 + storyH - 0.065 });
      if (timber) {
        for (const sx of [-1, 1]) {
          this.box(0.14, storyH, 0.09, s.timber, { x: sx * (sw / 2 - 0.07), z: sd / 2 + 0.025, y: sy });
        }
        if (st === 0) {
          this.box(0.1, storyH * 0.62, 0.07, s.timber, { x: -sw * 0.29, z: sd / 2 + 0.03, y: sy, rz: 0.42 });
          this.box(0.1, storyH * 0.62, 0.07, s.timber, { x: sw * 0.29, z: sd / 2 + 0.03, y: sy, rz: -0.42 });
        }
      }
      const zf = sd / 2 + 0.035;
      if (windows) {
        const wy = y0 + storyH * 0.58;
        if (st === 0 && door) {
          this.frontDoor(zf);
          const xs = sw > 5.6 ? [-sw * 0.34, sw * 0.34] : [-sw * 0.31, sw * 0.31];
          for (const wx of xs) this.window(wx, wy, zf, { shutter: o.shutter });
        } else {
          const n = sw > 6 ? [-sw * 0.33, 0, sw * 0.33] : [-sw * 0.28, sw * 0.28];
          for (const wx of n) this.window(wx, wy, zf, { shutter: o.shutter });
        }
      }
    }
    this.gable(w + 0.62, d + 0.62, roofH, roofColor, { y: 0.32 + h - 0.02 });
    this.box(w + 0.7, 0.1, 0.18, s.timber, { y: 0.32 + h + roofH - 0.03 });
    if (chimney) {
      const cx = w * 0.27;
      const cz = -d * 0.16;
      const ch = roofH + 1.0;
      this.box(0.5, ch, 0.5, s.stone, { x: cx, y: 0.32 + h - 0.2 + ch / 2, z: cz });
      this.box(0.66, 0.15, 0.66, '#77736a', { x: cx, y: 0.32 + h - 0.2 + ch + 0.06, z: cz });
    }
  }

  barn(o) {
    const s = this.s;
    this.house({
      ...o,
      door: false,
      windows: false,
      wall: o.wall ?? '#8a6a49',
      wall2: o.wall2 ?? '#7c5f41',
      roofColor: o.roofColor ?? s.roof2,
      chimney: false,
    });
    const d = o.d;
    const zf = d / 2 + 0.05;
    this.box(3.2, 2.5, 0.09, s.timber, { y: 0.32 + 1.25, z: zf });
    for (const side of [-1, 1]) {
      this.box(1.35, 2.25, 0.1, '#493425', { x: side * 0.72, y: 0.32 + 1.14, z: zf + 0.03 });
      this.box(0.1, 2.0, 0.11, s.timber, { x: side * 0.72, y: 0.32 + 1.14, z: zf + 0.045, rz: side * 0.65 });
    }
    this.box(1.0, 0.95, 0.09, '#3f2e21', { y: 0.32 + o.h + o.roofH * 0.35, z: d / 2 + 0.33 });
    this.box(0.95, 0.55, 0.6, '#c4a55a', { x: -o.w * 0.34, y: 0.62, z: d / 2 + 0.5, ry: 0.12 });
    this.box(0.85, 0.5, 0.55, '#b6954c', { x: -o.w * 0.33, y: 1.12, z: d / 2 + 0.48, ry: -0.08 });
  }

  forge(o) {
    const s = this.s;
    const trade = o.trade ?? 'smithy';
    const accent = trade === 'baker' ? s.awning[0] : s.awning[0];
    this.house({
      ...o,
      stories: 1,
      roofColor: trade === 'baker' ? s.roof2 : s.roof,
      wall: o.wall ?? s.wall2,
      wall2: s.wall,
      shutter: s.awning[1],
      chimney: false,
    });
    const w = o.w;
    const d = o.d;
    const zf = d / 2 + 0.05;
    const cx = -w * 0.28;
    const cz = -d * 0.18;
    const topY = 0.32 + o.h + o.roofH + 1.0;
    this.box(0.7, topY - 0.3, 0.7, s.stone, { x: cx, y: 0.3 + (topY - 0.3) / 2, z: cz });
    this.box(0.9, 0.18, 0.9, '#777268', { x: cx, y: topY, z: cz });
    this.awning(w, zf, 1.15, 2.35, accent);

    if (trade === 'smithy') {
      this.box(1.5, 1.25, 0.9, s.stone, { x: -w * 0.28, y: 0.95, z: d / 2 + 0.5 });
      this.box(0.78, 0.2, 0.66, '#e08a3c', { x: -w * 0.28, y: 1.62, z: d / 2 + 0.5 });
      this.box(0.58, 0.42, 0.36, '#6f7477', { x: w * 0.24, y: 0.5, z: d / 2 + 0.56 });
      this.box(0.82, 0.18, 0.42, '#3e4244', { x: w * 0.24, y: 0.8, z: d / 2 + 0.56 });
      this.box(0.07, 1.25, 0.07, s.timber, { x: w * 0.38, y: 1.75, z: zf + 0.06 });
      this.box(0.5, 0.07, 0.07, s.timber, { x: w * 0.38, y: 2.25, z: zf + 0.06 });
    } else if (trade === 'baker') {
      this.ico(0.8, '#b09a7d', { x: w * 0.25, y: 0.95, z: d / 2 + 0.38, sx: 1.12, sy: 0.85, sz: 0.92 }, 1);
      this.box(0.48, 0.38, 0.12, '#2f2218', { x: w * 0.25, y: 0.98, z: d / 2 + 1.13 });
      this.box(0.9, 0.16, 0.55, s.timber, { x: -w * 0.1, y: 1.12, z: d / 2 + 0.45 });
      this.box(0.55, 0.22, 0.4, '#c19a55', { x: -w * 0.1, y: 1.3, z: d / 2 + 0.45 });
      for (const bx of [-0.34, -0.1, 0.14]) this.ico(0.13, '#d8ae63', { x: bx, y: 1.52, z: d / 2 + 0.45, sy: 0.7 });
    } else {
      this.box(1.9, 0.16, 0.64, s.timber, { x: -w * 0.12, y: 1.0, z: d / 2 + 0.5 });
      for (const lx of [-0.95, 0.75]) this.box(0.12, 0.95, 0.12, s.timber, { x: lx, y: 0.52, z: d / 2 + 0.5 });
      if (trade === 'weaver') {
        this.box(0.12, 1.9, 0.12, s.timber, { x: w * 0.3, y: 1.2, z: d / 2 + 0.48 });
        this.box(0.8, 1.15, 0.08, accent, { x: w * 0.3, y: 1.45, z: d / 2 + 0.54 });
        this.box(0.8, 0.08, 0.08, '#d9c9a8', { x: w * 0.3, y: 1.95, z: d / 2 + 0.54 });
        this.box(0.8, 0.08, 0.08, '#d9c9a8', { x: w * 0.3, y: 1.25, z: d / 2 + 0.54 });
      } else {
        this.box(1.35, 0.26, 0.48, '#a98558', { x: w * 0.28, y: 0.58, z: d / 2 + 0.5, ry: 0.15 });
        this.box(1.15, 0.23, 0.42, '#b99562', { x: w * 0.27, y: 0.82, z: d / 2 + 0.48, ry: -0.08 });
        this.box(0.66, 0.44, 0.46, s.timber, { x: -w * 0.37, y: 0.58, z: d / 2 + 0.46 });
      }
    }
  }

  inn(o) {
    const s = this.s;
    this.house({ ...o, stories: 2, shutter: s.awning[0] });
    const w = o.w;
    const d = o.d;
    const zf = d / 2 + 0.05;
    const sx = w / 2 - 0.5;
    const sz = d / 2 + 0.2;
    this.box(0.12, 2.45, 0.12, s.timber, { x: sx, y: 1.45, z: sz });
    this.box(0.85, 0.1, 0.1, s.timber, { x: sx - 0.32, y: 2.6, z: sz });
    this.box(0.62, 0.52, 0.09, s.awning[0], { x: sx - 0.38, y: 2.25, z: sz });
    this.box(0.24, 0.24, 0.12, '#d7b25c', { x: sx - 0.38, y: 2.26, z: sz + 0.04 });
    this.box(0.15, 0.25, 0.15, s.window, { x: -w * 0.36, y: 2.2, z: zf + 0.06 });
    this.cyl(0.32, 0.35, 0.85, 8, '#775434', { x: -w / 2 + 0.48, y: 0.45, z: d / 2 + 0.52 });
    this.cyl(0.3, 0.33, 0.78, 8, '#84603d', { x: -w / 2 + 1.12, y: 0.42, z: d / 2 + 0.48 });
  }

  chapel(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    const h = o.h ?? 4.2;
    const roofH = o.roofH ?? 2.6;
    this.box(w + 0.35, 0.4, d + 0.35, s.stone, { y: 0.2 });
    this.box(w, h, d, '#c7bfa9', { y: 0.38 + h / 2 });
    this.box(w + 0.08, 0.18, d + 0.08, s.timber, { y: 0.38 + h - 0.09 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box(0.4, h * 0.72, 0.4, s.stone, { x: sx * (w / 2 - 0.12), z: sz * (d / 2 - 0.12), y: 0.38 + h * 0.36 });
      }
    }
    const zf = d / 2 + 0.04;
    for (const wx of [-w * 0.32, w * 0.32]) {
      this.box(0.62, 1.47, 0.05, s.timber, { x: wx, y: 0.38 + 2.5, z: zf - 0.005 });
      this.box(0.5, 1.35, 0.08, s.window, { x: wx, y: 0.38 + 2.5, z: zf + 0.01 });
    }
    this.box(1.65, 2.5, 0.1, s.timber, { y: 0.38 + 1.25, z: zf });
    this.box(1.35, 2.25, 0.11, s.door, { y: 0.38 + 1.12, z: zf + 0.02 });
    this.box(0.08, 2.25, 0.12, '#3a2b1e', { y: 0.38 + 1.12, z: zf + 0.03 });
    this.box(2.6, 0.14, 0.6, s.stone, { y: 0.1, z: d / 2 + 0.62 });
    this.cyl(0.72, 0.72, 0.06, 10, s.timber, { y: 0.38 + 3.45, z: zf - 0.005, rx: Math.PI / 2 });
    this.cyl(0.6, 0.6, 0.08, 10, s.window, { y: 0.38 + 3.45, z: zf + 0.02, rx: Math.PI / 2 });
    this.gable(w + 0.6, d + 0.6, roofH, s.roof2, { y: 0.38 + h });
    this.box(w + 0.65, 0.1, 0.18, s.timber, { y: 0.38 + h + roofH - 0.03 });
    const ridgeY = 0.38 + h + roofH;
    const tz = -d * 0.05;
    this.box(1.15, 1.65, 1.15, '#bdb5a0', { y: ridgeY + 0.55, z: tz });
    this.box(0.62, 0.9, 0.07, '#2f2a24', { y: ridgeY + 0.68, z: tz + 0.59 });
    this.ico(0.17, '#d7b25c', { y: ridgeY + 0.68, z: tz + 0.42 });
    this.cone(0.95, 1.25, 4, s.roof2, { y: ridgeY + 2.0, z: tz, ry: Math.PI / 4 });
    this.box(0.07, 0.62, 0.07, '#d7b25c', { y: ridgeY + 2.84, z: tz });
    this.box(0.3, 0.07, 0.07, '#d7b25c', { y: ridgeY + 2.96, z: tz });
  }

  cathedral(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    const h = o.h ?? 6.8;
    const roofH = o.roofH ?? 3.2;
    this.box(w + 0.4, 0.5, d + 0.4, s.stone, { y: 0.25 });
    this.box(w, h, d, '#c9c1ac', { y: 0.42 + h / 2 });
    for (const sx of [-1, 1]) {
      this.box(0.45, h * 0.94, 0.4, s.stone, { x: sx * (w / 2 - 0.1), z: d / 2 + 0.05, y: 0.42 + h * 0.47 });
    }
    this.box(w + 0.08, 0.25, d + 0.08, s.stone, { y: 0.42 + h - 0.12 });
    const zf = d / 2 + 0.05;
    this.box(2.4, 3.4, 0.14, s.stone, { y: 0.42 + 1.7, z: zf });
    this.box(1.85, 3.05, 0.16, s.door, { y: 0.42 + 1.52, z: zf + 0.05 });
    this.box(0.1, 3.05, 0.18, '#2d2218', { y: 0.42 + 1.52, z: zf + 0.07 });
    this.box(2.4, 0.16, 0.66, s.stone, { y: 0.25, z: d / 2 + 0.48 });
    this.box(3.2, 0.15, 0.62, s.stone, { y: 0.13, z: d / 2 + 0.9 });
    for (const wx of [-w * 0.34, w * 0.34]) {
      this.box(0.56, 2.45, 0.08, s.timber, { x: wx, y: 0.42 + 3.15, z: zf });
      this.box(0.4, 2.22, 0.1, s.window, { x: wx, y: 0.42 + 3.15, z: zf + 0.02 });
    }
    this.cyl(1.05, 1.05, 0.1, 12, s.timber, { y: 0.42 + h - 0.95, z: zf + 0.01, rx: Math.PI / 2 });
    this.cyl(0.86, 0.86, 0.12, 12, s.window, { y: 0.42 + h - 0.95, z: zf + 0.03, rx: Math.PI / 2 });
    this.box(1.7, 0.14, 0.2, s.timber, { y: 0.42 + h - 0.95, z: zf + 0.09 });
    this.box(0.14, 1.7, 0.2, s.timber, { y: 0.42 + h - 0.95, z: zf + 0.09 });
    this.gable(w + 0.65, d + 0.65, roofH, s.roof2, { y: 0.42 + h });
    this.box(w + 0.7, 0.12, 0.22, '#8d7a55', { y: 0.42 + h + roofH - 0.04 });

    for (const side of [-1, 1]) {
      const tx = side * (w / 2 - 1.2);
      const tz = d / 2 - 0.85;
      this.box(2.0, 0.45, 2.0, s.stone, { x: tx, y: 0.22, z: tz });
      this.box(1.8, 8.8, 1.8, '#c3bba6', { x: tx, y: 4.84, z: tz });
      this.box(1.95, 2.0, 1.95, '#c6bea9', { x: tx, y: 10.2, z: tz });
      this.box(0.72, 1.35, 0.08, '#2f2b26', { x: tx, y: 10.25, z: tz + 1.0 });
      this.box(0.08, 1.35, 0.72, '#2f2b26', { x: tx + side * 1.0, y: 10.25, z: tz });
      this.box(0.5, 2.1, 0.08, s.timber, { x: tx, y: 6.55, z: tz + 0.92 });
      this.box(0.34, 1.86, 0.1, s.window, { x: tx, y: 6.55, z: tz + 0.94 });
      this.box(2.15, 0.22, 2.15, s.stone, { x: tx, y: 11.3, z: tz });
      this.cone(1.5, 2.8, 4, s.roof2, { x: tx, y: 12.8, z: tz, ry: Math.PI / 4 });
      this.box(0.07, 0.85, 0.07, '#d7b25c', { x: tx, y: 14.45, z: tz });
      this.box(0.36, 0.07, 0.07, '#d7b25c', { x: tx, y: 14.6, z: tz });
      this.box(0.5, 1.5, 0.06, s.awning[0], { x: tx, y: 4.7, z: tz + 0.95 });
      this.box(0.62, 0.08, 0.1, s.awning[1], { x: tx, y: 5.46, z: tz + 0.95 });
    }
  }

  hall(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    const h = o.h ?? 5.0;
    const roofH = o.roofH ?? 2.5;
    this.box(w + 0.3, 0.36, d + 0.3, s.stone, { y: 0.18 });
    this.box(w, 2.6, d, s.wall, { y: 0.32 + 1.3 });
    this.box(w + 0.16, 2.25, d + 0.08, s.wall2, { y: 0.32 + 2.6 + 1.125 });
    this.box(w + 0.22, 0.16, d + 0.16, s.timber, { y: 0.32 + 2.6 });
    for (const sx of [-1, 1]) {
      this.box(0.14, 2.25, 0.09, s.timber, { x: sx * (w / 2 + 0.02), z: d / 2 + 0.04, y: 0.32 + 3.72 });
    }
    const zf = d / 2 + 0.035;
    this.frontDoor(zf, { w: 1.25, h: 1.75 });
    for (const wx of [-w * 0.34, w * 0.34]) this.window(wx, 0.32 + 1.55, zf, { shutter: s.awning[0] });
    for (const wx of [-w * 0.32, 0, w * 0.32]) this.window(wx, 0.32 + 3.62, zf + 0.04, { shutter: s.awning[0] });
    this.gable(w + 0.65, d + 0.65, roofH, s.roof, { y: 0.32 + h });
    const tz = -d * 0.05;
    const tTop = 0.32 + h + roofH + 0.9;
    this.box(1.85, tTop - 0.2, 1.85, s.stone, { y: 0.2 + (tTop - 0.2) / 2, z: tz });
    this.box(2.1, 0.25, 2.1, s.timber, { y: tTop, z: tz });
    this.box(0.55, 0.8, 0.1, s.window, { y: tTop - 1.0, z: tz + 0.94 });
    this.cone(1.65, 2.2, 4, s.roof2, { y: tTop + 1.25, z: tz, ry: Math.PI / 4 });
    this.box(0.07, 0.8, 0.07, s.awning[1], { y: tTop + 2.72, z: tz });
    this.box(0.5, 0.3, 0.08, s.awning[0], { x: 0.26, y: tTop + 2.75, z: tz });
    this.box(2.1, 0.17, 0.6, s.stone, { y: 0.16, z: d / 2 + 0.3 });
    for (const sx of [-1, 1]) {
      this.box(0.42, 1.9, 0.07, s.awning[0], { x: sx * w * 0.25, y: 1.95, z: d / 2 + 0.12 });
      this.box(0.52, 0.08, 0.1, s.awning[1], { x: sx * w * 0.25, y: 2.88, z: d / 2 + 0.12 });
    }
  }

  guildhall(o) {
    const s = this.s;
    this.house({ ...o, stories: 2, shutter: s.awning[0], wall: s.wall2 });
    const d = o.d;
    const zf = d / 2 + 0.05;
    this.box(2.0, 0.16, 0.58, s.stone, { y: 0.16, z: d / 2 + 0.3 });
    for (const sx of [-1, 1]) {
      this.box(0.42, 1.85, 0.07, s.awning[0], { x: sx * 1.5, y: 1.95, z: zf + 0.06 });
      this.box(0.54, 0.08, 0.1, s.awning[1], { x: sx * 1.5, y: 2.86, z: zf + 0.06 });
      this.box(0.3, 0.3, 0.1, s.awning[1], { x: sx * 1.5, y: 1.98, z: zf + 0.09 });
    }
    this.box(0.9, 0.66, 0.1, s.awning[1], { y: 0.32 + o.h - 0.72, z: d / 2 + 0.36 });
    this.box(0.62, 0.42, 0.12, s.awning[0], { y: 0.32 + o.h - 0.72, z: d / 2 + 0.4 });
  }

  keep(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    const bodyW = w - 2.0;
    const bodyD = d - 1.7;
    const bodyH = o.h ?? 7.4;
    const topY = 0.42 + bodyH;
    this.box(w + 0.25, 0.5, d + 0.25, s.stone, { y: 0.25 });
    this.box(bodyW, bodyH, bodyD, '#b6b0a0', { y: 0.42 + bodyH / 2 });
    this.box(bodyW + 0.16, 0.28, bodyD + 0.16, s.stone, { y: 1.4 });
    this.box(bodyW + 0.16, 0.28, bodyD + 0.16, s.stone, { y: bodyH - 1.2 });
    // Battlement merlons around the flat top.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = -bodyW / 2 + 0.45 + i * ((bodyW - 0.9) / 4);
        this.box(0.75, 0.72, 0.34, s.stone, { x, y: topY + 0.36, z: side * (bodyD / 2 - 0.15) });
      }
      for (let i = 0; i < 4; i++) {
        const z = -bodyD / 2 + 0.5 + i * ((bodyD - 1.0) / 3);
        this.box(0.34, 0.72, 0.8, s.stone, { x: side * (bodyW / 2 - 0.15), y: topY + 0.36, z });
      }
    }
    // Front gate, steps and slit windows.
    const zf = bodyD / 2 + 0.04;
    this.box(2.5, 3.3, 0.12, s.timber, { y: 0.42 + 1.65, z: zf });
    this.box(1.9, 3.0, 0.14, s.door, { y: 0.42 + 1.5, z: zf + 0.04 });
    this.box(0.12, 3.0, 0.16, '#2b2016', { y: 0.42 + 1.5, z: zf + 0.06 });
    this.box(0.45, 2.5, 0.16, s.awning[1], { x: -0.75, y: 0.42 + 1.5, z: zf + 0.08 });
    this.box(0.45, 2.5, 0.16, s.awning[1], { x: 0.75, y: 0.42 + 1.5, z: zf + 0.08 });
    this.box(3.1, 0.17, 0.68, s.stone, { y: 0.2, z: d / 2 + 0.35 });
    this.box(3.9, 0.15, 0.64, s.stone, { y: 0.11, z: d / 2 + 0.78 });
    for (const wx of [-bodyW * 0.32, bodyW * 0.32]) {
      for (const wy of [3.0, 5.6]) {
        this.box(0.42, 1.05, 0.12, s.timber, { x: wx, y: wy, z: zf });
        this.box(0.26, 0.88, 0.14, s.window, { x: wx, y: wy, z: zf + 0.02 });
      }
    }
    // Corner towers with slate cone roofs and long banners.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = sx * (w / 2 - 1.25);
        const tz = sz * (d / 2 - 1.25);
        this.cyl(1.32, 1.4, 0.5, 10, s.stone, { x: tx, y: 0.25, z: tz });
        this.cyl(1.16, 1.28, 9.0, 10, '#b3ad9d', { x: tx, y: 0.42 + 4.5, z: tz });
        this.cyl(1.46, 1.46, 0.45, 10, s.stone, { x: tx, y: 9.55, z: tz });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          this.box(0.42, 0.55, 0.42, s.stone, {
            x: tx + Math.cos(a) * 1.22,
            y: 10.05,
            z: tz + Math.sin(a) * 1.22,
            ry: -a,
          });
        }
        this.cone(1.42, 2.1, 8, s.roof2, { x: tx, y: 11.15, z: tz });
        this.ico(0.2, '#d1ad58', { x: tx, y: 12.28, z: tz });
        if (sz > 0) {
          this.box(0.58, 2.1, 0.08, s.awning[0], { x: tx, y: 7.9, z: tz + 1.2 });
          this.box(0.66, 0.09, 0.12, s.awning[1], { x: tx, y: 9.0, z: tz + 1.22 });
          this.box(0.34, 1.0, 0.09, s.window, { x: tx, y: 8.05, z: tz + 1.25 });
        }
      }
    }
    // Central banner above the gate.
    this.box(0.9, 1.8, 0.08, s.awning[0], { y: 5.5, z: zf + 0.14 });
    this.box(0.42, 0.42, 0.1, s.awning[1], { y: 5.65, z: zf + 0.18 });
    this.box(1.2, 0.09, 0.14, s.awning[1], { y: 6.44, z: zf + 0.15 });
  }

  barracks(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    this.box(w + 0.25, 0.32, d + 0.25, s.stone, { y: 0.16 });
    this.box(w, 1.25, d, s.stone, { y: 0.92 });
    this.box(w, 1.8, d + 0.04, s.wall2, { y: 2.45 });
    this.box(w + 0.1, 0.14, d + 0.1, s.timber, { y: 1.55 });
    const zf = d / 2 + 0.035;
    this.frontDoor(zf, { w: 1.05, h: 1.6 });
    for (const wx of [-w * 0.34, w * 0.34]) {
      this.window(wx, 2.35, zf, { w: 0.52, h: 0.62, shutter: s.awning[0] });
      this.box(0.36, 0.94, 0.08, s.timber, { x: wx - w * 0.27, y: 1.55, z: zf + 0.01 });
      this.box(0.24, 0.8, 0.1, s.window, { x: wx - w * 0.27, y: 1.55, z: zf + 0.025 });
    }
    this.gable(w + 0.6, d + 0.6, o.roofH ?? 1.8, s.roof2, { y: 3.35 });
    this.box(w + 0.65, 0.1, 0.18, s.timber, { y: 3.35 + (o.roofH ?? 1.8) - 0.03 });
    // Spear rack beside the door.
    for (const rx of [-0.3, 0, 0.3]) {
      this.box(0.05, 2.0, 0.05, '#6b4d2e', { x: w * 0.26 + rx, y: 1.15, z: d / 2 + 0.48, rz: rx * 0.12 });
      this.cone(0.07, 0.2, 4, '#a7adb0', { x: w * 0.26 + rx, y: 2.25, z: d / 2 + 0.48 });
    }
    this.box(1.0, 0.09, 0.09, s.timber, { x: w * 0.26, y: 1.1, z: d / 2 + 0.49 });
    for (const sx of [-1, 1]) {
      this.box(0.52, 1.35, 0.07, s.awning[0], { x: sx * w * 0.22, y: 2.65, z: zf + 0.1 });
      this.box(0.6, 0.08, 0.1, s.awning[1], { x: sx * w * 0.22, y: 3.36, z: zf + 0.1 });
    }
  }

  watchtower(o) {
    const s = this.s;
    const zf = o.d / 2 + 0.04;
    this.box(2.45, 0.42, 2.45, s.stone, { y: 0.21 });
    this.box(2.15, 2.45, 2.15, s.stone, { y: 0.4 + 1.225 });
    this.box(2.35, 1.55, 2.35, s.wall2, { y: 2.85 + 0.775 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box(0.14, 1.6, 0.14, s.timber, { x: sx * 1.05, y: 3.62, z: sz * 1.05 });
      }
    }
    this.box(3.0, 0.18, 3.0, s.timber, { y: 4.62 });
    for (const side of [-1, 1]) {
      this.box(3.0, 0.42, 0.1, s.timber, { y: 4.95, z: side * 1.45 });
      this.box(0.1, 0.42, 3.0, s.timber, { x: side * 1.45, y: 4.95 });
    }
    this.box(0.62, 1.5, 0.08, '#36281c', { y: 0.4 + 0.9, z: zf });
    this.box(0.3, 0.62, 0.09, s.window, { y: 3.6, z: 1.13 });
    this.box(0.3, 0.62, 0.09, s.window, { x: 1.13, y: 3.6 });
    this.cone(2.05, 1.5, 4, s.roof2, { y: 5.5, ry: Math.PI / 4 });
    this.box(0.07, 0.7, 0.07, s.awning[1], { y: 6.55 });
    this.box(0.44, 0.28, 0.08, s.awning[0], { x: 0.23, y: 6.56 });
    // Ladder on the front face.
    for (const lx of [-0.22, 0.22]) this.box(0.07, 2.4, 0.07, '#7b5b38', { x: lx, y: 1.55, z: o.d / 2 + 0.2, rx: -0.08 });
    for (let i = 0; i < 5; i++) this.box(0.48, 0.055, 0.06, '#7b5b38', { y: 0.6 + i * 0.45, z: o.d / 2 + 0.2 + i * 0.02 });
  }

  field(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    this.box(w, 0.1, d, s.field, { y: 0.08 });
    const rows = 3;
    const cols = 3;
    const cropColor = this.v.rng() > 0.5 ? s.crop : '#b5a650';
    for (let rz = 0; rz < rows; rz++) {
      for (let cx = 0; cx < cols; cx++) {
        const x = -w / 2 + 0.85 + cx * ((w - 1.7) / (cols - 1));
        const z = -d / 2 + 0.72 + rz * ((d - 1.5) / (rows - 1));
        this.box(0.9, 0.13, 0.42, '#6b573a', { x, y: 0.16, z });
        for (let k = -1; k <= 1; k++) {
          this.ico(0.17, cropColor, { x: x + k * 0.25, y: 0.34, z, sx: 0.95, sy: 1.2, sz: 0.95 });
        }
      }
    }
    // Low rail fence on three sides; the lane side stays open.
    const fz = d / 2 - 0.12;
    for (const sx of [-1, 1]) {
      this.box(0.13, 0.72, 0.13, s.timber, { x: sx * (w / 2 - 0.1), y: 0.4, z: -d / 2 + 0.1 });
      this.box(0.13, 0.72, 0.13, s.timber, { x: sx * (w / 2 - 0.1), y: 0.4, z: fz });
      this.box(0.1, 0.1, d - 0.2, s.timber, { x: sx * (w / 2 - 0.1), y: 0.45, z: 0 });
      this.box(0.09, 0.09, d - 0.2, s.timber, { x: sx * (w / 2 - 0.1), y: 0.22, z: 0 });
    }
    for (const px of [-w * 0.25, w * 0.25]) {
      this.box(0.13, 0.72, 0.13, s.timber, { x: px, y: 0.4, z: -d / 2 + 0.1 });
    }
    this.box(w - 0.2, 0.1, 0.1, s.timber, { y: 0.45, z: -d / 2 + 0.1 });
    this.box(w - 0.2, 0.09, 0.09, s.timber, { y: 0.22, z: -d / 2 + 0.1 });
    // A simple scarecrow in larger farming plots.
    if (this.v.size !== 'small') {
      const sz = -d / 2 + 0.6;
      this.box(0.1, 1.8, 0.1, s.timber, { x: w * 0.32, y: 0.95, z: sz });
      this.box(1.15, 0.09, 0.09, s.timber, { x: w * 0.32, y: 1.42, z: sz });
      this.box(0.5, 0.62, 0.12, s.awning[0], { x: w * 0.32, y: 1.3, z: sz + 0.04 });
      this.ico(0.16, '#cdb78b', { x: w * 0.32, y: 1.75, z: sz + 0.02 });
      this.cyl(0.26, 0.32, 0.05, 8, s.timber, { x: w * 0.32, y: 1.92, z: sz + 0.02 });
    }
  }

  stall(o) {
    const s = this.s;
    const w = o.w;
    const d = o.d;
    const accent = o.accent ?? s.awning[0];
    this.box(w, 0.16, d, s.timber, { y: 0.11 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box(0.1, 2.25, 0.1, s.timber, { x: sx * (w / 2 - 0.14), y: 1.25, z: sz * (d / 2 - 0.14) });
      }
    }
    this.box(w - 0.2, 0.72, 0.56, '#8d6a43', { y: 0.85, z: d * 0.12 });
    this.box(w - 0.1, 0.08, 0.62, s.timber, { y: 1.23, z: d * 0.12 });
    const goods = ['#b8503c', '#d1a24a', '#7f9b4d', '#c9b98d', '#8a5a78'];
    for (let i = 0; i < 3; i++) {
      const gx = -w / 2 + 0.55 + i * ((w - 1.1) / 2);
      this.ico(0.17, goods[Math.floor(this.rng() * goods.length)], {
        x: gx,
        y: 1.42,
        z: d * 0.12,
        sy: 0.85,
      });
    }
    const stripes = 3;
    const span = w + 0.35;
    const segW = span / stripes;
    for (let i = 0; i < stripes; i++) {
      this.box(segW + 0.02, 0.075, d + 0.45, i % 2 ? accent : s.awning[1], {
        x: -span / 2 + segW * (i + 0.5),
        y: 2.42,
        z: 0,
        rx: 0.12,
      });
    }
  }

  centerpiece(kind, r) {
    const s = this.s;
    if (kind === 'fountain') {
      this.cyl(r * 1.12, r * 1.2, 0.55, 14, s.stone, { y: 0.3 });
      this.cyl(r * 0.98, r * 0.98, 0.08, 14, s.water, { y: 0.6 });
      this.cyl(r * 0.42, r * 0.52, 1.45, 10, '#b8b2a3', { y: 1.2 });
      this.cyl(r * 0.62, r * 0.68, 0.22, 12, s.stone, { y: 1.95 });
      this.cyl(r * 0.5, r * 0.5, 0.06, 12, s.water, { y: 2.08 });
      this.cyl(0.32, 0.42, 1.55, 8, '#b8b2a3', { y: 2.78 });
      this.box(0.42, 1.85, 0.42, s.awning[1], { y: 4.35 });
      this.ico(0.3, '#d6b25c', { y: 5.45 });
      this.box(0.1, 0.9, 0.1, '#d6b25c', { y: 6.0 });
      this.box(0.52, 0.1, 0.1, '#d6b25c', { y: 6.18 });
      return;
    }
    this.cyl(r * 1.16, r * 1.24, 0.7, 12, s.stone, { y: 0.35 });
    this.cyl(r * 0.86, r * 0.86, 0.08, 12, s.water, { y: 0.68 });
    for (const sx of [-1, 1]) {
      this.box(0.16, 2.15, 0.16, s.timber, { x: sx * r * 0.95, y: 1.3, z: 0 });
    }
    this.box(r * 2.2, 0.14, 0.16, s.timber, { y: 2.36 });
    this.gable(r * 2.7, r * 2.2, 0.72, s.roof2, { y: 2.42 });
    this.box(0.55, 0.38, 0.55, '#8c6b45', { y: 1.8, z: 0.2 });
    this.box(0.06, 0.7, 0.06, s.timber, { y: 2.15, z: 0.2 });
  }

  wallPiece(length, height, thickness) {
    const s = this.s;
    this.box(length, height, thickness, '#9c9889', { y: height / 2 + 0.12 });
    this.box(length, 0.65, thickness + 0.3, '#89867b', { y: 0.35 });
    this.box(length + 0.05, 0.22, thickness + 0.26, '#8d8a7f', { y: height + 0.1 });
    const count = Math.max(2, Math.floor(length / 2.0));
    for (let i = 0; i < count; i += 2) {
      const x = -length / 2 + 0.55 + i * ((length - 1.1) / Math.max(1, count - 1));
      this.box(0.85, 0.62, thickness + 0.1, '#959184', { x, y: height + 0.52 });
    }
  }

  wallTower(radius, height, roofed) {
    const s = this.s;
    this.cyl(radius * 1.12, radius * 1.24, 0.8, 10, '#89867b', { y: 0.4 });
    this.cyl(radius, radius * 1.08, height, 10, '#a19d8f', { y: 0.4 + height / 2 });
    this.cyl(radius * 1.18, radius * 1.18, 0.38, 10, '#8d8a7f', { y: 0.4 + height + 0.05 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this.box(0.46, 0.56, 0.4, '#969284', {
        x: Math.cos(a) * radius * 0.98,
        y: 0.4 + height + 0.52,
        z: Math.sin(a) * radius * 0.98,
        ry: -a,
      });
    }
    this.box(0.26, 0.85, 0.1, '#35312b', { y: 0.4 + height * 0.68, z: radius + 0.02 });
    if (roofed) this.cone(radius * 1.15, radius * 1.75, 8, s.roof2, { y: 0.4 + height + 1.7 });
  }

  gateTower(width, height, accent, roofed) {
    const s = this.s;
    this.box(width + 0.24, 0.65, width + 0.24, '#89867b', { y: 0.32 });
    this.box(width, height, width, '#a19d8f', { y: 0.4 + height / 2 });
    this.box(width + 0.2, 0.28, width + 0.2, '#8d8a7f', { y: 0.4 + height + 0.04 });
    this.box(0.26, 0.95, 0.12, '#35312b', { y: 0.4 + height * 0.62, z: width / 2 + 0.01 });
    if (roofed) {
      this.cone(width * 0.82, width * 1.05, 4, s.roof2, { y: 0.4 + height + 0.8, ry: Math.PI / 4 });
    } else {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          this.box(width * 0.36, 0.62, width * 0.36, '#969284', {
            x: sx * width * 0.31,
            y: 0.4 + height + 0.44,
            z: sz * width * 0.31,
          });
        }
      }
    }
    this.box(0.48, 1.55, 0.07, accent, { y: 0.4 + height * 0.45, z: width / 2 + 0.1 });
    this.box(0.56, 0.08, 0.11, s.awning[1], { y: 0.4 + height * 0.45 + 0.8, z: width / 2 + 0.1 });
    this.box(0.25, 0.25, 0.09, s.awning[1], { y: 0.4 + height * 0.45 + 0.05, z: width / 2 + 0.13 });
  }
}

export class Village {
  constructor(def, world, parent) {
    this.data = def;
    this.world = world;
    this.terrain = world.terrain;
    this.collision = world.collision;
    this.key = def.key;
    this.name = def.name;
    this.size = def.size;
    this.population = def.population;
    this.spec = SIZE[def.size] ?? SIZE.medium;
    this.style = STYLES[def.size] ?? STYLES.medium;
    this.people = { ...(VILLAGE_PEOPLE[def.size] ?? VILLAGE_PEOPLE.medium) };
    this.x = def.x;
    this.z = def.z;
    this.baseY = this.terrain.heightAt(def.x, def.z);
    this.rng = makeRng(def.seed ?? 8000 + Math.abs(def.x * 7 + def.z * 13));
    this.b = new Builder(this);
    this.nav = { nodes: [] };
    this.layout = {
      homes: [],
      fields: [],
      farmerSpots: [],
      crafters: [],
      merchants: [],
      stalls: [],
      plaza: [],
      nobles: [],
      guardPairs: [],
      civic: [],
    };
    this.counts = {};
    this.walls = { radius: 0 };
    this.initGroup(parent);
    this.build();
  }

  /* ---- Navigation graph ------------------------------------------------- */

  node(x, z) {
    const id = this.nav.nodes.length;
    this.nav.nodes.push({ x, z, edges: [] });
    return id;
  }

  link(a, b) {
    if (a === b) return;
    const na = this.nav.nodes[a];
    const nb = this.nav.nodes[b];
    if (!na.edges.includes(b)) na.edges.push(b);
    if (!nb.edges.includes(a)) nb.edges.push(a);
  }

  spot(parent, x, z) {
    const id = this.node(x, z);
    this.link(parent, id);
    return id;
  }

  findPath(from, to) {
    const nodes = this.nav.nodes;
    if (from === to) return [to];
    const prev = new Int32Array(nodes.length).fill(-1);
    const queue = [from];
    prev[from] = from;
    for (let h = 0; h < queue.length; h++) {
      const cur = queue[h];
      if (cur === to) break;
      const edges = nodes[cur].edges;
      for (let i = 0; i < edges.length; i++) {
        const nb = edges[i];
        if (prev[nb] !== -1) continue;
        prev[nb] = cur;
        queue.push(nb);
      }
    }
    if (prev[to] === -1) return [];
    const path = [];
    let cur = to;
    while (cur !== from) {
      path.push(cur);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  worldPoint(lx, lz) {
    return { x: this.x + lx, z: this.z + lz };
  }

  /* ---- Build ------------------------------------------------------------ */

  build() {
    this.buildGround();
    this.hubNodes = this.buildPlaza();
    this.placeBuildings();
    this.finalizeLanes();
    if (this.spec.walled) this.buildWalls();
    this.decorate();
    const mesh = new THREE.Mesh(merge(this.b.parts), sceneryMaterial());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `village-${this.key}`;
    this.group.add(mesh);
    this.mesh = mesh;
    this.triangles = mesh.geometry.attributes.position.count / 3;
  }

  initGroup(parent) {
    this.group = new THREE.Group();
    this.group.name = `village-${this.key}`;
    this.group.position.set(this.x, this.baseY, this.z);
    parent.add(this.group);
  }

  buildGround() {
    const b = this.b;
    const s = this.style;
    const sp = this.spec;
    const core = this.data.core ?? 20;
    const plazaR = sp.plazaR;
    // Plaza apron border and main disc.
    b.cyl(plazaR + 0.26, plazaR + 0.32, 0.06, 20, s.stone, { y: 0.02 });
    b.cyl(plazaR, plazaR, 0.09, 20, s.plaza, { y: 0.03 });
    b.cyl(plazaR * 0.5, plazaR * 0.5, 0.035, 16, s.stone, { y: 0.085 });
    // Radial lanes from the plaza to the lane ends.
    const laneEnd = sp.walled ? core - 1.5 + 2.8 : core - 1.7;
    this.laneEnd = laneEnd;
    for (let i = 0; i < sp.spokes; i++) {
      const a = sp.rot + (i / sp.spokes) * TAU;
      const mid = (plazaR - 0.4 + laneEnd) / 2;
      const len = laneEnd - (plazaR - 0.4);
      b.box(len, 0.075, sp.roadHalf * 2, s.lane, {
        x: Math.cos(a) * mid,
        z: Math.sin(a) * mid,
        y: 0.025,
        ry: -a,
      });
      // Pale curb stones along each lane edge.
      const curbLen = laneEnd - plazaR - 1.2;
      const curbMid = (plazaR + 0.9 + laneEnd - 0.4) / 2;
      for (const side of [-1, 1]) {
        b.box(curbLen, 0.05, 0.22, s.stone, {
          x: Math.cos(a) * curbMid - Math.sin(a) * side * (sp.roadHalf + 0.08),
          z: Math.sin(a) * curbMid + Math.cos(a) * side * (sp.roadHalf + 0.08),
          y: 0.05,
          ry: -a,
        });
      }
    }
  }

  buildPlaza() {
    const b = this.b;
    const s = this.style;
    const sp = this.spec;
    const plazaR = sp.plazaR;
    const hubR = Math.max(1.85, plazaR * 0.35);
    const hubCount = sp.spokes * 2;
    const hubs = [];
    for (let i = 0; i < hubCount; i++) {
      const a = sp.rot + (i / hubCount) * TAU;
      hubs.push(this.node(Math.cos(a) * hubR, Math.sin(a) * hubR));
    }
    for (let i = 0; i < hubCount; i++) this.link(hubs[i], hubs[(i + 1) % hubCount]);

    // A second ring of standing spots so an evening crowd does not stack.
    for (let i = 0; i < hubCount; i++) {
      const a = sp.rot + ((i + 0.35) / hubCount) * TAU;
      const r = hubR + Math.min(1.25, plazaR * 0.12);
      const sid = this.spot(hubs[i], Math.cos(a) * r, Math.sin(a) * r);
      this.layout.plaza.push(sid);
    }
    for (const h of hubs) this.layout.plaza.push(h);

    const isFountain = this.size === 'gigantic';
    const centerR = isFountain ? 2.15 : this.size === 'large' ? 1.12 : this.size === 'medium' ? 1.0 : 0.88;
    b.buildAt(0, 0, 0, () => b.centerpiece(isFountain ? 'fountain' : 'well', centerR));
    this.collision.addCircle(this.x, this.z, centerR * 1.04, `village-${this.key}`);

    // Market stalls sit between lane mouths on the ring of the plaza.
    const stallR = plazaR * 0.68;
    const stallCount = sp.stalls;
    for (let i = 0; i < stallCount; i++) {
      const a = sp.rot + ((i + 0.5) / sp.spokes) * TAU;
      const sx = Math.cos(a) * stallR;
      const sz = Math.sin(a) * stallR;
      const ry = Math.PI / 2 - a;
      const accent = i % 2 ? s.awning[0] : (i % 3 === 0 ? this.data.accent ?? s.awning[0] : s.awning[0]);
      b.buildAt(sx, sz, ry, () => b.stall({ w: 2.35, d: 1.65, accent }));
      const wp = this.worldPoint(sx, sz);
      this.collision.addObb(wp.x, wp.z, 1.25, 0.92, ry, `village-${this.key}`);
      const mx = Math.cos(a) * (stallR - 1.2);
      const mz = Math.sin(a) * (stallR - 1.2);
      const oddHub = hubs[((i * 2 + 1) % hubCount + hubCount) % hubCount];
      const mNode = this.spot(oddHub, mx, mz);
      this.layout.stalls.push(mNode);
      this.layout.merchants.push(mNode);
    }
    return hubs;
  }

  nextDoorFor(kind) {
    return HOME_KINDS.has(kind);
  }

  placeBuildings() {
    const b = this.b;
    const sp = this.spec;
    const core = this.data.core ?? 20;
    const walled = sp.walled;
    const laneEnd = this.laneEnd;
    const maxDist = walled ? core - 1.5 - 4.8 : core - sp.endPad;
    const sinSector = Math.sin(Math.PI / sp.spokes);
    const items = PLANS[this.size] ?? PLANS.medium;
    const cursors = Array.from({ length: sp.spokes }, () => [sp.plazaR + 2.0, sp.plazaR + 2.0]);
    const laneNodes = Array.from({ length: sp.spokes }, () => []);
    const spokeAngles = Array.from({ length: sp.spokes }, (_, i) => sp.rot + (i / sp.spokes) * TAU);

    for (const item of items) {
      const spec = specFor(item, this.size);
      const w = spec.w;
      const d = spec.d;
      // Two buildings facing each other across a sector need room at the back.
      const minCenter = (sp.roadHalf + d + 1.05) / sinSector;
      let best = null;
      for (let sIdx = 0; sIdx < sp.spokes; sIdx++) {
        for (let sd = 0; sd < 2; sd++) {
          const side = sd === 0 ? 1 : -1;
          const cursor = cursors[sIdx][sd];
          const start = Math.max(cursor, minCenter - w / 2);
          if (start + w > maxDist) continue;
          if (!best || start < best.start) best = { sIdx, sd, side, start };
        }
      }
      if (!best) {
        if (item.kind === 'field') continue;
        // A major building that still cannot fit: try again with a tighter margin.
        for (let sIdx = 0; sIdx < sp.spokes && !best; sIdx++) {
          for (let sd = 0; sd < 2 && !best; sd++) {
            const side = sd === 0 ? 1 : -1;
            const cursor = cursors[sIdx][sd];
            if (cursor + w <= maxDist) best = { sIdx, sd, side, start: cursor };
          }
        }
        if (!best) continue;
      }
      const centralDist = best.start + w / 2;
      cursors[best.sIdx][best.sd] = best.start + w + sp.gap;
      const a = spokeAngles[best.sIdx];
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const px = -uz;
      const pz = ux;
      const off = sp.roadHalf + d / 2 + 0.55;
      const lx = ux * centralDist + px * best.side * off;
      const lz = uz * centralDist + pz * best.side * off;
      const ry = best.side > 0 ? Math.PI - a : -a;

      this.placeOne(item, spec, lx, lz, ry);

      const laneNode = this.node(ux * centralDist, uz * centralDist);
      laneNodes[best.sIdx].push({ dist: centralDist, node: laneNode });
      const doorX = ux * centralDist + px * best.side * (sp.roadHalf + 0.14);
      const doorZ = uz * centralDist + pz * best.side * (sp.roadHalf + 0.14);
      const doorNode = this.node(doorX, doorZ);
      this.link(laneNode, doorNode);

      if (item.kind === 'field') {
        const fieldSpots = [];
        for (const along of [-1.25, 0, 1.25]) {
          const fNode = this.spot(
            laneNode,
            ux * (centralDist + along) + px * best.side * (sp.roadHalf + d / 2 + 0.25),
            uz * (centralDist + along) + pz * best.side * (sp.roadHalf + d / 2 + 0.25)
          );
          fieldSpots.push(fNode);
        }
        this.layout.farmerSpots.push(...fieldSpots);
        this.layout.fields.push(fieldSpots[1]);
        continue;
      }
      if (this.nextDoorFor(item.kind)) this.layout.homes.push(doorNode);
      if (item.kind === 'keep' || item.kind === 'hall' || item.kind === 'guildhall' || item.kind === 'chapel' || item.kind === 'cathedral') {
        this.layout.nobles.push(doorNode);
        this.layout.civic.push(doorNode);
      }
      const craftCount = CRAFT_SPOTS[item.kind] ?? 0;
      if (craftCount) {
        for (let k = 0; k < craftCount; k++) {
          const along = (k - (craftCount - 1) / 2) * 0.95;
          const cx = ux * (centralDist + along) + px * best.side * (sp.roadHalf - 0.22);
          const cz = uz * (centralDist + along) + pz * best.side * (sp.roadHalf - 0.22);
          const cNode = this.spot(laneNode, cx, cz);
          this.layout.crafters.push(cNode);
        }
      }
    }
    this.spokeAngles = spokeAngles;
    this.laneNodes = laneNodes;
  }

  placeOne(item, spec, lx, lz, ry) {
    const b = this.b;
    const s = this.style;
    const size = this.size;
    const w = spec.w;
    const d = spec.d;
    let collider = { hx: w / 2 + 0.16, hz: d / 2 + 0.2 };

    b.buildAt(lx, lz, ry, () => {
      switch (item.kind) {
        case 'house':
          b.house({
            ...spec,
            roofColor: this.rng() > 0.5 ? s.roof : s.roof2,
            shutter: this.rng() > 0.45 ? s.awning[0] : s.timber,
          });
          break;
        case 'townhouse':
          b.house({ ...spec, stories: 2, roofColor: s.roof2, shutter: s.awning[0] });
          break;
        case 'tenement':
          b.house({ ...spec, stories: 3, roofColor: s.roof, shutter: s.awning[0] });
          break;
        case 'barn':
          b.barn(spec);
          break;
        case 'smithy':
          b.forge({ ...spec, trade: 'smithy' });
          collider.hz = d / 2 + 0.55;
          break;
        case 'bakery':
          b.forge({ ...spec, trade: 'baker' });
          collider.hz = d / 2 + 0.35;
          break;
        case 'workshop':
          b.forge({ ...spec, trade: item.trade ?? 'carpenter' });
          collider.hz = d / 2 + 0.3;
          break;
        case 'inn':
          b.inn({ ...spec, roofColor: s.roof2 });
          break;
        case 'chapel':
          b.chapel(spec);
          break;
        case 'cathedral':
          b.cathedral(spec);
          break;
        case 'hall':
          b.hall(spec);
          break;
        case 'guildhall':
          b.guildhall({ ...spec, roofColor: s.roof });
          break;
        case 'keep':
          b.keep(spec);
          collider.hx = w / 2 + 0.2;
          collider.hz = d / 2 + 0.2;
          break;
        case 'barracks':
          b.barracks(spec);
          break;
        case 'watchtower':
          b.watchtower(spec);
          collider = { hx: 1.4, hz: 1.4 };
          break;
        case 'field':
          b.field(spec);
          collider = null;
          break;
        default:
          b.house(spec);
      }
    });

    this.counts[item.kind] = (this.counts[item.kind] ?? 0) + 1;
    if (collider) {
      const wp = this.worldPoint(lx, lz);
      this.collision.addObb(wp.x, wp.z, collider.hx, collider.hz, ry, `village-${this.key}`);
    }
  }

  finalizeLanes() {
    const sp = this.spec;
    const laneNodes = this.laneNodes;
    const walled = sp.walled;
    const gateR = walled ? (this.data.core ?? 20) - 1.5 - 2.8 : this.laneEnd - 0.5;
    for (let i = 0; i < sp.spokes; i++) {
      const a = this.spokeAngles[i];
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const gateNode = this.node(ux * gateR, uz * gateR);
      laneNodes[i].push({ dist: gateR, node: gateNode });
      laneNodes[i].sort((p, q) => p.dist - q.dist);
      for (let k = 0; k < laneNodes[i].length - 1; k++) {
        this.link(laneNodes[i][k].node, laneNodes[i][k + 1].node);
      }
      const evenHub = this.hubNodes[i * 2];
      this.link(evenHub, laneNodes[i][0].node);
      this.layout.guardPairs.push({ post: gateNode, plaza: evenHub });
    }
    this.gateR = gateR;
  }

  buildWalls() {
    const b = this.b;
    const sp = this.spec;
    const core = this.data.core ?? 20;
    const wallR = core - 1.5;
    this.walls.radius = wallR;
    const H = sp.wallH;
    const T = sp.wallT;
    const gateHalf = (sp.roadHalf + 1.35) / wallR;
    const roofed = this.size !== 'gigantic';
    const towerR = this.size === 'gigantic' ? 1.7 : 1.35;
    const gateTowerW = this.size === 'gigantic' ? 2.4 : 1.95;
    const gateTowerH = H + (this.size === 'gigantic' ? 3.2 : 2.2);

    for (let i = 0; i < sp.spokes; i++) {
      const a = this.spokeAngles[i];
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const px = -uz;
      const pz = ux;
      // Two gate towers flank the lane opening.
      for (const side of [-1, 1]) {
        const off = sp.roadHalf + 0.72 + gateTowerW / 2;
        const tx = ux * wallR + px * side * off;
        const tz = uz * wallR + pz * side * off;
        b.buildAt(tx, tz, -a, () => b.gateTower(gateTowerW, gateTowerH, this.data.accent ?? this.style.awning[0], roofed));
        const wp = this.worldPoint(tx, tz);
        this.collision.addObb(wp.x, wp.z, gateTowerW / 2 + 0.18, gateTowerW / 2 + 0.18, -a, `village-${this.key}`);
      }
      // The gateway stays open overhead so the camera never clips a lintel.
    }

    for (let i = 0; i < sp.spokes; i++) {
      const a0 = this.spokeAngles[i] + gateHalf;
      const a1 = this.spokeAngles[i] + (TAU / sp.spokes) - gateHalf;
      const delta = a1 - a0;
      const mid = (a0 + a1) / 2;
      const len = 2 * wallR * Math.sin(delta / 2);
      const wx = Math.cos(mid) * wallR;
      const wz = Math.sin(mid) * wallR;
      const ry = -(mid + Math.PI / 2);
      b.buildAt(wx, wz, ry, () => b.wallPiece(len, H, T));
      const wp = this.worldPoint(wx, wz);
      this.collision.addObb(wp.x, wp.z, len / 2 + 0.2, T / 2 + 0.2, ry, `village-${this.key}`);

      // A mid-wall tower breaks up each curtain and gives the wall a silhouette.
      const tx = Math.cos(mid) * wallR;
      const tz = Math.sin(mid) * wallR;
      b.buildAt(tx, tz, 0, () => b.wallTower(towerR, H + 2.0, roofed));
      const twp = this.worldPoint(tx, tz);
      this.collision.addCircle(twp.x, twp.z, towerR + 0.15, `village-${this.key}`);
    }
  }

  decorate() {
    const b = this.b;
    const s = this.style;
    const sp = this.spec;
    const plazaR = sp.plazaR;
    // Lamp posts at the mouth of each lane.
    for (let i = 0; i < sp.spokes; i++) {
      const a = sp.rot + (i / sp.spokes) * TAU;
      for (const side of [-1, 1]) {
        const r = plazaR + 0.55;
        const lx = Math.cos(a) * r - Math.sin(a) * side * (sp.roadHalf + 0.32);
        const lz = Math.sin(a) * r + Math.cos(a) * side * (sp.roadHalf + 0.32);
        b.box(0.14, 2.1, 0.14, s.timber, { x: lx, y: 1.07, z: lz });
        b.box(0.32, 0.07, 0.32, '#4e4336', { x: lx, y: 2.14, z: lz });
        b.box(0.22, 0.3, 0.22, s.window, { x: lx, y: 2.34, z: lz });
        b.cone(0.2, 0.2, 4, '#4e4336', { x: lx, y: 2.62, z: lz, ry: Math.PI / 4 });
      }
    }
    // Low benches around the plaza edge between the lane mouths.
    const benchCount = sp.spokes;
    for (let i = 0; i < benchCount; i++) {
      const a = sp.rot + ((i + 0.24) / sp.spokes) * TAU;
      const r = plazaR * 0.84;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      b.box(1.4, 0.12, 0.42, '#7b5b3b', { x: bx, y: 0.52, z: bz, ry: -a + Math.PI / 2 });
      b.box(0.14, 0.42, 0.36, s.timber, { x: bx - Math.cos(a + Math.PI / 2) * 0.5, y: 0.26, z: bz - Math.sin(a + Math.PI / 2) * 0.5 });
      b.box(0.14, 0.42, 0.36, s.timber, { x: bx + Math.cos(a + Math.PI / 2) * 0.5, y: 0.26, z: bz + Math.sin(a + Math.PI / 2) * 0.5 });
    }
    // A few flower planters near the well in the two smaller villages.
    if (this.size === 'small' || this.size === 'medium') {
      for (let i = 0; i < b.rng() * 2 + 2; i++) {
        const a = sp.rot + i * 1.9 + 0.7;
        const r = plazaR * 0.82;
        const fx = Math.cos(a) * r;
        const fz = Math.sin(a) * r;
        b.box(0.62, 0.34, 0.62, s.stone, { x: fx, y: 0.22, z: fz });
        const petal = ['#d6a54d', '#c9705a', '#e2d6b5'][i % 3];
        b.ico(0.16, petal, { x: fx - 0.14, y: 0.48, z: fz + 0.05 });
        b.ico(0.14, '#7d9850', { x: fx + 0.13, y: 0.44, z: fz - 0.06 });
        b.ico(0.13, petal, { x: fx + 0.02, y: 0.48, z: fz + 0.1 });
      }
    }
  }

  /* ---- Read-only status ------------------------------------------------- */

  status() {
    return {
      key: this.key,
      name: this.name,
      size: this.size,
      population: this.population,
      x: this.x,
      z: this.z,
      core: this.data.core,
      clear: this.data.clear,
      buildings: this.counts,
      nodes: this.nav.nodes.length,
      homes: this.layout.homes.length,
      fields: this.layout.fields.length,
      stalls: this.layout.stalls.length,
      craftSpots: this.layout.crafters.length,
      triangles: Math.round(this.triangles ?? 0),
      wallRadius: this.walls.radius || null,
    };
  }
}

