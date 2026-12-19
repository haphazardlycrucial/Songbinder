/**
 * ResourceSite — a small working site that turns daylight into one resource.
 *
 * Four kinds share one pattern: level yard (Terrain), baked low-poly buildings
 * and props, collision, one worker on the 6 AM–6 PM shift, and a timed cycle
 * that deposits into the shared ResourceLedger. The fish house also builds a
 * dock over its lake and takes one fish per cycle from that lake's stock.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { makeRng, rngRange, TAU } from '../core/MathUtils.js';
import { boulderGeometry, flatten, merge, paint, place } from '../render/GeoUtils.js';
import { createWorkerModel } from '../entities/WorkerModel.js';

const STATIC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

class SiteWorker {
  constructor(site, spot, variant, female) {
    this.site = site;
    this.spot = spot;
    this.model = createWorkerModel(variant, { female });
    const localX = spot.x;
    const localZ = spot.z;
    const worldX = site.data.x + localX;
    const worldZ = site.data.z + localZ;
    const localY = spot.y != null ? spot.y : site.world.heightAt(worldX, worldZ) - site.baseY;
    this.model.group.position.set(localX, localY, localZ);
    this.model.group.rotation.y = spot.ry ?? 0;
    site.group.add(this.model.group);
    this.phase = 0;
    this.visible = true;
    this.model.group.visible = false;
  }

  update(dt, onShift, working) {
    this.model.group.visible = onShift;
    if (!onShift) return;
    this.phase += dt;
    let chop = null;
    if (working) {
      chop =
        this.site.kind === 'mine'
          ? (this.phase * 0.85) % 1
          : 0.45 + 0.22 * Math.sin(this.phase * 2.1);
    }
    this.model.setAnim(dt, { speedRatio: 0, chop });
  }
}

export class ResourceSite {
  constructor(data, world, parent, resources = null, lakes = null) {
    this.data = data;
    this.world = world;
    this.resources = resources;
    this.lakes = lakes;
    this.kind = data.kind;
    this.cfg = CONFIG.resourceSite.kinds[data.kind];
    this.clear = data.clear ?? this.cfg?.clear ?? 16;
    this.rng = makeRng(data.seed ?? 7000);
    this.baseY = world.heightAt(data.x, data.z);
    this.lake = data.lake ? lakes?.byId.get(data.lake) ?? null : null;

    this.group = new THREE.Group();
    this.group.name = `resourceSite:${data.id}`;
    this.group.position.set(data.x, this.baseY, data.z);
    parent.add(this.group);

    this.parts = [];
    this.smoke = [];
    this.smokeTime = 0;
    this.progress = 0;
    this.produced = 0;
    this.cycles = 0;
    this.onShift = false;
    this.working = false;
    // Temporary work-speed multipliers from world events, keyed by source id.
    this.speedMods = new Map();
    this.lastProduceAt = null;
    this.dock = null;

    if (this.kind === 'mine') this.buildMine();
    else if (this.kind === 'trapper') this.buildTrapper();
    else if (this.kind === 'smokehouse') this.buildSmokehouse();
    else if (this.kind === 'fishhouse') this.buildFishhouse();

    const baked = merge(this.parts);
    if (baked) {
      const mesh = new THREE.Mesh(baked, STATIC_MAT);
      mesh.name = `resourceSite-still:${data.id}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.parts = [];

    if (this.workerSpot) {
      this.worker = new SiteWorker(this, this.workerSpot, this.cfg.variant, this.cfg.female);
    }
  }

  /* ---- Part helpers ----------------------------------------------------- */
  add(geo, color, t = {}, jitter = 0.08) {
    const g = paint(flatten(geo), color, this.rng, jitter);
    place(g, t);
    this.parts.push(g);
    return g;
  }

  box(w, h, d, color, t = {}, jitter = 0.08) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, t, jitter);
  }

  cyl(rt, rb, h, seg, color, t = {}, jitter = 0.07) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, t, jitter);
  }

  cone(r, h, seg, color, t = {}, jitter = 0.07) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, t, jitter);
  }

  ico(r, color, t = {}, detail = 0, jitter = 0.06) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, t, jitter);
  }

  rock(r, color, t = {}, wobble = 0.35) {
    return this.add(boulderGeometry(r, 0, this.rng, wobble), color, t, 0.11);
  }

  collideCircle(lx, lz, r) {
    this.world.collision.addCircle(this.data.x + lx, this.data.z + lz, r, this.kind);
  }

  collideBox(lx, lz, hx, hz) {
    this.world.collision.addBox(this.data.x + lx, this.data.z + lz, hx, hz, this.kind);
  }

  /** Small pitched roof from two slabs. Ridge runs along local X. */
  pitchedRoof(cx, cz, width, depth, y, pitch, color) {
    const half = depth / 2;
    this.box(width, 0.14, half + 0.35, color, { x: cx, y, z: cz + depth * 0.25, rx: pitch });
    this.box(width, 0.14, half + 0.35, color, { x: cx, y, z: cz - depth * 0.25, rx: -pitch });
  }

  /* ---- Mine ------------------------------------------------------------- */
  buildMine() {
    const rng = this.rng;
    const ROCK = '#757369';
    const ROCK_D = '#5a5952';
    const ROCK_L = '#8b887c';
    const ORE = '#8f7658';
    const ORE_B = '#bc884d';
    const TIMBER = '#6b4e31';
    const TIMBER_D = '#493621';
    const BLACK = '#111313';
    const RAIL = '#757877';
    const SLEEPER = '#53402c';
    const CANVAS = '#9b8560';
    const STEEL = '#a1a6a4';

    // Rock wall and entrance arch at the back of the yard.
    const rocks = [
      [-9.2, -4.6, 3.2], [-5.8, -7.0, 3.5], [-1.8, -8.5, 3.9], [2.8, -8.2, 3.6],
      [6.6, -6.5, 3.3], [9.4, -3.5, 2.7], [-11.2, -1.5, 2.1], [10.8, -1.0, 1.8],
      [-8.2, -7.2, 2.2], [-3.8, -9.8, 2.6], [4.8, -9.7, 2.4], [8.6, -8.0, 1.9],
    ];
    rocks.forEach(([x, z, r], i) => {
      this.rock(r, i % 3 === 0 ? ROCK_L : i % 3 === 1 ? ROCK : ROCK_D, {
        x, y: r * 0.5, z, ry: rng() * TAU, sy: 0.86,
      });
      if (r > 2) this.collideCircle(x, z, r * 0.78);
    });
    // Upper boulders crowding the entrance.
    for (const [x, y, z, r] of [[-6.2, 3.4, -6.0, 1.8], [-0.2, 4.3, -7.4, 1.9], [5.6, 3.5, -6.2, 1.8]]) {
      this.rock(r, ROCK_D, { x, y, z, ry: rng() * TAU, sy: 0.8 });
    }
    // Glinting ore chunks embedded in the rock face.
    for (let i = 0; i < 16; i++) {
      this.ico(rngRange(rng, 0.22, 0.5), rng() < 0.45 ? ORE_B : ORE, {
        x: rngRange(rng, -7.4, 7.4),
        y: rngRange(rng, 0.7, 3.2),
        z: rngRange(rng, -5.4, -4.3),
        ry: rng() * TAU,
        sy: rngRange(rng, 0.7, 1.1),
      });
    }

    // Dark doorway and timber frame.
    this.box(2.9, 3.25, 0.3, BLACK, { x: 0, y: 1.62, z: -5.55 });
    this.box(0.34, 3.6, 0.4, TIMBER, { x: -1.8, y: 1.8, z: -5.2 });
    this.box(0.34, 3.6, 0.4, TIMBER, { x: 1.8, y: 1.8, z: -5.2 });
    this.box(4.5, 0.4, 0.5, TIMBER, { x: 0, y: 3.7, z: -5.2 });
    this.box(0.22, 1.5, 0.28, TIMBER_D, { x: -1.25, y: 3.3, z: -5.1, rz: -0.72 });
    this.box(0.22, 1.5, 0.28, TIMBER_D, { x: 1.25, y: 3.3, z: -5.1, rz: 0.72 });

    // Rails and sleepers running out from the adit.
    for (let i = 0; i < 14; i++) {
      this.box(1.95, 0.12, 0.34, SLEEPER, { x: 0, y: 0.07, z: -5.1 + i * 1.0 }, 0.13);
    }
    this.box(0.13, 0.15, 13.6, RAIL, { x: -0.56, y: 0.2, z: 1.3 }, 0.05);
    this.box(0.13, 0.15, 13.6, RAIL, { x: 0.56, y: 0.2, z: 1.3 }, 0.05);

    // Mine cart half loaded with ore.
    this.box(1.55, 0.68, 1.1, '#5c4631', { x: 0.05, y: 0.95, z: 2.5 });
    this.box(1.28, 0.12, 0.86, '#241d16', { x: 0.05, y: 1.3, z: 2.5 });
    for (const [wx, wz] of [[-0.82, 2.05], [0.9, 2.05], [-0.82, 2.95], [0.9, 2.95]]) {
      this.cyl(0.26, 0.26, 0.15, 8, '#2e2f2e', { x: wx, y: 0.48, z: wz, rz: Math.PI / 2 });
    }
    for (let i = 0; i < 5; i++) {
      this.ico(rngRange(rng, 0.2, 0.32), i % 2 ? ORE : ORE_B, {
        x: 0.05 + rngRange(rng, -0.45, 0.45),
        y: 1.42 + rng() * 0.12,
        z: 2.5 + rngRange(rng, -0.3, 0.3),
        ry: rng() * TAU,
      });
    }
    this.collideBox(0.05, 2.5, 0.95, 0.72);

    // Ore heap waiting beside the track.
    for (let i = 0; i < 8; i++) {
      const a = rng() * TAU;
      const rr = rngRange(rng, 0, 0.9);
      this.ico(rngRange(rng, 0.24, 0.48), i % 3 === 0 ? ORE_B : ORE, {
        x: 3.4 + Math.cos(a) * rr,
        y: rngRange(rng, 0.25, 0.7),
        z: 1.5 + Math.sin(a) * rr * 0.8,
        ry: rng() * TAU,
        sy: rngRange(rng, 0.75, 1.1),
      });
    }
    this.collideCircle(3.4, 1.5, 1.05);

    // Tool rack: picks and shovels leaning by the entrance.
    this.box(0.16, 2.1, 0.16, TIMBER_D, { x: -4.3, y: 1.05, z: -2.4 });
    this.box(0.16, 2.1, 0.16, TIMBER_D, { x: -2.7, y: 1.05, z: -2.4 });
    this.box(1.9, 0.15, 0.14, TIMBER, { x: -3.5, y: 1.85, z: -2.4 });
    for (const [px, ang] of [[-4.05, 0.18], [-3.45, -0.12], [-2.85, 0.2]]) {
      this.box(0.09, 1.55, 0.09, '#8a6a41', { x: px, y: 0.95, z: -2.2, rz: ang });
      this.box(0.62, 0.13, 0.13, STEEL, { x: px + Math.sin(ang) * 0.75, y: 1.7, z: -2.2, rz: ang + Math.PI / 2 });
    }
    this.collideCircle(-4.3, -2.4, 0.22);
    this.collideCircle(-2.7, -2.4, 0.22);

    // Miner's lean-to on the west side.
    for (const [px, pz] of [[-7.6, 0.4], [-5.2, 0.4], [-7.6, 2.9], [-5.2, 2.9]]) {
      this.cyl(0.1, 0.12, 2.25, 5, TIMBER_D, { x: px, y: 1.12, z: pz });
      this.collideCircle(px, pz, 0.16);
    }
    this.box(3.2, 0.12, 3.1, CANVAS, { x: -6.4, y: 2.45, z: 1.65, rx: 0.16 }, 0.12);
    this.box(0.14, 0.14, 3.0, TIMBER, { x: -6.4, y: 2.38, z: 1.65, rx: 0.16 });
    this.box(1.7, 0.16, 0.75, '#8d7a58', { x: -6.4, y: 0.28, z: 1.5 }); // bedroll on planks
    this.box(1.9, 0.2, 0.5, '#604a33', { x: -6.4, y: 0.1, z: 1.5 });

    // Lantern post near the adit.
    this.cyl(0.09, 0.12, 2.3, 5, TIMBER_D, { x: 3.0, y: 1.15, z: -4.3 });
    this.box(0.55, 0.09, 0.09, TIMBER_D, { x: 2.8, y: 2.25, z: -4.3 });
    this.box(0.26, 0.34, 0.26, '#e2ae58', { x: 2.58, y: 2.02, z: -4.3 });
    this.box(0.3, 0.07, 0.3, '#3a2e22', { x: 2.58, y: 2.22, z: -4.3 });

    this.workerSpot = { x: 4.5, z: 2.6, ry: -2.35 };
  }

  /* ---- Trapping camp ---------------------------------------------------- */
  buildTrapper() {
    const rng = this.rng;
    const WALL = '#6d4f34';
    const LOG = '#7c5c3b';
    const LOG_D = '#5a4028';
    const ROOF = '#4a3a2c';
    const DARK = '#1c1813';
    const PELT_A = '#9a5b36';
    const PELT_CREAM = '#d2b68a';
    const PELT_GREY = '#7c7061';
    const PELT_DARK = '#5b4030';
    const pelts = [PELT_A, PELT_CREAM, PELT_GREY, PELT_DARK];

    // Log cabin, front facing +Z.
    this.box(5.2, 2.3, 4.0, WALL, { x: 0, y: 1.15, z: -2.5 });
    for (let i = 0; i < 6; i++) {
      const y = 0.28 + i * 0.36;
      this.cyl(0.14, 0.14, 5.35, 6, i % 2 ? LOG : LOG_D, { x: 0, y, z: -0.46, rz: Math.PI / 2 });
    }
    for (const [px, pz] of [[-2.66, -0.45], [2.66, -0.45], [-2.66, -4.55], [2.66, -4.55]]) {
      this.cyl(0.17, 0.19, 2.55, 6, LOG_D, { x: px, y: 1.27, z: pz });
    }
    this.box(0.95, 1.78, 0.14, DARK, { x: 0.35, y: 0.98, z: -0.42 });
    this.box(0.75, 0.62, 0.1, '#2a231a', { x: -1.55, y: 1.5, z: -0.4 });
    this.box(0.9, 0.1, 0.16, LOG, { x: -1.55, y: 1.15, z: -0.37 });
    this.pitchedRoof(0, -2.5, 5.9, 3.9, 2.98, 0.56, ROOF);
    this.cyl(0.13, 0.13, 6.0, 6, LOG_D, { x: 0, y: 3.62, z: -2.5, rz: Math.PI / 2 });
    this.collideBox(0, -2.5, 2.8, 2.2);

    // Pelt drying racks: two posts, a crossbar and stretched hides.
    const rack = (cx, cz, colors) => {
      this.cyl(0.09, 0.11, 2.4, 5, LOG_D, { x: cx - 1.55, y: 1.2, z: cz });
      this.cyl(0.09, 0.11, 2.4, 5, LOG_D, { x: cx + 1.55, y: 1.2, z: cz });
      this.box(3.5, 0.13, 0.13, LOG, { x: cx, y: 2.22, z: cz });
      colors.forEach((color, i) => {
        const px = cx - 1.0 + i * 1.0;
        this.box(0.05, 0.28, 0.05, '#3b2c1e', { x: px, y: 2.05, z: cz });
        this.ico(0.56, color, { x: px, y: 1.38, z: cz, sx: 0.82, sy: 1.12, sz: 0.1, ry: rngRange(rng, -0.2, 0.2) }, 0, 0.1);
        this.cone(0.16, 0.36, 4, color, { x: px - 0.34, y: 1.92, z: cz, rz: 0.55 });
        this.cone(0.16, 0.36, 4, color, { x: px + 0.34, y: 1.92, z: cz, rz: -0.55 });
        this.cone(0.1, 0.48, 4, color, { x: px + 0.1, y: 0.7, z: cz, rz: 0.2 });
      });
      this.collideCircle(cx - 1.55, cz, 0.2);
      this.collideCircle(cx + 1.55, cz, 0.2);
    };
    rack(-4.9, 1.9, [PELT_A, PELT_CREAM, PELT_GREY]);
    rack(4.6, 2.7, [PELT_DARK, PELT_A, PELT_CREAM]);

    // Low hide stretcher lying near the cabin door.
    this.box(1.8, 0.09, 0.09, LOG_D, { x: 0.2, y: 0.42, z: 3.0 });
    this.box(1.8, 0.09, 0.09, LOG_D, { x: 0.2, y: 0.42, z: 4.0 });
    this.box(0.09, 0.09, 1.1, LOG_D, { x: -0.7, y: 0.42, z: 3.5 });
    this.box(0.09, 0.09, 1.1, LOG_D, { x: 1.1, y: 0.42, z: 3.5 });
    this.ico(0.62, PELT_CREAM, { x: 0.2, y: 0.45, z: 3.5, sx: 1.25, sy: 0.08, sz: 0.78 }, 0, 0.1);
    this.ico(0.34, PELT_GREY, { x: 0.2, y: 0.47, z: 3.5, sx: 1.25, sy: 0.08, sz: 0.78 }, 0, 0.1);

    // Box traps set out to dry: a wooden box with a dark mouth and trip bar.
    const trap = (tx, tz, ry) => {
      this.box(1.1, 0.46, 0.72, WALL, { x: tx, y: 0.23, z: tz, ry });
      this.box(0.5, 0.3, 0.06, DARK, { x: tx + Math.sin(ry) * 0.37, y: 0.23, z: tz + Math.cos(ry) * 0.37, ry });
      this.box(1.16, 0.08, 0.08, LOG_D, { x: tx, y: 0.48, z: tz + 0.15, ry, rx: -0.5 });
      this.collideCircle(tx, tz, 0.62);
    };
    trap(-3.1, -1.2, 0.4);
    trap(5.0, -0.6, -0.5);
    trap(2.6, 3.4, 0.15);

    // Rolled pelts stacked on a low table by the cabin.
    this.box(1.7, 0.12, 0.9, LOG_D, { x: 3.1, y: 0.62, z: 0.2 });
    this.box(0.12, 0.62, 0.12, LOG_D, { x: 2.4, y: 0.31, z: -0.1 });
    this.box(0.12, 0.62, 0.12, LOG_D, { x: 3.8, y: 0.31, z: -0.1 });
    this.box(0.12, 0.62, 0.12, LOG_D, { x: 2.4, y: 0.31, z: 0.5 });
    this.box(0.12, 0.62, 0.12, LOG_D, { x: 3.8, y: 0.31, z: 0.5 });
    const rolls = [
      [PELT_GREY, 2.65, 0.84, 0.18], [PELT_A, 3.25, 0.84, 0.15], [PELT_CREAM, 3.8, 0.84, 0.1],
      [PELT_DARK, 2.95, 1.12, 0.12], [PELT_A, 3.5, 1.12, 0.15],
    ];
    for (const [color, x, y, z] of rolls) {
      this.cyl(0.2, 0.2, 0.95, 6, color, { x, y, z, rz: Math.PI / 2 });
    }
    this.collideBox(3.1, 0.2, 0.9, 0.58);

    // Small campfire between the racks.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      this.ico(0.19, i % 2 ? '#6f6a5f' : '#5d5b55', { x: -0.6 + Math.cos(a) * 0.55, y: 0.14, z: 3.9 + Math.sin(a) * 0.55 });
    }
    this.ico(0.25, '#c9773d', { x: -0.6, y: 0.16, z: 3.9, sy: 0.6 });
    this.box(0.14, 0.14, 0.95, '#4d3826', { x: -0.6, y: 0.18, z: 3.9, ry: 0.5 });
    this.box(0.14, 0.14, 0.95, '#5a402a', { x: -0.6, y: 0.24, z: 3.9, ry: -0.7 });
    this.collideCircle(-0.6, 3.9, 0.72);

    // Firewood stack beside the cabin.
    for (let i = 0; i < 4; i++) this.cyl(0.17, 0.17, 2.2, 6, i % 2 ? LOG : LOG_D, { x: -3.6 + i * 0.36, y: 0.2, z: 3.2, rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) this.cyl(0.17, 0.17, 2.2, 6, i % 2 ? LOG_D : LOG, { x: -3.42 + i * 0.36, y: 0.52, z: 3.2, rx: Math.PI / 2 });
    this.collideBox(-3.05, 3.2, 0.8, 1.25);

    this.workerSpot = { x: -4.9, z: 2.95, ry: Math.PI };
  }

  /* ---- Smokehouse ------------------------------------------------------- */
  buildSmokehouse() {
    const rng = this.rng;
    const STONE = '#78756c';
    const STONE_D = '#5f5d56';
    const WALL = '#5b4430';
    const WALL_D = '#483524';
    const ROOF = '#3b3027';
    const DOOR = '#1b1612';
    const TIMBER = '#5f452c';
    const MEAT = '#9a3c31';
    const MEAT_D = '#742b26';
    const FAT = '#d5b28a';

    // Stone-footed timber smokehouse.
    this.box(5.2, 0.55, 4.2, STONE, { x: 0, y: 0.27, z: -2.6 }, 0.12);
    this.box(4.8, 2.45, 3.8, WALL, { x: 0, y: 1.76, z: -2.6 }, 0.1);
    for (const [bx, bz] of [[-2.42, -4.52], [2.42, -4.52], [-2.42, -0.68], [2.42, -0.68]]) {
      this.box(0.24, 2.7, 0.24, WALL_D, { x: bx, y: 1.85, z: bz });
    }
    this.pitchedRoof(0, -2.6, 5.7, 4.1, 3.76, 0.72, ROOF);
    this.box(0.98, 1.3, 0.98, WALL_D, { x: 0, y: 4.42, z: -2.6 });
    this.box(1.22, 0.16, 1.22, ROOF, { x: 0, y: 5.12, z: -2.6 });
    this.box(0.52, 0.52, 0.08, DOOR, { x: 0, y: 4.52, z: -2.08 });
    this.box(1.0, 1.9, 0.14, DOOR, { x: 0, y: 1.5, z: -0.66 });
    this.box(1.32, 0.2, 0.7, STONE_D, { x: 0, y: 0.1, z: -0.28 });
    // Smoke vents high on the side walls.
    for (const sx of [-1, 1]) {
      this.box(0.08, 0.42, 0.7, DOOR, { x: sx * 2.43, y: 2.65, z: -2.6 });
      this.box(0.12, 0.1, 0.85, WALL_D, { x: sx * 2.44, y: 2.4, z: -2.6 });
    }
    this.collideBox(0, -2.6, 2.72, 2.18);

    // Hanging meat rack east of the door.
    const rack = (cx, cz, count) => {
      this.cyl(0.09, 0.11, 2.5, 5, TIMBER, { x: cx - 1.5, y: 1.25, z: cz });
      this.cyl(0.09, 0.11, 2.5, 5, TIMBER, { x: cx + 1.5, y: 1.25, z: cz });
      this.box(3.35, 0.13, 0.13, TIMBER, { x: cx, y: 2.3, z: cz });
      for (let i = 0; i < count; i++) {
        const px = cx - 1.1 + i * (2.2 / Math.max(1, count - 1));
        const tall = rngRange(rng, 0.75, 1.05);
        this.box(0.045, 0.3, 0.045, '#b8aa8e', { x: px, y: 2.1, z: cz });
        this.box(0.34, tall, 0.2, i % 2 ? MEAT : MEAT_D, { x: px, y: 1.78 - tall * 0.25, z: cz, ry: rngRange(rng, -0.3, 0.3) });
        this.box(0.35, 0.1, 0.21, FAT, { x: px, y: 1.78 - tall * 0.45, z: cz, ry: rngRange(rng, -0.3, 0.3) });
        this.box(0.06, 0.36, 0.07, '#d8cdb5', { x: px + 0.02, y: 1.78 + tall * 0.22, z: cz });
      }
      this.collideCircle(cx - 1.5, cz, 0.2);
      this.collideCircle(cx + 1.5, cz, 0.2);
    };
    rack(4.4, 1.9, 5);
    rack(-4.5, 1.2, 3);

    // Stone fire pit with embers and crossed logs in the yard.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.2;
      this.rock(rngRange(rng, 0.22, 0.32), i % 2 ? STONE : STONE_D, {
        x: -0.2 + Math.cos(a) * 0.92, y: 0.18, z: 3.55 + Math.sin(a) * 0.92, ry: rng() * TAU, sy: 0.8,
      });
    }
    this.ico(0.34, '#c8683a', { x: -0.2, y: 0.18, z: 3.55, sy: 0.55 });
    this.ico(0.24, '#e09a4e', { x: 0.08, y: 0.25, z: 3.45, sy: 0.6 });
    this.cyl(0.13, 0.15, 1.35, 5, TIMBER, { x: -0.2, y: 0.28, z: 3.55, rz: Math.PI / 2 - 0.35, ry: 0.5 });
    this.cyl(0.13, 0.15, 1.35, 5, '#4d3826', { x: -0.2, y: 0.32, z: 3.55, rz: Math.PI / 2 - 0.35, ry: -0.7 });
    this.collideCircle(-0.2, 3.55, 1.15);

    // Split firewood stacked west of the yard.
    for (let i = 0; i < 4; i++) this.cyl(0.18, 0.18, 2.4, 6, i % 2 ? TIMBER : '#4f3a26', { x: -5.25 + i * 0.38, y: 0.22, z: 3.4, rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) this.cyl(0.18, 0.18, 2.4, 6, i % 2 ? '#4f3a26' : TIMBER, { x: -5.06 + i * 0.38, y: 0.58, z: 3.4, rx: Math.PI / 2 });
    for (let i = 0; i < 2; i++) this.cyl(0.18, 0.18, 2.4, 6, TIMBER, { x: -4.87 + i * 0.38, y: 0.94, z: 3.4, rx: Math.PI / 2 });
    this.collideBox(-4.7, 3.4, 0.95, 1.35);

    this.workerSpot = { x: 4.4, z: 3.0, ry: Math.PI };

    // Drifting smoke puffs above the roof vent.
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.MeshLambertMaterial({
        color: '#c5c0b5',
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), mat);
      mesh.position.set(0, 5.2, -2.6);
      mesh.renderOrder = 4;
      mesh.visible = false;
      this.group.add(mesh);
      this.smoke.push({ mesh, mat, phase: i / 9, drift: (i % 2 ? 1 : -1) * 0.12 });
    }
  }

  /* ---- Fish house ------------------------------------------------------- */
  buildFishhouse() {
    const rng = this.rng;
    const TIMBER = '#6b5138';
    const TIMBER_D = '#4c3b2a';
    const ROOF = '#4d4133';
    const DARK = '#1a1814';
    const NET = '#b3ab90';
    const FISH = '#9fc0c4';
    const FISH_B = '#5d8189';
    const ROPE = '#8d8168';
    const BOAT = '#6a5039';
    const BOAT_D = '#4b3928';
    const BARREL = '#5e4630';

    const lake = this.lake;
    const waterRel = lake ? lake.waterY - this.baseY : 0;
    const deckAbs = lake ? lake.waterY + 0.35 : this.baseY + 0.35;
    const deckY = deckAbs - this.baseY;

    // Shore shack, front facing +Z.
    this.box(4.6, 2.15, 3.6, TIMBER, { x: 0, y: 1.08, z: -3.0 }, 0.1);
    for (const [bx, bz] of [[-2.32, -4.82], [2.32, -4.82], [-2.32, -1.18], [2.32, -1.18]]) {
      this.box(0.22, 2.38, 0.22, TIMBER_D, { x: bx, y: 1.18, z: bz });
    }
    this.pitchedRoof(0, -3.0, 5.15, 3.75, 2.58, 0.5, ROOF);
    this.box(0.95, 1.8, 0.12, DARK, { x: -0.9, y: 0.96, z: -1.17 });
    this.box(0.95, 0.66, 0.1, '#2b3a3c', { x: 1.05, y: 1.42, z: -1.15 });
    this.box(1.1, 0.1, 0.14, TIMBER_D, { x: 1.05, y: 1.06, z: -1.14 });
    this.box(1.7, 0.2, 0.75, TIMBER_D, { x: 0, y: 0.1, z: -0.8 });
    this.collideBox(0, -3.0, 2.48, 2.02);

    // Dock from the yard out over Heron Lake.
    const dockStart = 15.5;
    const dockEnd = 30.5;
    const plankCount = 26;
    for (let i = 0; i < plankCount; i++) {
      const z = dockStart + 0.3 + (i / (plankCount - 1)) * (dockEnd - dockStart - 0.6);
      this.box(2.12, 0.09, 0.45, i % 3 === 0 ? TIMBER_D : TIMBER, { x: 0, y: deckY, z, ry: rngRange(rng, -0.025, 0.025) }, 0.12);
    }
    for (const sx of [-0.82, 0.82]) {
      this.box(0.15, 0.18, dockEnd - dockStart, TIMBER_D, { x: sx, y: deckY - 0.13, z: (dockStart + dockEnd) / 2 });
    }
    for (const pz of [17.5, 21, 24.5, 28, 30.1]) {
      for (const sx of [-0.98, 0.98]) {
        const postH = 1.9;
        this.cyl(0.11, 0.14, postH, 6, TIMBER_D, { x: sx, y: deckY - 0.95 + postH * 0.5, z: pz });
        if (pz > 20) {
          this.cyl(0.055, 0.07, 0.75, 5, TIMBER_D, { x: sx, y: deckY + 0.35, z: pz });
        }
      }
    }
    for (const sx of [-0.98, 0.98]) {
      this.box(0.045, 0.045, 10.4, ROPE, { x: sx, y: deckY + 0.66, z: 25 });
    }
    // Dock crates, basket and a barrel.
    this.box(0.62, 0.55, 0.62, TIMBER, { x: -0.55, y: deckY + 0.32, z: 17.6 });
    this.box(0.65, 0.07, 0.65, TIMBER_D, { x: -0.55, y: deckY + 0.62, z: 17.6 });
    this.cyl(0.33, 0.36, 0.82, 8, BARREL, { x: 0.58, y: deckY + 0.46, z: 18.8 });
    this.box(0.1, 0.1, 0.1, '#2f2820', { x: 0.58, y: deckY + 0.88, z: 18.8 });
    this.cyl(0.36, 0.3, 0.34, 8, '#8a7049', { x: -0.5, y: deckY + 0.22, z: 29.4 });
    for (let i = 0; i < 4; i++) {
      this.ico(0.16, i % 2 ? FISH : FISH_B, { x: -0.56 + rngRange(rng, -0.12, 0.12), y: deckY + 0.47, z: 29.4 + rngRange(rng, -0.14, 0.14), sx: 0.7, sy: 0.7, sz: 1.7, ry: rng() * TAU });
    }
    this.collideCircle(-0.55, 17.6, 0.36);
    this.collideCircle(0.58, 18.8, 0.34);

    if (lake) {
      this.dock = {
        x0: this.data.x - 1.02,
        x1: this.data.x + 1.02,
        z0: this.data.z + dockStart,
        z1: this.data.z + dockEnd,
        y: deckAbs,
      };
      this.world.dockOverrides ??= [];
      this.world.dockOverrides.push(this.dock);
    }

    // Moored rowboat beside the dock.
    const boatZ = 22.2;
    const boatY = waterRel + 0.18;
    this.box(1.15, 0.34, 3.0, BOAT, { x: 2.35, y: boatY, z: boatZ });
    this.box(0.82, 0.1, 2.55, '#2d2a24', { x: 2.35, y: boatY + 0.16, z: boatZ });
    this.cone(0.5, 1.0, 4, BOAT, { x: 2.35, y: boatY, z: boatZ + 1.95, rx: Math.PI / 2, sy: 0.8, sz: 0.7 });
    this.cone(0.5, 1.0, 4, BOAT_D, { x: 2.35, y: boatY, z: boatZ - 1.95, rx: -Math.PI / 2, sy: 0.8, sz: 0.7 });
    this.box(1.0, 0.09, 0.34, TIMBER_D, { x: 2.35, y: boatY + 0.12, z: boatZ + 0.55 });
    this.box(1.0, 0.09, 0.34, TIMBER_D, { x: 2.35, y: boatY + 0.12, z: boatZ - 0.55 });
    this.box(0.08, 0.06, 1.9, '#8a6c44', { x: 1.48, y: boatY + 0.18, z: boatZ + 0.2, ry: 0.12 });
    this.collideCircle(2.35, boatZ, 1.4);

    // Drying rack with split fish west of the shack.
    this.cyl(0.09, 0.11, 2.4, 5, TIMBER_D, { x: -5.7, y: 1.2, z: 0.6 });
    this.cyl(0.09, 0.11, 2.4, 5, TIMBER_D, { x: -2.8, y: 1.2, z: 0.6 });
    this.box(3.2, 0.12, 0.12, TIMBER, { x: -4.25, y: 2.2, z: 0.6 });
    for (let i = 0; i < 5; i++) {
      const px = -5.45 + i * 0.6;
      this.box(0.04, 0.28, 0.04, ROPE, { x: px, y: 2.02, z: 0.6 });
      this.ico(0.18, i % 2 ? FISH : FISH_B, { x: px, y: 1.6, z: 0.6, sx: 0.62, sy: 1.9, sz: 0.6 }, 0, 0.08);
      this.cone(0.13, 0.3, 4, i % 2 ? FISH_B : FISH, { x: px, y: 1.24, z: 0.6, rx: Math.PI });
    }
    this.collideCircle(-5.7, 0.6, 0.2);
    this.collideCircle(-2.8, 0.6, 0.2);

    // Net drying frame east of the shack.
    const nx = 4.5;
    const nz = 0.2;
    this.cyl(0.08, 0.1, 2.5, 5, TIMBER_D, { x: nx - 1.25, y: 1.25, z: nz });
    this.cyl(0.08, 0.1, 2.5, 5, TIMBER_D, { x: nx + 1.25, y: 1.25, z: nz });
    this.box(2.7, 0.1, 0.1, TIMBER_D, { x: nx, y: 2.42, z: nz });
    for (let i = 0; i <= 5; i++) {
      this.box(0.035, 1.55, 0.035, NET, { x: nx - 1.05 + i * 0.42, y: 1.55, z: nz, rz: rngRange(rng, -0.05, 0.05) });
    }
    for (let i = 0; i < 4; i++) {
      this.box(2.2, 0.035, 0.035, NET, { x: nx, y: 0.95 + i * 0.4, z: nz });
    }
    this.collideCircle(nx - 1.25, nz, 0.18);
    this.collideCircle(nx + 1.25, nz, 0.18);

    // Barrels and a crate by the shack wall.
    this.cyl(0.37, 0.4, 0.88, 8, BARREL, { x: 3.35, y: 0.44, z: -1.7 });
    this.cyl(0.35, 0.38, 0.8, 8, '#54402c', { x: 4.05, y: 0.4, z: -2.2 });
    this.box(0.75, 0.62, 0.75, TIMBER, { x: 3.7, y: 0.31, z: -0.9, ry: 0.25 });
    this.collideCircle(3.6, -1.6, 0.95);

    // A warm lantern by the door.
    this.cyl(0.07, 0.09, 2.0, 5, TIMBER_D, { x: -2.0, y: 1.0, z: -0.9 });
    this.box(0.24, 0.3, 0.24, '#e2ae58', { x: -2.0, y: 2.08, z: -0.9 });
    this.box(0.28, 0.06, 0.28, '#3a2e22', { x: -2.0, y: 2.26, z: -0.9 });

    this.workerSpot = { x: -0.35, z: 28.8, ry: 0.25, y: deckY };
  }

  /* ---- Runtime ---------------------------------------------------------- */

  /** Change this work's speed (1 = normal). Pass null or 1 to remove the rule. */
  setSpeedModifier(sourceId, mult) {
    const id = String(sourceId);
    const value = Number(mult);
    if (mult == null || !Number.isFinite(value) || value === 1) this.speedMods.delete(id);
    else this.speedMods.set(id, Math.max(0, value));
  }

  get speedMult() {
    let mult = 1;
    for (const value of this.speedMods.values()) mult *= value;
    return mult;
  }

  update(dt, playerPos, hours, night) {
    const shift = CONFIG.resourceSite.shift;
    const onShift = hours != null && hours >= shift.start && hours < shift.end && !this.world.insideCave(this.data.x, this.data.z);
    this.onShift = onShift;

    let working = onShift;
    if (onShift && this.cfg.resource === 'fish') {
      working = !!this.lake && this.lake.fish >= 1;
    }
    this.working = working;

    const speedMult = this.speedMult;
    if (working && speedMult > 0) {
      this.progress += dt * speedMult;
      while (this.progress >= this.cfg.cycle) {
        this.progress -= this.cfg.cycle;
        let ok = true;
        if (this.cfg.resource === 'fish') {
          ok = this.lake ? this.lakes.takeFish(this.lake.id, 1) : false;
        }
        if (ok) {
          this.produced += this.cfg.yield;
          this.cycles += 1;
          this.lastProduceAt = +performance.now().toFixed(0);
          this.resources?.add(this.cfg.resource, this.cfg.yield, this.data.id);
        }
      }
    }

    this.worker?.update(dt, onShift, working);

    if (this.smoke.length) {
      this.smokeTime += dt;
      const show = onShift && working && speedMult > 0;
      for (const puff of this.smoke) {
        puff.mesh.visible = show;
        if (!show) continue;
        const p = (this.smokeTime * 0.1 + puff.phase) % 1;
        puff.mesh.position.set(
          0.15 + p * 1.5 + Math.sin(p * 5 + puff.phase * 8) * 0.35,
          5.25 + p * 4.6,
          -2.6 + Math.cos(p * 4 + puff.phase * 5) * 0.35 + puff.drift
        );
        const scale = 0.45 + p * 2.3;
        puff.mesh.scale.setScalar(scale);
        puff.mat.opacity = 0.32 * (1 - p) * Math.min(1, p / 0.1);
      }
    }
  }

  /** Clock time until the next deposit, or null when the site is idle. */
  secondsToNext() {
    const speedMult = this.speedMult;
    if (!this.working || speedMult <= 0) return null;
    return Math.max(0, this.cfg.cycle - this.progress) / speedMult;
  }

  get label() {
    return this.data.name ?? this.cfg?.label ?? 'Resource site';
  }

  status() {
    const lake = this.lake
      ? {
          id: this.lake.id,
          name: this.lake.name,
          fish: Math.floor(this.lake.fish),
          fishMax: this.lake.fishMax,
        }
      : null;
    const shift = CONFIG.resourceSite.shift;
    return {
      id: this.data.id,
      kind: this.kind,
      name: this.label,
      camp: this.data.camp ?? null,
      x: this.data.x,
      z: this.data.z,
      resource: this.cfg.resource,
      onShift: this.onShift,
      working: this.working,
      speedMult: +this.speedMult.toFixed(2),
      produced: this.produced,
      cycles: this.cycles,
      progress: +this.progress.toFixed(2),
      cycle: this.cfg.cycle,
      nextIn: this.secondsToNext() == null ? null : +this.secondsToNext().toFixed(2),
      shift: { start: shift.start, end: shift.end },
      worker: {
        name: this.data.workerName ?? this.cfg.worker,
        visible: !!this.worker?.model?.group.visible,
        x: this.workerSpot ? +(this.data.x + this.workerSpot.x).toFixed(2) : null,
        z: this.workerSpot ? +(this.data.z + this.workerSpot.z).toFixed(2) : null,
      },
      lake,
      dock: this.dock ? { ...this.dock } : null,
      lastProduceAt: this.lastProduceAt,
    };
  }
}
