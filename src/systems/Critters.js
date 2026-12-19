/**
 * Critters — the woodland wildlife: squirrels, rabbits, foxes, deer, wolves
 * and brown bears.
 *
 * One population knob lives in CONFIG.critters: `density` scales the full
 * count, and the six shares split it. Homes scale with the population: three
 * squirrels to a hollow tree, three rabbits to a den, two foxes to a hole, and
 * wider-ranging den pairs for wolves and bears; deer roam in small family
 * groups. All six types are ambient and flee from people.
 *
 * Six instanced meshes draw the whole population, one per type. Only the
 * animals within viewDistance of the bard think or move; the rest sleep at
 * their last spot, so a full forest costs almost nothing.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { WORLD_DATA } from '../world/WorldData.js';
import { makeRng, rngRange, TAU, angleDamp, clamp } from '../core/MathUtils.js';
import { boulderGeometry, flatten, merge, paint, place } from '../render/GeoUtils.js';
import { critterGeometries, critterMaterial } from '../entities/CritterModels.js';
import { critterActivityFor } from './SeasonData.js';

const TYPES = {
  squirrel: { speed: 2.1, flee: 1.7, wander: 5, hop: 0.045, pitch: 0, den: 'tree' },
  rabbit: { speed: 3.0, flee: 2.0, wander: 4, hop: 0.11, pitch: 0.55, den: 'burrow' },
  fox: { speed: 3.4, flee: 1.8, wander: 13, hop: 0.018, pitch: 0, den: 'hole' },
  deer: { speed: 4.0, flee: 1.9, wander: 12, hop: 0.055, pitch: 0, den: null },
  wolf: { speed: 3.7, flee: 1.65, wander: 15, hop: 0.022, pitch: 0, den: 'den' },
  bear: { speed: 2.5, flee: 1.4, wander: 11, hop: 0.014, pitch: 0, den: 'den' },
};

const TYPE_ORDER = ['squirrel', 'rabbit', 'fox', 'deer', 'wolf', 'bear'];
const SHARE_KEYS = {
  squirrel: 'squirrels',
  rabbit: 'rabbits',
  fox: 'foxes',
  deer: 'deer',
  wolf: 'wolves',
  bear: 'bears',
};
const BODY_SIZE = {
  squirrel: { height: 0.55, radius: 0.32 },
  rabbit: { height: 0.5, radius: 0.32 },
  fox: { height: 0.65, radius: 0.45 },
  deer: { height: 2.05, radius: 0.7 },
  wolf: { height: 1.08, radius: 0.55 },
  bear: { height: 1.6, radius: 0.82 },
};
const MOVE_RATE = { squirrel: 9, rabbit: 11, fox: 9, deer: 7.2, wolf: 8.5, bear: 5.4 };

// The target window reads the same fields an enemy does. A critter has no
// wound to show, so its bar stays hidden.
const LABELS = {
  squirrel: {
    name: 'Red Squirrel',
    con: '#c9a06a',
    rank: 'wild',
    tags: [{ text: 'wild', tone: 'calm' }],
    hideVitality: true,
  },
  rabbit: {
    name: 'Vale Rabbit',
    con: '#c9bda2',
    rank: 'wild',
    tags: [{ text: 'wild', tone: 'calm' }],
    hideVitality: true,
  },
  fox: {
    name: 'Red Fox',
    con: '#d08a4a',
    rank: 'wild',
    tags: [{ text: 'wild', tone: 'calm' }],
    hideVitality: true,
  },
  deer: {
    name: 'Red Deer',
    con: '#b98a5a',
    rank: 'wild',
    tags: [{ text: 'wild', tone: 'calm' }],
    hideVitality: true,
  },
  wolf: {
    name: 'Grey Wolf',
    con: '#8c9494',
    rank: 'wild',
    tags: [{ text: 'wild', tone: 'calm' }],
    hideVitality: true,
  },
  bear: {
    name: 'Brown Bear',
    con: '#8a6548',
    rank: 'wild',
    tags: [{ text: 'wild', tone: 'calm' }],
    hideVitality: true,
  },
};

const RING_SCALE = { squirrel: 0.85, rabbit: 0.95, fox: 1.35, deer: 1.9, wolf: 1.55, bear: 2.4 };

function critterLabel() {
  return LABELS[this.type];
}

const GRASS = new THREE.Color('#5c7540');
const DIRT = new THREE.Color('#6d5a42');
const EARTH = new THREE.Color('#55452f');
const BLACK = new THREE.Color('#1c1410');
const BONE = new THREE.Color('#ddd2b6');

export class Critters {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.list = [];
    this.meshes = {};
    this.homes = { squirrel: [], rabbit: [], fox: [], deer: [], wolf: [], bear: [] };
    this._dummy = new THREE.Object3D();
    this._p = { x: 0, z: 0 };
    // Seasonal activity per type (1 = normal, 0 = hidden). Each animal has a
    // fixed presence threshold, so lowering activity sends some to shelter
    // and raising it brings the rest back out.
    this.activity = { squirrel: 1, rabbit: 1, fox: 1, deer: 1, wolf: 1, bear: 1 };

    const C = CONFIG.critters;
    const total = Math.max(0, Math.round(C.fullCount * clamp(C.density, 0, 1)));
    const shares = TYPE_ORDER.map((type) => Math.max(0, C[SHARE_KEYS[type]] ?? 0));
    const sum = Math.max(0.0001, shares.reduce((a, b) => a + b, 0));
    const counts = {};
    let remaining = total;
    TYPE_ORDER.forEach((type, i) => {
      if (i === TYPE_ORDER.length - 1) {
        counts[type] = Math.max(0, remaining);
        return;
      }
      const n = Math.min(remaining, Math.round((total * shares[i]) / sum));
      counts[type] = n;
      remaining -= n;
    });
    this.counts = counts;

    this._planHomes(counts, makeRng(WORLD_DATA.seed + 7331));
    this._buildDens(makeRng(WORLD_DATA.seed + 7332));
    this._spawn(counts, makeRng(WORLD_DATA.seed + 7333));

    this._selected = null;
    this._hovered = null;
    this._buildRings();
  }

  /* ---- Homes ---------------------------------------------------------- */

  /** Pick hollow trees and den sites, all clear of camps and the trail. */
  _planHomes(counts, rng) {
    // Squirrels get the hollow trees the prop builder marked.
    const spots = this.world.treeSpots ?? [];
    const wantTrees = Math.ceil(counts.squirrel / 3);
    if (spots.length && wantTrees > 0) {
      const step = Math.max(1, Math.floor(spots.length / wantTrees));
      for (let i = 0; i < wantTrees; i++) {
        const s = spots[(i * step + Math.floor(rng() * step)) % spots.length];
        this.homes.squirrel.push({
          x: s.x,
          z: s.z,
          y: s.y ?? this.world.heightAt(s.x, s.z),
          yaw: rng() * TAU,
        });
      }
    }
    // No hollow trees (a stripped-down build): squirrels still need a home.
    if (!this.homes.squirrel.length && counts.squirrel > 0) {
      this.homes.squirrel = this._sampleDens(Math.ceil(counts.squirrel / 3), rng, 11);
    }

    this.homes.rabbit = this._sampleDens(Math.ceil(counts.rabbit / 3), rng, 13);
    this.homes.fox = this._sampleDens(Math.ceil(counts.fox / 2), rng, 18);
    this.homes.deer = this._sampleDens(Math.ceil(counts.deer / 3), rng, 15);
    this.homes.wolf = this._sampleDens(Math.ceil(counts.wolf / 2), rng, 24);
    this.homes.bear = this._sampleDens(Math.ceil(counts.bear / 2), rng, 30);
  }

  _sampleDens(count, rng, spacing) {
    const list = [];
    if (count <= 0) return list;
    let guard = 0;
    while (list.length < count && guard < count * 80) {
      guard++;
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * (this.world.data.radius - 45);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!this._validHome(x, z)) continue;
      let tooClose = false;
      for (const homes of Object.values(this.homes)) {
        if (homes === list) continue;
        if (this._nearHome(homes, x, z, spacing)) {
          tooClose = true;
          break;
        }
      }
      if (tooClose || this._nearHome(list, x, z, spacing)) continue;
      list.push({ x, z, y: this.world.heightAt(x, z), yaw: rng() * TAU });
    }
    return list;
  }

  _nearHome(list, x, z, dist) {
    const d2 = dist * dist;
    for (const h of list) {
      const dx = h.x - x;
      const dz = h.z - z;
      if (dx * dx + dz * dz < d2) return true;
    }
    return false;
  }

  _validHome(x, z) {
    const w = this.world;
    const d = w.data;
    if (Math.hypot(x, z) > d.radius - 40) return false;
    if (w.insideCave(x, z, 10)) return false;
    if (Math.hypot(x - d.camp.x, z - d.camp.z) < d.camp.radius + 9) return false;
    const bunk = d.camp.bunkhouse;
    if (bunk && Math.hypot(x - bunk.x, z - bunk.z) < (bunk.clear ?? 8) + 3) return false;
    for (const t of d.tribes ?? [d.tribe]) {
      if (Math.hypot(x - t.x, z - t.z) < t.radius + (t.clearing ?? 7) + 7) return false;
    }
    if (d.training && Math.hypot(x - d.training.x, z - d.training.z) < d.training.radius + 5) return false;
    for (const village of d.villages ?? []) {
      if (Math.hypot(x - village.x, z - village.z) < (village.clear ?? 30) + 5) return false;
    }
    if (d.kingdom && Math.hypot(x - d.kingdom.x, z - d.kingdom.z) < d.kingdom.blendRadius + 4) return false;
    if (d.shrine && Math.hypot(x - d.shrine.x, z - d.shrine.z) < d.shrine.radius + 6) return false;
    for (const lake of d.lakes ?? []) {
      if (Math.hypot(x - lake.x, z - lake.z) < lake.r + 5) return false;
    }
    for (const site of d.resourceSites ?? []) {
      const clear = site.clear ?? CONFIG.resourceSite.kinds[site.kind]?.clear ?? 16;
      if (Math.hypot(x - site.x, z - site.z) < clear + 3) return false;
    }
    if (w.terrain.pathDistance(x, z) < 5) return false;
    if (w.isBlocked(x, z, 0.7)) return false;
    return true;
  }

  /* ---- Den geometry --------------------------------------------------- */

  _buildDens(rng) {
    const parts = [];
    const den = (site, kind) => {
      const rabbit = kind === 'rabbit';
      const large = kind === 'wolf' || kind === 'bear';
      const size = kind === 'bear' ? 2.2 : kind === 'wolf' ? 1.75 : rabbit ? 1 : 1.45;
      const mound = flatten(boulderGeometry(0.5 * size, 0, rng, 0.35));
      const y = site.y;
      place(mound, { x: site.x, y: y + 0.04, z: site.z, sx: 1.25, sy: 0.42, sz: 1.05, ry: site.yaw });
      paint(mound, rabbit ? DIRT : EARTH, rng, 0.09);
      parts.push(mound);

      const fx = site.x + Math.sin(site.yaw) * 0.55 * size;
      const fz = site.z + Math.cos(site.yaw) * 0.55 * size;
      const mouth = flatten(
        new THREE.IcosahedronGeometry(kind === 'bear' ? 0.42 : kind === 'wolf' ? 0.34 : rabbit ? 0.19 : 0.28, 0)
      );
      place(mouth, { x: fx, y: y + 0.1, z: fz, sx: 1.15, sy: 0.8, sz: 0.4, ry: site.yaw });
      paint(mouth, BLACK, rng, 0.02);
      parts.push(mouth);

      // A rim of kicked-out earth and a few stones.
      for (let i = 0; i < 3; i++) {
        const a = site.yaw + (i - 1) * 0.8;
        const px = fx + Math.sin(a) * 0.3 * size;
        const pz = fz + Math.cos(a) * 0.3 * size;
        const stone = flatten(boulderGeometry(rabbit ? 0.09 : 0.14, 0, rng, 0.4));
        place(stone, { x: px, y: y + 0.05, z: pz, sy: 0.5, ry: rng() * TAU });
        paint(stone, EARTH, rng, 0.1);
        parts.push(stone);
      }
      // Grass tufts at the edges, so the mound sits in the ground.
      for (let i = 0; i < 3; i++) {
        const a = rng() * TAU;
        const px = site.x + Math.cos(a) * 0.55 * size;
        const pz = site.z + Math.sin(a) * 0.55 * size;
        const tuft = flatten(new THREE.ConeGeometry(0.06, rngRange(rng, 0.2, 0.34), 4));
        place(tuft, { x: px, y, z: pz, rz: rngRange(rng, -0.2, 0.2) });
        paint(tuft, GRASS, rng, 0.1);
        parts.push(tuft);
      }
      if (!rabbit) {
        // A fox or a larger den keeps a bone or two by the door.
        for (let i = 0; i < (large ? 3 : 2); i++) {
          const bone = flatten(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 4));
          place(bone, {
            x: fx + (i ? 0.24 : -0.2),
            y: y + 0.04,
            z: fz + 0.25 + i * 0.12,
            rz: Math.PI / 2,
            ry: rngRange(rng, -0.5, 0.5),
          });
          paint(bone, BONE, rng, 0.04);
          parts.push(bone);
        }
      }
    };

    for (const site of this.homes.rabbit) den(site, 'rabbit');
    for (const site of this.homes.fox) den(site, 'fox');
    for (const site of this.homes.wolf) den(site, 'wolf');
    for (const site of this.homes.bear) den(site, 'bear');
    if (!parts.length) return;

    const mesh = new THREE.Mesh(
      merge(parts),
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    );
    mesh.name = 'critter-dens';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.denMesh = mesh;
  }

  /* ---- The animals ---------------------------------------------------- */

  _spawn(counts, rng) {
    const geos = critterGeometries();
    const mat = critterMaterial();

    for (const type of TYPE_ORDER) {
      const n = counts[type];
      if (n <= 0) continue;
      const mesh = new THREE.InstancedMesh(geos.get(type), mat, n);
      mesh.count = n;
      mesh.name = `critters-${type}`;
      mesh.frustumCulled = false;
      // Tiny bodies, but one shadow pass keeps them from floating.
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      this.meshes[type] = mesh;

      const homes = this.homes[type];
      for (let i = 0; i < n; i++) {
        const home = homes.length ? homes[i % homes.length] : { x: 0, z: 0, y: 0, yaw: 0 };
        const a = rng() * TAU;
        const r = 0.8 + rng() * 2.2;
        let x = home.x + Math.cos(a) * r;
        let z = home.z + Math.sin(a) * r;
        if (this.world.isBlocked(x, z, 0.25)) {
          x = home.x;
          z = home.z;
        }
        this.list.push({
          type,
          index: i,
          kind: 'critter',
          name: LABELS[type].name,
          def: { name: LABELS[type].name },
          getLabel: critterLabel,
          home,
          x,
          z,
          y: this.world.heightAt(x, z),
          position: { x, z },
          height: BODY_SIZE[type].height,
          radius: BODY_SIZE[type].radius,
          animSpeed: 0,
          dead: false,
          yaw: rng() * TAU,
          state: 'idle',
          timer: 0.5 + rng() * 3,
          tx: x,
          tz: z,
          phase: rng() * TAU,
          // Fixed 0.02..0.97 threshold: active when seasonal activity >= it.
          presence: 0.02 + rng() * 0.95,
          visible: false,
        });
        // Start hidden; the first update shows the ones near the bard.
        this._dummy.position.set(x, -999, z);
        this._dummy.rotation.set(0, 0, 0);
        this._dummy.scale.setScalar(0);
        this._dummy.updateMatrix();
        mesh.setMatrixAt(i, this._dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---- Targeting ------------------------------------------------------ */

  _buildRings() {
    const make = (inner, outer, color, opacity) => {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 24),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      return mesh;
    };
    this.selRing = make(0.3, 0.4, '#e8c987', 0.9);
    this.hoverRing = make(0.46, 0.53, '#ded6bd', 0.35);
  }

  _syncRing(ring, c) {
    if (!ring) return;
    if (!c || !c.visible) {
      ring.visible = false;
      return;
    }
    ring.position.set(c.x, c.y + 0.045, c.z);
    const s = RING_SCALE[c.type] ?? 1;
    ring.scale.set(s, s, s);
    ring.visible = true;
  }

  /** Called by Targeting. A null clears the ring. */
  setSelected(c) {
    this._selected = c && c.kind === 'critter' ? c : null;
    this._syncRing(this.selRing, this._selected);
  }

  setHovered(c) {
    this._hovered = c && c.kind === 'critter' ? c : null;
    this._syncRing(this.hoverRing, this._hovered);
  }

  /* ---- Per-frame ------------------------------------------------------ */

  /**
   * Refresh wildlife activity from the blended season weights. Bears den all
   * winter, deer and squirrels thin out, wolves roam more; spring wakes all.
   */
  applySeason(weights) {
    if (!weights) return this.activity;
    for (const type of TYPE_ORDER) {
      this.activity[type] = clamp(critterActivityFor(weights, type), 0, 1.2);
    }
    return this.activity;
  }

  update(dt, playerPos) {
    if (!this.list.length) return;
    const C = CONFIG.critters;
    const view2 = C.viewDistance * C.viewDistance;
    const dirty = {};
    for (const type of TYPE_ORDER) dirty[type] = false;

    for (const c of this.list) {
      const dx = c.x - playerPos.x;
      const dz = c.z - playerPos.z;
      const d2 = dx * dx + dz * dz;

      if (d2 > view2) {
        if (c.visible) {
          c.visible = false;
          this._hide(c);
          dirty[c.type] = true;
        }
        continue;
      }

      // Seasonal activity: below its threshold the animal is denned/hidden.
      if ((this.activity[c.type] ?? 1) < c.presence) {
        if (c.visible) {
          c.visible = false;
          this._hide(c);
          dirty[c.type] = true;
        }
        continue;
      }

      c.visible = true;
      const dist = Math.sqrt(d2);
      const def = TYPES[c.type];

      // Run first, think later: a person close enough is always scary.
      if (dist < C.fleeRadius) {
        c.state = 'flee';
        c.timer = 1.0;
      }

      let moving = false;
      if (c.state === 'flee') {
        c.timer -= dt;
        const ax = dist > 0.001 ? dx / dist : 1;
        const az = dist > 0.001 ? dz / dist : 0;
        moving = !this._walk(c, c.x + ax * 9, c.z + az * 9, def.speed * def.flee, dt);
        if (c.timer <= 0) {
          c.state = 'idle';
          c.timer = 0.4 + Math.random() * 1.2;
          moving = false;
        }
      } else if (c.state === 'move') {
        if (this._walk(c, c.tx, c.tz, def.speed, dt)) {
          c.state = 'idle';
          c.timer = 0.8 + Math.random() * 3.5;
        } else moving = true;
      } else {
        c.timer -= dt;
        if (c.timer <= 0) {
          this._pickTarget(c, def, Math.random);
          c.state = 'move';
        }
      }

      c.animSpeed = moving ? def.speed * (c.state === 'flee' ? def.flee : 1) : 0;
      c.phase += dt * (moving ? (MOVE_RATE[c.type] ?? 9) : 1.5);
      const hop = moving ? Math.abs(Math.sin(c.phase)) * def.hop : 0;
      const pitch = moving && c.type === 'rabbit' ? -Math.sin(c.phase) * def.pitch * 0.12 : 0;
      this._dummy.position.set(c.x, c.y + hop, c.z);
      this._dummy.rotation.set(pitch, c.yaw, 0);
      this._dummy.scale.setScalar(1);
      this._dummy.updateMatrix();
      this.meshes[c.type].setMatrixAt(c.index, this._dummy.matrix);
      dirty[c.type] = true;
    }

    for (const type of TYPE_ORDER) {
      if (dirty[type] && this.meshes[type]) this.meshes[type].instanceMatrix.needsUpdate = true;
    }

    this._syncRing(this.selRing, this._selected);
    this._syncRing(this.hoverRing, this._hovered);
  }

  _hide(c) {
    this._dummy.position.set(c.x, -999, c.z);
    this._dummy.rotation.set(0, 0, 0);
    this._dummy.scale.setScalar(0);
    this._dummy.updateMatrix();
    this.meshes[c.type].setMatrixAt(c.index, this._dummy.matrix);
  }

  _walk(c, tx, tz, speed, dt) {
    const dx = tx - c.x;
    const dz = tz - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.16) return true;
    const step = Math.min(d, speed * dt);
    c.x += (dx / d) * step;
    c.z += (dz / d) * step;
    this._p.x = c.x;
    this._p.z = c.z;
    this.world.collision.resolve(this._p, Math.min(0.55, (c.radius ?? 0.3) * 0.7));
    c.x = this._p.x;
    c.z = this._p.z;
    c.y = this.world.heightAt(c.x, c.z);
    c.position.x = c.x;
    c.position.z = c.z;
    c.yaw = angleDamp(c.yaw, Math.atan2(dx, dz), 9, dt);
    return false;
  }

  _pickTarget(c, def, rand) {
    for (let i = 0; i < 10; i++) {
      const a = rand() * TAU;
      const r = Math.sqrt(rand()) * def.wander;
      const x = c.home.x + Math.cos(a) * r;
      const z = c.home.z + Math.sin(a) * r;
      if (this.world.insideCave(x, z, 5)) continue;
      if (this.world.isBlocked(x, z, 0.2)) continue;
      const inLake = (this.world.data.lakes ?? []).some(
        (lake) => Math.hypot(x - lake.x, z - lake.z) < lake.r + 0.8
      );
      if (inLake) continue;
      c.tx = x;
      c.tz = z;
      return;
    }
    c.tx = c.home.x;
    c.tz = c.home.z;
  }

  /** Counts and labels for debugState(). */
  snapshot() {
    return {
      total: this.list.length,
      activity: { ...this.activity },
      types: TYPE_ORDER.map((type) => {
        const activity = this.activity[type] ?? 1;
        return {
          type,
          name: LABELS[type].name,
          count: this.counts[type] ?? 0,
          share: CONFIG.critters[SHARE_KEYS[type]] ?? 0,
          homes: this.homes[type]?.length ?? 0,
          activity: +activity.toFixed(2),
          awake: this.list.reduce((n, c) => n + (c.type === type && activity >= c.presence ? 1 : 0), 0),
        };
      }),
    };
  }
}
