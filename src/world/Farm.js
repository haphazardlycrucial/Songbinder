/**
 * Farm — a working smallholding: a farmhouse, a barn, a fenced pasture, a
 * poultry yard, a field that runs through its own seasons, and the two people
 * who keep it all going.
 *
 * Everything here is driven by data. CONFIG.farm holds the defaults; a farm
 * entry in WorldData can override its animal counts, its production rates and
 * its field times. Adding another farm is another entry in that list: every
 * farm owns its own hands, stock and field, and they never share state.
 *
 * Geometry is merged into a handful of meshes per farm. The animals are one
 * InstancedMesh per kind and their six kinds share one vertex-colour material,
 * so a full farmstead costs only a few dozen draw calls.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { angleDamp, clamp, makeRng, rngRange, TAU } from '../core/MathUtils.js';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { createWorkerModel } from '../entities/WorkerModel.js';
import { animalGeometry, ANIMAL_INFO } from '../entities/FarmAnimals.js';

const F = CONFIG.farm;
const STATIC = new THREE.MeshLambertMaterial({ vertexColors: true });
const ANIMAL_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const GATE_MAT = new THREE.MeshLambertMaterial({ color: '#9a7449' });

const HOUSE = { x: -14, z: -5, w: 7, d: 6 };
const BARN = { x: 13, z: -5, w: 12, d: 9 };
const COOP = { x: 13, z: 3.2, w: 3.2, d: 2.6 };
const PASTURE = { x0: -8, x1: 6.5, z0: -17, z1: 2, gateX: 0, gateW: 2.2, gateZ: -9, gateZW: 2.0 };
const BARN_GATE = { z: -5, w: 4.0 };
const PEN_GATES = {
  cow: { z: -3, w: 2.2 },
  sheep: { z: -3, w: 2.2 },
  horse: { z: -13.5, w: 2.2 },
  pig: { z: -13.5, w: 2.2 },
};
// The pasture now runs from z = -17 to 2. A cross lane at z[-10, -8] joins the
// west gate to the central lane; the four pens are roughly twice the old area.
const PENS = {
  cow: { x0: 1.2, x1: 6.5, z0: -8, z1: 2 },
  horse: { x0: -8, x1: -1.2, z0: -17, z1: -10 },
  sheep: { x0: -8, x1: -1.2, z0: -8, z1: 2 },
  pig: { x0: 1.2, x1: 6.5, z0: -17, z1: -10 },
  duck: { x0: 8.8, x1: 12.7, z0: 4.7, z1: 7.7 },
  chicken: { x0: 12.7, x1: 16.3, z0: 4.7, z1: 7.7 },
};
const BARN_COWS = { x0: 8.6, x1: 17.6, z0: -7.8, z1: -2.2 };
const FIELD = { x: 0, z: 13, w: 18, d: 9, gateW: 2.6 };
const LINE = { x0: -16.5, x1: -10.5, z: 3.2 };
const SIGN = { x: 1.5, z: 6.3 };

const N = {
  home: { x: -9.7, z: -5 },
  westOut: { x: -9.4, z: -9 },
  westIn: { x: -7.1, z: -9 },
  southIn: { x: 0, z: 1.2 },
  southOut: { x: 0, z: 2.9 },
  fieldOut: { x: 0, z: 7.3 },
  fieldIn: { x: 0, z: 9.4 },
  southHouse: { x: -9.3, z: 4.6 },
  laneMid: { x: 0, z: -9 },
  laneCow: { x: 0, z: -3 },
  cowGateIn: { x: 2.0, z: -3 },
  milk: { x: 4.6, z: -5.2 },
  milkFace: { x: 6.2, z: -5.2 },
  feed: { x: 2.4, z: -4.2 },
  feedFace: { x: 4.3, z: -4.2 },
  field: { x: 0, z: 11.5 },
  line: { x: -13.5, z: 3.2 },
  egg: { x: 10.9, z: 3.2 },
};

let cropGeo = null;
function cropGeometry() {
  if (cropGeo) return cropGeo;
  const rng = makeRng(9901);
  const parts = [];
  const add = (geo, color, opts) => {
    const g = paint(flatten(geo), color, rng, 0.06);
    place(g, opts);
    parts.push(g);
  };
  add(new THREE.CylinderGeometry(0.018, 0.025, 0.85, 4), '#f0ead8', { y: 0.425 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    add(new THREE.BoxGeometry(0.3, 0.024, 0.075), '#f4eedc', {
      x: Math.cos(a) * 0.1,
      y: 0.35 + i * 0.15,
      z: Math.sin(a) * 0.1,
      ry: a,
      rz: 0.18,
    });
  }
  add(new THREE.BoxGeometry(0.09, 0.24, 0.09), '#fff2cc', { y: 0.92 });
  cropGeo = merge(parts);
  return cropGeo;
}

/** Paint, transform and collect geometry for one merged mesh. */
class Batch {
  constructor(seed) {
    this.rng = makeRng(seed);
    this.parts = [];
  }

  add(w, h, d, color, x, y, z, opts = {}) {
    const g = paint(flatten(new THREE.BoxGeometry(w, h, d)), color, this.rng, 0.07);
    place(g, { x, y, z, ...opts });
    this.parts.push(g);
    return g;
  }

  cyl(rt, rb, h, seg, color, x, y, z, opts = {}) {
    const g = paint(flatten(new THREE.CylinderGeometry(rt, rb, h, seg)), color, this.rng, 0.08);
    place(g, { x, y, z, ...opts });
    this.parts.push(g);
    return g;
  }

  merge() {
    return merge(this.parts);
  }
}

/** One farm hand: movement, a model, and the night walk home. */
class FarmHand {
  constructor({ variant, world, parent, home, female = false }) {
    this.world = world;
    this.home = home;
    this.model = createWorkerModel(variant, { axe: false, female });
    parent.add(this.model.group);
    this.position = new THREE.Vector3(home.x, world.heightAt(home.x, home.z), home.z);
    this.yaw = Math.PI / 2;
    this.state = 'home';
    this.task = null;
    this.taskState = 'idle';
    this.timer = 0;
    this.cycle = 0;
    this.path = [];
    this.pathIndex = 0;
    this.animSpeed = 0;
    this.chop = 0;
    this.accessory = null;
    this.model.group.visible = false;
    this.model.group.position.copy(this.position);
    this.model.setAnim(0, { speedRatio: 0 });
  }

  setPath(points) {
    this.path = points;
    this.pathIndex = 0;
  }

  /** Walk the next legs of the path. True when the last point is reached. */
  walkPath(dt) {
    const spot = this.path[this.pathIndex];
    if (!spot) return true;
    if (this.moveTo(spot.x, spot.z, F.walk, dt, 0.28)) {
      this.pathIndex += 1;
      if (this.pathIndex >= this.path.length) return true;
    }
    return false;
  }

  moveTo(x, z, speed, dt, arrive = 0.15) {
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= arrive) {
      this.animSpeed = 0;
      return true;
    }
    const step = Math.min(speed * dt, dist);
    this.position.x += (dx / dist) * step;
    this.position.z += (dz / dist) * step;
    this.world.resolveBody(this.position, 0.34);
    this.position.y = this.world.heightAt(this.position.x, this.position.z);
    this.yaw = angleDamp(this.yaw, Math.atan2(dx, dz), 9, dt);
    this.animSpeed = speed;
    return dist - step <= arrive;
  }

  faceTo(x, z, dt) {
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.001) {
      this.yaw = angleDamp(this.yaw, Math.atan2(dx, dz), 9, dt);
    }
    this.animSpeed = 0;
  }

  animate(dt, chop = null) {
    this.model.setAnim(dt, {
      speedRatio: clamp(this.animSpeed / F.walk, 0, 1.2),
      chop,
      carry: null,
    });
    this.model.group.position.copy(this.position);
    this.model.group.rotation.y = this.yaw;
    this.animSpeed = 0;
    if (this.accessory) this.accessory.visible = this.accessoryWanted === true;
  }
}

export class Farm {
  constructor(data, world, parent) {
    this.data = data;
    this.world = world;
    this.collision = world.collision;
    this.parent = parent;
    this.seed = data.seed ?? 6001;
    this.group = new THREE.Group();
    this.group.name = `farm:${data.id ?? 'farm'}`;
    this.group.position.set(data.x, 0, data.z);
    parent.add(this.group);

    this.animals = { ...F.animals, ...(data.animals ?? {}) };
    this.fieldSettings = { ...F.field, ...(data.field ?? {}) };
    this.milkEvery = data.milkEvery ?? F.milkEvery;
    this.eggEvery = data.eggEvery ?? F.eggEvery;
    this.laundryEvery = data.laundryEvery ?? F.laundryEvery;
    this.eggCollectAt = data.eggCollectAt ?? F.eggCollectAt;

    this.stores = { milk: 0, eggs: 0, harvest: 0 };
    this.field = { stage: 0, timer: 0 };
    this.milkReady = 0;
    this.eggWaiting = 0;
    this.eggTimer = 0;
    this.laundryTimer = 0;
    this.feedCooldown = 0;
    this.time = 0;
    this._glowLevel = -1;
    // Seasonal state, refreshed by applySeason(): snow cover, fall/winter mix
    // and a growth rate that falls to zero under deep winter snow.
    this.season = {
      snow: 0,
      fall: 0,
      winter: 0,
      growth: 1,
      snowOpacity: 0,
      cropTint: new THREE.Color(1, 1, 1),
    };
    this.soilSnowMat = null;
    this._dummy = new THREE.Object3D();
    this._rng = makeRng(this.seed + 111);
    this.gates = [];
    this.gateLeaves = [];
    this._gateRay = new THREE.Raycaster();
    this._gateNdc = new THREE.Vector2();

    this.build();
    this.buildAnimals();
    this.buildCrops();
    this.buildEggs();
    this.buildHands();
    this.updateCrops();
    this.updateEggs();
  }

  /* ---- Local helpers --------------------------------------------------- */
  height(x, z) {
    return this.world.heightAt(this.data.x + x, this.data.z + z);
  }

  floorY(x, z, w, d) {
    let top = -Infinity;
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        top = Math.max(top, this.height(x + (sx * w) / 2, z + (sz * d) / 2));
      }
    }
    return top + 0.06;
  }

  toWorld(p) {
    return { x: this.data.x + p.x, z: this.data.z + p.z };
  }

  worldPath(points) {
    return points.map((p) => this.toWorld(p));
  }

  localOf(pos) {
    return { x: pos.x - this.data.x, z: pos.z - this.data.z };
  }

  addStatic(batch, cast = true) {
    const mesh = new THREE.Mesh(batch.merge(), STATIC);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /* ---- Buildings and land --------------------------------------------- */
  build() {
    this.buildHouse();
    this.buildBarn();
    this.buildCoop();
    this.buildFences();
    this.buildFieldSoil();
    this.buildClothesLine();
    this.buildProps();
    this.buildSign();
  }

  buildHouse() {
    const { x, z, w, d } = HOUSE;
    const fy = this.floorY(x, z, w, d);
    const group = new THREE.Group();
    group.position.set(x, fy, z);
    this.group.add(group);

    const b = new Batch(this.seed + 11);
    const wallH = 2.7;
    const timber = '#6b4d33';
    const wall = '#d9caa7';
    b.add(w + 0.5, 0.9, d + 0.5, '#6b6152', 0, -0.45, 0);
    b.add(w - 0.3, 0.18, d - 0.3, '#8d6a46', 0, -0.02, 0);
    b.add(w, wallH, d, wall, 0, wallH / 2, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.add(0.22, wallH, 0.22, timber, sx * (w / 2 - 0.04), wallH / 2, sz * (d / 2 - 0.04));
      }
    }
    for (const zz of [-1, 1]) {
      b.add(w + 0.08, 0.16, 0.16, timber, 0, wallH - 0.14, zz * (d / 2));
      b.add(w + 0.08, 0.16, 0.16, timber, 0, 0.62, zz * (d / 2));
    }
    // Door and step on the east face, toward the yard.
    b.add(0.1, 2.0, 1.2, '#5c3f28', w / 2 + 0.04, 1.05, -0.6);
    b.add(0.16, 2.14, 0.13, '#4a3322', w / 2 + 0.04, 1.1, 0.04);
    b.add(0.16, 2.14, 0.13, '#4a3322', w / 2 + 0.04, 1.1, -1.24);
    b.add(0.16, 0.15, 1.4, '#4a3322', w / 2 + 0.04, 2.13, -0.6);
    b.add(0.6, 0.16, 1.5, '#7a7262', w / 2 + 0.32, 0.02, -0.6);
    // Window frames.
    for (const zz of [-1.75, 1.6]) {
      b.add(0.06, 0.86, 0.94, '#4a3322', w / 2 + 0.03, 1.55, zz);
      b.add(0.04, 0.06, 0.9, '#7c5c3e', w / 2 + 0.07, 1.55, zz);
      b.add(0.04, 0.8, 0.05, '#7c5c3e', w / 2 + 0.07, 1.55, zz);
    }
    b.add(0.9, 0.8, 0.06, '#4a3322', -1.1, 1.55, d / 2 + 0.02);
    b.add(0.9, 0.05, 0.04, '#7c5c3e', -1.1, 1.55, d / 2 + 0.06);
    // Roof, ridge and chimney.
    for (const side of [-1, 1]) {
      b.add(w + 1.0, 0.16, d / 2 + 1.5, side > 0 ? '#5a4330' : '#4d3928', 0, wallH + 0.55, side * (d / 4 + 0.5), {
        rx: side * 0.5,
      });
    }
    b.add(w + 1.1, 0.18, 0.3, '#3e2f22', 0, wallH + 1.24, 0);
    b.add(0.7, 1.8, 0.7, '#6d6455', -w / 2 + 1.3, wallH + 0.7, -d / 2 + 1.2);
    b.add(0.86, 0.16, 0.86, '#5b5346', -w / 2 + 1.3, wallH + 1.62, -d / 2 + 1.2);

    const shell = new THREE.Mesh(b.merge(), STATIC);
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);

    const gb = new Batch(this.seed + 12);
    for (const zz of [-1.75, 1.6]) gb.add(0.03, 0.66, 0.76, '#ffd28a', w / 2 + 0.065, 1.55, zz);
    gb.add(0.76, 0.66, 0.03, '#ffd28a', -1.1, 1.55, d / 2 + 0.06);
    this.houseGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const glow = new THREE.Mesh(gb.merge(), this.houseGlowMat);
    glow.name = 'farm-windows';
    group.add(glow);

    this.collision.addBox(this.data.x + x, this.data.z + z, w / 2 + 0.2, d / 2 + 0.2, 'farm-house');
  }

  buildBarn() {
    const { x, z, w, d } = BARN;
    const fy = this.floorY(x, z, w, d);
    this.barnFloor = fy + 0.06;
    const group = new THREE.Group();
    group.position.set(x, fy, z);
    this.group.add(group);

    const b = new Batch(this.seed + 21);
    const wallH = 3.5;
    const t = 0.3;
    const doorW = BARN_GATE.w - 0.8;
    const doorH = 3.0;
    const plank = '#8b4f36';
    const plankDark = '#743f2a';
    const trim = '#3f2419';

    // Stone base and straw floor. The walls now stand round an open room, so
    // the cows can walk in through the west doorway.
    b.add(w + 0.5, 0.5, d + 0.5, '#6b6152', 0, -0.25, 0);
    b.add(w - 0.6, 0.08, d - 0.6, '#a98c5a', 0, 0.02, 0);

    // East, north and south walls.
    b.add(t, wallH, d, plank, w / 2 - t / 2, wallH / 2, 0);
    b.add(w, wallH, t, plank, 0, wallH / 2, -d / 2 + t / 2);
    b.add(w, wallH, t, plank, 0, wallH / 2, d / 2 - t / 2);

    // West wall with a full-height doorway for the herd.
    const sideD = (d - doorW) / 2;
    for (const sz of [-1, 1]) {
      b.add(t, wallH, sideD, plank, -w / 2 + t / 2, wallH / 2, sz * (doorW / 2 + sideD / 2));
    }
    b.add(t, wallH - doorH, doorW, plank, -w / 2 + t / 2, doorH + (wallH - doorH) / 2, 0);

    // Plank strips and beams on the front sections.
    for (const sz of [-1, 1]) {
      for (const off of [-0.75, 0.75]) {
        b.add(0.04, wallH - 0.3, 0.09, plankDark, -w / 2 - 0.03, wallH / 2, sz * (doorW / 2 + sideD / 2) + off);
      }
      b.add(0.04, 0.14, sideD - 0.2, trim, -w / 2 - 0.03, 0.9, sz * (doorW / 2 + sideD / 2));
      b.add(0.04, 0.14, sideD - 0.2, trim, -w / 2 - 0.03, 2.5, sz * (doorW / 2 + sideD / 2));
    }

    // Door frame and two doors standing open against the pen side.
    for (const sz of [-1, 1]) b.add(0.18, 3.2, 0.18, trim, -w / 2 - 0.06, 1.6, sz * (doorW / 2 + 0.09));
    b.add(0.18, 0.18, doorW + 0.36, trim, -w / 2 - 0.06, 3.08, 0);
    for (const sz of [-1, 1]) {
      b.add(1.5, 2.9, 0.12, '#5c3524', -w / 2 - 0.75, 1.5, sz * (doorW / 2 + 0.06));
      b.add(1.3, 0.1, 0.16, trim, -w / 2 - 0.75, 1.4, sz * (doorW / 2 + 0.06), { rz: 0.34 });
      b.add(0.12, 0.12, 0.12, '#2b1d16', -w / 2 - 1.45, 1.46, sz * (doorW / 2 + 0.06));
    }

    // A little hay and a manger inside, kept clear of the doorway.
    b.add(0.7, 0.55, 2.4, '#7a5a3c', w / 2 - 0.9, 0.31, 0);
    b.add(0.66, 0.12, 2.3, '#c4a25a', w / 2 - 0.9, 0.63, 0);
    for (const zz of [-3.1, 3.1]) {
      b.add(1.15, 0.8, 0.9, '#c4a25a', 3.4, 0.46, zz);
      b.add(1.2, 0.08, 0.95, '#a88d5e', 3.4, 0.88, zz);
    }

    // Roof, ridge and the east lean-tos.
    for (const side of [-1, 1]) {
      b.add(w + 1.3, 0.18, d / 2 + 1.7, side > 0 ? '#5a4030' : '#4b3326', 0, 3.95, side * (d / 4 + 0.6), {
        rx: side * 0.55,
      });
    }
    b.add(w + 1.4, 0.2, 0.3, '#3c2a1e', 0, 5.0, 0);
    b.add(0.18, 1.4, 1.8, '#4f3a29', w / 2 + 0.02, 2.0, 1.6);
    b.add(0.18, 1.4, 1.8, '#4f3a29', w / 2 + 0.02, 2.0, -1.6);
    const shell = new THREE.Mesh(b.merge(), STATIC);
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);

    // Wall colliders leave the doorway open. The roof is high enough to clear
    // a walker, and the interior is one open room.
    const wallBox = (lx, lz, hw, hd) =>
      this.collision.addBox(this.data.x + x + lx, this.data.z + z + lz, hw, hd, 'farm-barn');
    for (const sz of [-1, 1]) wallBox(-w / 2 + t / 2, sz * (doorW / 2 + sideD / 2), t / 2 + 0.02, sideD / 2 + 0.02);
    wallBox(w / 2 - t / 2, 0, t / 2 + 0.02, d / 2 + 0.02);
    wallBox(0, -d / 2 + t / 2, w / 2 + 0.02, t / 2 + 0.02);
    wallBox(0, d / 2 - t / 2, w / 2 + 0.02, t / 2 + 0.02);
  }

  buildCoop() {
    const { x, z, w, d } = COOP;
    const fy = this.floorY(x, z, w, d);
    this.coopFloor = fy;
    const group = new THREE.Group();
    group.position.set(x, fy, z);
    this.group.add(group);

    const b = new Batch(this.seed + 31);
    b.add(w + 0.3, 0.5, d + 0.3, '#6b6152', 0, -0.25, 0);
    b.add(w, 1.9, d, '#8a6a46', 0, 0.95, 0);
    b.add(w + 0.5, 0.14, d + 0.6, '#5a4330', 0, 2.05, 0, { rx: 0.18 });
    b.add(0.08, 0.85, 0.8, '#4e3624', -w / 2 - 0.03, 0.6, 0.2);
    b.add(0.1, 0.9, 0.9, '#3f2b1c', -w / 2 - 0.06, 0.6, 0.2);
    b.add(0.7, 0.5, 1.9, '#6b4d33', -w / 2 - 0.3, 0.3, 0);
    b.add(0.72, 0.1, 1.9, '#c9b071', -w / 2 - 0.3, 0.58, 0);
    for (let i = 0; i < 3; i++) {
      b.add(0.06, 0.28, 0.3, '#2a1c13', -w / 2 - 0.62, 0.5, -0.6 + i * 0.6);
      b.add(0.02, 0.26, 0.26, '#3d2b1b', -w / 2 - 0.59, 0.5, -0.6 + i * 0.6);
    }
    b.add(0.9, 0.1, 1.1, '#7a5a3c', -w / 2 - 0.55, 0.08, 0.2, { rz: 0.12 });
    // Small door and ramp on the south side, toward the chicken run.
    b.add(0.8, 0.55, 0.06, '#3f2b1c', 1.2, 0.34, d / 2 + 0.03);
    b.add(0.8, 0.08, 0.55, '#7a5a3c', 1.2, 0.04, d / 2 + 0.3);
    const shell = new THREE.Mesh(b.merge(), STATIC);
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);

    this.collision.addBox(this.data.x + x, this.data.z + z, w / 2 + 0.2, d / 2 + 0.2, 'farm-coop');
  }

  /* ---- Fences ---------------------------------------------------------- */
  buildFences() {
    const batch = new Batch(this.seed + 41);
    const wood = '#8a6b47';
    const post = '#6b5138';

    const side = (axis, fixed, from, to, gateCenter = null, gateWidth = 0) => {
      const ranges = [];
      if (gateCenter === null) ranges.push([from, to]);
      else ranges.push([from, gateCenter - gateWidth / 2], [gateCenter + gateWidth / 2, to]);
      for (const [a, b] of ranges) {
        if (b - a < 0.3) continue;
        const n = Math.max(1, Math.round((b - a) / 2.4));
        for (let i = 0; i <= n; i++) {
          const t = a + ((b - a) * i) / n;
          const lx = axis === 'x' ? t : fixed;
          const lz = axis === 'x' ? fixed : t;
          const y = this.height(lx, lz);
          batch.add(0.14, 1.02, 0.14, post, lx, y + 0.51, lz);
        }
        for (let i = 0; i < n; i++) {
          const t0 = a + ((b - a) * i) / n;
          const t1 = a + ((b - a) * (i + 1)) / n;
          const lx0 = axis === 'x' ? t0 : fixed;
          const lz0 = axis === 'x' ? fixed : t0;
          const lx1 = axis === 'x' ? t1 : fixed;
          const lz1 = axis === 'x' ? fixed : t1;
          const y = (this.height(lx0, lz0) + this.height(lx1, lz1)) / 2;
          const len = Math.abs(t1 - t0);
          for (const h of [0.38, 0.82]) {
            if (axis === 'x') batch.add(len, 0.07, 0.06, wood, (t0 + t1) / 2, y + h, fixed);
            else batch.add(0.06, 0.07, len, wood, fixed, y + h, (t0 + t1) / 2);
          }
        }
        const mid = (a + b) / 2;
        const len = b - a;
        const top =
          Math.max(
            this.height(axis === 'x' ? a : fixed, axis === 'x' ? fixed : a),
            this.height(axis === 'x' ? b : fixed, axis === 'x' ? fixed : b)
          ) + 1.02;
        if (axis === 'x') {
          this.collision.addBox(this.data.x + mid, this.data.z + fixed, len / 2, 0.08, 'farm-fence', false, top);
        } else {
          this.collision.addBox(this.data.x + fixed, this.data.z + mid, 0.08, len / 2, 'farm-fence', false, top);
        }
      }
    };

    // The outer pasture: north fence, south gate, west gate into the cross
    // lane, and the wide barn gate on the east side.
    side('x', PASTURE.z0, PASTURE.x0, PASTURE.x1);
    side('x', PASTURE.z1, PASTURE.x0, PASTURE.x1, PASTURE.gateX, PASTURE.gateW);
    side('z', PASTURE.x0, PASTURE.z0, PASTURE.z1, PASTURE.gateZ, PASTURE.gateZW);
    side('z', PASTURE.x1, PASTURE.z0, PASTURE.z1, BARN_GATE.z, BARN_GATE.w);

    // Four stock pens round a cross-shaped lane. The south pens run the full
    // depth to the south fence; the north pens stop at the cross lane. Each
    // pen has one gate onto the central lane.
    side('z', PENS.horse.x1, PENS.horse.z0, PENS.horse.z1, PEN_GATES.horse.z, PEN_GATES.horse.w);
    side('x', PENS.horse.z1, PENS.horse.x0, PENS.horse.x1);
    side('z', PENS.pig.x0, PENS.pig.z0, PENS.pig.z1, PEN_GATES.pig.z, PEN_GATES.pig.w);
    side('x', PENS.pig.z1, PENS.pig.x0, PENS.pig.x1);
    side('z', PENS.sheep.x1, PENS.sheep.z0, PENS.sheep.z1, PEN_GATES.sheep.z, PEN_GATES.sheep.w);
    side('x', PENS.sheep.z0, PENS.sheep.x0, PENS.sheep.x1);
    side('z', PENS.cow.x0, PENS.cow.z0, PENS.cow.z1, PEN_GATES.cow.z, PEN_GATES.cow.w);
    side('x', PENS.cow.z0, PENS.cow.x0, PENS.cow.x1);

    // Poultry: a fenced run south of the coop, split into ducks and chickens.
    side('z', PENS.duck.x0, PENS.duck.z0, PENS.duck.z1);
    side('z', PENS.duck.x1, PENS.duck.z0, PENS.duck.z1);
    side('z', PENS.chicken.x1, PENS.chicken.z0, PENS.chicken.z1);
    side('x', PENS.duck.z1, PENS.duck.x0, PENS.chicken.x1);
    side('x', PENS.duck.z0, PENS.duck.x0, PENS.duck.x1, 10.2, 1.6);
    side('x', PENS.chicken.z0, PENS.chicken.x0, PENS.chicken.x1, 14.5, 1.6);

    // Field: one gate on its north side, toward the farmyard.
    const fz0 = FIELD.z - FIELD.d / 2;
    const fz1 = FIELD.z + FIELD.d / 2;
    const fx0 = FIELD.x - FIELD.w / 2;
    const fx1 = FIELD.x + FIELD.w / 2;
    side('x', fz0, fx0, fx1, 0, FIELD.gateW);
    side('x', fz1, fx0, fx1);
    side('z', fx0, fz0, fz1);
    side('z', fx1, fz0, fz1);

    this.addStatic(batch);
    this.buildGates();
  }

  /** One swinging leaf, or a pair for the wide barn gate. */
  addGate({ id, axis, x, z, width, swing = 1, double = false, autoCows = false }) {
    const half = width / 2;
    const endA = this.height(axis === 'x' ? x - half : x, axis === 'x' ? z : z - half);
    const endB = this.height(axis === 'x' ? x + half : x, axis === 'x' ? z : z + half);
    const floor = Math.max(endA, endB);
    const top = floor + 1.02;
    const gate = {
      id,
      axis,
      x,
      z,
      width,
      swing,
      autoCows,
      open: false,
      auto: false,
      holdUntil: 0,
      amount: 0,
      box: null,
      hx: axis === 'x' ? half : 0.08,
      hz: axis === 'x' ? 0.08 : half,
      top,
      leaves: [],
    };

    let specs;
    if (double) {
      // The two leaves hinge at opposite ends. A positive gate swing opens
      // east; the leaves need opposite local swings to move the same way.
      const leafSwings = swing > 0 ? [1, -1] : [-1, 1];
      specs = [
        { px: x, pz: z - half, baseYaw: -Math.PI / 2, width: half, leafSwing: leafSwings[0] },
        { px: x, pz: z + half, baseYaw: Math.PI / 2, width: half, leafSwing: leafSwings[1] },
      ];
    } else if (axis === 'x') {
      specs = [{ px: x - half, pz: z, baseYaw: 0, width, leafSwing: swing }];
    } else {
      specs = [{ px: x, pz: z - half, baseYaw: -Math.PI / 2, width, leafSwing: swing }];
    }

    for (const spec of specs) {
      const leafWidth = spec.width - 0.06;
      const parts = [];
      const addPart = (w, h, d, px, py, pz, rz = 0) => {
        const g = new THREE.BoxGeometry(w, h, d);
        place(g, { x: px, y: py, z: pz, rz });
        parts.push(g);
      };
      // Two stiles, three rails and a diagonal brace: a gate, not a wall.
      addPart(0.09, 0.98, 0.09, 0.045, 0.49, 0);
      addPart(0.09, 0.98, 0.09, leafWidth - 0.045, 0.49, 0);
      for (const y of [0.3, 0.6, 0.9]) {
        addPart(leafWidth - 0.1, 0.07, 0.06, leafWidth / 2, y, 0);
      }
      addPart(
        Math.hypot(leafWidth - 0.18, 0.5),
        0.055,
        0.05,
        leafWidth / 2,
        0.6,
        0,
        Math.atan2(0.5, leafWidth - 0.18)
      );
      addPart(0.13, 0.1, 0.08, leafWidth - 0.12, 0.72, 0.06);

      const mesh = new THREE.Mesh(merge(parts), GATE_MAT);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.gate = gate;

      const pivot = new THREE.Group();
      // The farm group already carries the world offset, so gate pivots are
      // placed in farm-local space.
      pivot.position.set(spec.px, floor, spec.pz);
      pivot.rotation.y = spec.baseYaw;
      pivot.add(mesh);
      this.group.add(pivot);
      this.gateLeaves.push(mesh);
      gate.leaves.push({ pivot, baseYaw: spec.baseYaw, swing: spec.leafSwing });
    }

    this.gates.push(gate);
    this.setGate(gate, false);
    return gate;
  }

  buildGates() {
    this.addGate({ id: 'west', axis: 'z', x: PASTURE.x0, z: PASTURE.gateZ, width: PASTURE.gateZW, swing: -1 });
    this.addGate({ id: 'south', axis: 'x', x: PASTURE.gateX, z: PASTURE.z1, width: PASTURE.gateW, swing: 1 });
    this.addGate({
      id: 'barn',
      axis: 'z',
      x: PASTURE.x1,
      z: BARN_GATE.z,
      width: BARN_GATE.w,
      swing: -1,
      double: true,
      autoCows: true,
    });
    this.addGate({ id: 'cow', axis: 'z', x: PENS.cow.x0, z: PEN_GATES.cow.z, width: PEN_GATES.cow.w, swing: 1 });
    this.addGate({ id: 'sheep', axis: 'z', x: PENS.sheep.x1, z: PEN_GATES.sheep.z, width: PEN_GATES.sheep.w, swing: -1 });
    this.addGate({ id: 'horse', axis: 'z', x: PENS.horse.x1, z: PEN_GATES.horse.z, width: PEN_GATES.horse.w, swing: -1 });
    this.addGate({ id: 'pig', axis: 'z', x: PENS.pig.x0, z: PEN_GATES.pig.z, width: PEN_GATES.pig.w, swing: 1 });
    this.addGate({ id: 'field', axis: 'x', x: 0, z: FIELD.z - FIELD.d / 2, width: FIELD.gateW, swing: 1 });
    this.addGate({ id: 'duck', axis: 'x', x: 10.2, z: PENS.duck.z0, width: 1.6, swing: 1 });
    this.addGate({ id: 'chicken', axis: 'x', x: 14.5, z: PENS.chicken.z0, width: 1.6, swing: -1 });
  }

  setGate(gate, open, auto = false) {
    gate.open = open;
    gate.auto = auto;
    if (open) {
      if (gate.box) this.collision.removeBox(gate.box);
      gate.box = null;
    } else if (!gate.box) {
      gate.box = this.collision.addBox(
        this.data.x + gate.x,
        this.data.z + gate.z,
        gate.hx,
        gate.hz,
        'farm-gate',
        false,
        gate.top
      );
    }
  }

  toggleGate(gate) {
    this.setGate(gate, !gate.open, false);
    gate.holdUntil = this.time + 3;
    return gate.open;
  }

  /** Clicks a gate leaf eats; the rest go to the lanterns and targeting. */
  handleClicks(clicks, camera) {
    if (!this.gateLeaves.length || !clicks.length) return clicks;
    const rest = [];
    for (const click of clicks) {
      this._gateNdc.set(click.nx, click.ny);
      this._gateRay.setFromCamera(this._gateNdc, camera);
      this._gateRay.far = CONFIG.farm.gateRange;
      const hit = this._gateRay.intersectObjects(this.gateLeaves, false)[0];
      if (!hit || !hit.object.userData.gate) {
        rest.push(click);
        continue;
      }
      this.toggleGate(hit.object.userData.gate);
    }
    return rest;
  }

  /** The farmer opens the gates he walks through; cows open the barn gate. */
  updateGates(dt) {
    const cows =
      this.animalGroups?.find((g) => g.kind === 'cow')?.animals.filter(
        (a) => a.barnMode === 'enter' || a.barnMode === 'exit' || a.barnMode === 'inside'
      ) ?? [];
    for (const gate of this.gates) {
      const gx = this.data.x + gate.x;
      const gz = this.data.z + gate.z;
      let near = false;
      if (this.farmer) {
        const dx = this.farmer.position.x - gx;
        const dz = this.farmer.position.z - gz;
        if (dx * dx + dz * dz < 3.4 * 3.4) near = true;
      }
      if (!near && gate.autoCows) {
        for (const cow of cows) {
          const dx = this.data.x + cow.x - gx;
          const dz = this.data.z + cow.z - gz;
          if (dx * dx + dz * dz < 4.6 * 4.6) {
            near = true;
            break;
          }
        }
      }
      if (this.time >= gate.holdUntil) {
        if (near && !gate.open) this.setGate(gate, true, true);
        else if (!near && gate.open && gate.auto) this.setGate(gate, false, true);
      }
      const target = gate.open ? 1 : 0;
      gate.amount += (target - gate.amount) * (1 - Math.exp(-7 * dt));
      for (const leaf of gate.leaves) {
        leaf.pivot.rotation.y =
          leaf.baseYaw + leaf.swing * (Math.PI / 2 - 0.1) * gate.amount;
      }
    }
  }

  buildFieldSoil() {
    const { x, z, w, d } = FIELD;
    const nx = 12;
    const nz = 8;
    const rng = makeRng(this.seed + 51);
    const base = new THREE.Color('#6d5439');
    const color = new THREE.Color();
    const positions = [];
    const colors = [];
    const point = (ix, iz) => {
      const lx = x - w / 2 + (w * ix) / nx;
      const lz = z - d / 2 + (d * iz) / nz;
      return [lx, this.height(lx, lz) + 0.055, lz];
    };
    const tri = (a, b, c) => {
      const shade = 0.92 + rng() * 0.16;
      color.copy(base).multiplyScalar(shade);
      for (const p of [a, b, c]) {
        positions.push(p[0], p[1], p[2]);
        colors.push(color.r, color.g, color.b);
      }
    };
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const p00 = point(ix, iz);
        const p10 = point(ix + 1, iz);
        const p01 = point(ix, iz + 1);
        const p11 = point(ix + 1, iz + 1);
        tri(p00, p01, p11);
        tri(p00, p11, p10);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const soil = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    );
    soil.receiveShadow = true;
    this.group.add(soil);

    // Snow sheet: the same soil grid lifted a few centimetres, faded in as snow
    // settles. Furrow ridges still poke through it for a ploughed-under look.
    const snowGeo = geo.clone();
    const snowPos = snowGeo.attributes.position;
    for (let i = 0; i < snowPos.count; i++) snowPos.setY(i, snowPos.getY(i) + 0.032);
    snowPos.needsUpdate = true;
    this.soilSnowMat = new THREE.MeshLambertMaterial({
      color: '#e6edf4',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const snowSheet = new THREE.Mesh(snowGeo, this.soilSnowMat);
    snowSheet.receiveShadow = true;
    snowSheet.renderOrder = 1;
    snowSheet.visible = false;
    this.soilSnow = snowSheet;
    this.group.add(snowSheet);

    const rows = this.fieldSettings.rows;
    const furrows = new Batch(this.seed + 52);
    for (let i = 0; i < rows; i++) {
      const lz = z - d / 2 + 1.1 + (i * (d - 2.2)) / Math.max(1, rows - 1);
      furrows.add(w - 1.2, 0.05, 0.28, '#503c28', x, this.height(x, lz) + 0.1, lz);
    }
    this.addStatic(furrows, false);
  }

  buildCrops() {
    const { x, z, w, d } = FIELD;
    const rows = this.fieldSettings.rows;
    const cols = this.fieldSettings.cols;
    const rng = makeRng(this.seed + 61);
    this.cropSpots = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lx = x - w / 2 + 1.0 + (c * (w - 2.0)) / Math.max(1, cols - 1);
        const lz = z - d / 2 + 1.35 + (r * (d - 2.7)) / Math.max(1, rows - 1);
        this.cropSpots.push({
          x: lx,
          y: this.height(lx, lz) + 0.08,
          z: lz,
          yaw: rng() * TAU,
          scale: 0.85 + rng() * 0.25,
        });
      }
    }
    this.crops = new THREE.InstancedMesh(cropGeometry(), ANIMAL_MAT, this.cropSpots.length);
    this.crops.name = `farm-crops:${this.data.id}`;
    this.crops.frustumCulled = false;
    this.crops.castShadow = true;
    this.crops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.crops);
  }

  buildClothesLine() {
    const b = new Batch(this.seed + 71);
    const y0 = this.height(LINE.x0, LINE.z);
    const y1 = this.height(LINE.x1, LINE.z);
    for (const [x, y] of [
      [LINE.x0, y0],
      [LINE.x1, y1],
    ]) {
      b.cyl(0.06, 0.085, 2.3, 5, '#6e5137', x, y + 1.15, LINE.z);
    }
    b.add(LINE.x1 - LINE.x0, 0.025, 0.025, '#b9a98a', (LINE.x0 + LINE.x1) / 2, (y0 + y1) / 2 + 2.2, LINE.z);
    b.add(0.46, 0.3, 0.34, '#9a8055', LINE.x0 + 0.8, y0 + 0.2, LINE.z + 0.35);
    this.addStatic(b, false);

    this.clothes = [];
    const colors = ['#c9d4d6', '#b8c7a0', '#d8c7a6', '#b7a4bd', '#cfd8b0'];
    for (let i = 0; i < 5; i++) {
      const lx = LINE.x0 + 1.15 + i * 1.02;
      const y = this.height(lx, LINE.z) + 1.82;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.7, 0.03),
        new THREE.MeshLambertMaterial({ color: colors[i] })
      );
      mesh.position.set(lx, y, LINE.z);
      this.group.add(mesh);
      this.clothes.push({ mesh, phase: i * 1.37 });
    }
  }

  buildProps() {
    const b = new Batch(this.seed + 81);
    // Water trough in the cow pen.
    const ty = this.height(4.3, -4.2);
    b.add(3.0, 0.5, 0.85, '#6b5138', 4.3, ty + 0.25, -4.2);
    b.add(2.8, 0.12, 0.65, '#3f5460', 4.3, ty + 0.47, -4.2);
    b.add(0.5, 0.25, 0.5, '#7a5a3c', 2.9, ty + 0.13, -4.2);
    b.add(0.5, 0.25, 0.5, '#7a5a3c', 5.7, ty + 0.13, -4.2);
    // Hay bales by the barn.
    for (let i = 0; i < 3; i++) {
      const hx = 8.4;
      const hz = 1.4 + i * 1.1;
      b.cyl(0.55, 0.55, 1.0, 7, '#c4a25a', hx, this.height(hx, hz) + 0.55, hz, {
        rz: Math.PI / 2,
        ry: 0.1,
      });
    }
    // Milk pail at the barn door.
    b.cyl(0.18, 0.14, 0.34, 7, '#9a9d92', 5.4, this.height(5.4, -5.2) + 0.17, -5.2);
    // A bench by the house door.
    b.add(1.5, 0.1, 0.42, '#7a5a3c', -9.4, this.height(-9.4, -4.1) + 0.48, -4.1);
    for (const sx of [-1, 1]) b.add(0.14, 0.45, 0.36, '#5c4128', -9.4 + sx * 0.55, this.height(-9.4, -4.1) + 0.24, -4.1);
    this.addStatic(b);
  }

  buildSign() {
    const { x, z } = SIGN;
    const y = this.height(x, z);
    const b = new Batch(this.seed + 91);
    for (const zz of [-0.95, 0.95]) {
      b.cyl(0.08, 0.1, 2.1, 5, '#6b4d33', x, y + 1.05, z + zz);
    }
    b.add(0.12, 0.9, 2.3, '#4a3626', x + 0.02, y + 1.65, z);
    this.addStatic(b, false);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#4a3626';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#2e2318';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 500, 148);
    ctx.fillStyle = '#eadcb8';
    ctx.font = 'bold 52px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((this.data.name ?? 'FARM').toUpperCase(), 256, 72);
    ctx.font = '24px Georgia, serif';
    ctx.fillStyle = '#c4b48c';
    ctx.fillText('FARMSTEAD', 256, 122);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 0.78),
      new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide })
    );
    board.position.set(x - 0.07, y + 1.65, z);
    board.rotation.y = -Math.PI / 2;
    this.group.add(board);
  }

  /* ---- Stock ----------------------------------------------------------- */
  buildAnimals() {
    const rng = this._rng;
    const dairy = { x0: 3.4, x1: 5.2, z0: -5.8, z1: -4.7 };
    const pens = {
      cow: { x0: 1.7, x1: 6.0, z0: -7.6, z1: 1.6 },
      horse: { x0: -7.5, x1: -1.7, z0: -16.5, z1: -10.4 },
      sheep: { x0: -7.5, x1: -1.7, z0: -7.6, z1: 1.6 },
      pig: { x0: 1.7, x1: 6.0, z0: -16.5, z1: -10.4 },
      duck: { x0: 9.2, x1: 12.3, z0: 4.9, z1: 7.3 },
      chicken: { x0: 13.1, x1: 16.0, z0: 4.9, z1: 7.3 },
    };
    const groups = [];

    const addGroup = (kind, count, bounds) => {
      if (!count) return;
      const mesh = new THREE.InstancedMesh(animalGeometry(kind), ANIMAL_MAT, count);
      mesh.name = `farm-${kind}:${this.data.id}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      const animals = [];
      for (let i = 0; i < count; i++) {
        const isDairy = kind === 'cow' && i === 0;
        const b = isDairy ? dairy : bounds;
        const x = rngRange(rng, b.x0, b.x1);
        const z = rngRange(rng, b.z0, b.z1);
        const animal = {
          x,
          z,
          tx: x,
          tz: z,
          yaw: rng() * TAU,
          timer: rngRange(rng, 1, 6),
          scale: rngRange(rng, 0.92, 1.08),
          phase: rng() * TAU,
          speed: 0,
          homeBounds: b,
          barnMode: null,
          barnTimer: 0,
          path: null,
          pathIndex: 0,
        };
        if (kind === 'cow' && !isDairy) {
          animal.barnMode = 'pen';
          animal.barnTimer = rngRange(rng, 7, 20);
        }
        animals.push(animal);
      }
      groups.push({ kind, mesh, animals, bounds });
    };

    addGroup('cow', this.animals.cows, pens.cow);
    addGroup('horse', this.animals.horses, pens.horse);
    addGroup('sheep', this.animals.sheep, pens.sheep);
    addGroup('pig', this.animals.pigs, pens.pig);
    addGroup('chicken', this.animals.chickens, pens.chicken);
    addGroup('duck', this.animals.ducks, pens.duck);
    this.animalGroups = groups;
  }

  /** Random wander inside one rectangular pen. */
  wanderAnimal(a, bounds, dt, info) {
    a.timer -= dt;
    const dx = a.tx - a.x;
    const dz = a.tz - a.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.2) {
      a.speed = 0;
      if (a.timer <= 0) {
        a.timer = rngRange(this._rng, 2.5, 7.5);
        a.tx = rngRange(this._rng, bounds.x0, bounds.x1);
        a.tz = rngRange(this._rng, bounds.z0, bounds.z1);
      }
    } else {
      const step = Math.min(info.speed * dt, dist);
      a.x += (dx / dist) * step;
      a.z += (dz / dist) * step;
      a.yaw = angleDamp(a.yaw, Math.atan2(dx, dz), info.turn, dt);
      a.speed = info.speed;
    }
  }

  /** Move to one waypoint. True when the animal arrives. */
  stepAnimal(a, p, speed, dt, info) {
    const dx = p.x - a.x;
    const dz = p.z - a.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.18) {
      a.speed = 0;
      return true;
    }
    const step = Math.min(speed * dt, dist);
    a.x += (dx / dist) * step;
    a.z += (dz / dist) * step;
    a.yaw = angleDamp(a.yaw, Math.atan2(dx, dz), info.turn, dt);
    a.speed = speed;
    return dist - step <= 0.18;
  }

  cowBarnRoom() {
    const cows = this.animalGroups.find((g) => g.kind === 'cow')?.animals ?? [];
    const inside = cows.filter((c) => c.barnMode === 'enter' || c.barnMode === 'inside').length;
    return inside < Math.max(1, Math.floor(cows.length / 2));
  }

  updateCow(a, dt, info) {
    if (!a.barnMode) {
      this.wanderAnimal(a, a.homeBounds, dt, info);
      return;
    }

    if (a.barnMode === 'pen') {
      this.wanderAnimal(a, a.homeBounds, dt, info);
      a.barnTimer -= dt;
      if (a.barnTimer <= 0 && this.cowBarnRoom()) {
        a.barnMode = 'enter';
        a.path = [
          { x: 6.1, z: -5 },
          { x: 7.6, z: -5 },
          { x: 8.8, z: -5 },
          {
            x: rngRange(this._rng, BARN_COWS.x0, BARN_COWS.x1),
            z: rngRange(this._rng, BARN_COWS.z0, BARN_COWS.z1),
          },
        ];
        a.pathIndex = 0;
        a.speed = 0;
      }
      return;
    }

    if (a.barnMode === 'inside') {
      this.wanderAnimal(a, BARN_COWS, dt, info);
      a.barnTimer -= dt;
      if (a.barnTimer <= 0) {
        a.barnMode = 'exit';
        a.path = [
          { x: 8.6, z: -5 },
          { x: 7.6, z: -5 },
          { x: 6.1, z: -5 },
          {
            x: rngRange(this._rng, a.homeBounds.x0, a.homeBounds.x1),
            z: rngRange(this._rng, a.homeBounds.z0, a.homeBounds.z1),
          },
        ];
        a.pathIndex = 0;
        a.speed = 0;
      }
      return;
    }

    const p = a.path[a.pathIndex];
    if (!p) return;
    if (this.stepAnimal(a, p, info.speed * 1.35, dt, info)) {
      a.pathIndex += 1;
      if (a.pathIndex >= a.path.length) {
        if (a.barnMode === 'enter') {
          a.barnMode = 'inside';
          a.barnTimer = rngRange(this._rng, 14, 28);
        } else {
          a.barnMode = 'pen';
          a.barnTimer = rngRange(this._rng, 20, 42);
        }
        a.timer = 0;
        a.tx = a.x;
        a.tz = a.z;
      }
    }
  }

  updateAnimals(dt) {
    const dummy = this._dummy;
    for (const group of this.animalGroups) {
      const info = ANIMAL_INFO[group.kind];
      for (let ai = 0; ai < group.animals.length; ai++) {
        const a = group.animals[ai];
        if (group.kind === 'cow') this.updateCow(a, dt, info);
        else this.wanderAnimal(a, group.bounds, dt, info);
        const bob = a.speed > 0 ? Math.sin(this.time * 8 + a.phase) * info.bob : 0;
        const floor = group.kind === 'cow' && a.x > 7.0 ? this.barnFloor : this.height(a.x, a.z);
        dummy.position.set(a.x, floor + bob, a.z);
        dummy.rotation.set(0, a.yaw, 0);
        dummy.scale.setScalar(a.scale);
        dummy.updateMatrix();
        group.mesh.setMatrixAt(ai, dummy.matrix);
      }
      group.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  buildEggs() {
    const geo = new THREE.IcosahedronGeometry(0.075, 0);
    const mat = new THREE.MeshLambertMaterial({ color: '#e9e3cf' });
    this.eggs = new THREE.InstancedMesh(geo, mat, F.eggCap);
    this.eggs.name = `farm-eggs:${this.data.id}`;
    this.eggs.frustumCulled = false;
    this.group.add(this.eggs);
    this.eggSpots = [];
    const shelfX = COOP.x - COOP.w / 2 - 0.62;
    for (let i = 0; i < F.eggCap; i++) {
      this.eggSpots.push({
        x: shelfX,
        y: this.coopFloor + 0.66,
        z: COOP.z - 0.6 + (i % 4) * 0.4 + Math.floor(i / 4) * 0.22,
      });
    }
  }

  updateEggs() {
    const dummy = this._dummy;
    const n = Math.min(F.eggCap, this.eggWaiting);
    for (let i = 0; i < F.eggCap; i++) {
      const spot = this.eggSpots[i];
      if (i < n) {
        dummy.position.set(spot.x, spot.y, spot.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.setScalar(1);
      } else {
        dummy.scale.setScalar(0);
      }
      dummy.updateMatrix();
      this.eggs.setMatrixAt(i, dummy.matrix);
    }
    this.eggs.instanceMatrix.needsUpdate = true;
  }

  /* ---- The people ------------------------------------------------------ */
  buildHands() {
    this.farmer = new FarmHand({
      variant: 0,
      world: this.world,
      parent: this.parent,
      home: this.toWorld(N.home),
    });
    this.wife = new FarmHand({
      variant: 2,
      female: true,
      world: this.world,
      parent: this.parent,
      home: this.toWorld(N.home),
    });

    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.085, 0.2, 6),
      new THREE.MeshLambertMaterial({ color: '#8d9086' })
    );
    bucket.position.set(0.3, 0.55, 0.16);
    bucket.visible = false;
    this.farmer.model.group.add(bucket);
    this.farmer.accessory = bucket;

    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.13, 0.18, 6),
      new THREE.MeshLambertMaterial({ color: '#b49a6a' })
    );
    basket.position.set(0.3, 0.5, 0.16);
    basket.visible = false;
    this.wife.model.group.add(basket);
    this.wife.accessory = basket;
  }

  updateShift(hand, dt, onShift) {
    if (!onShift) {
      if (hand.state === 'home') return true;
      if (hand.state !== 'toHome') {
        hand.state = 'toHome';
        hand.taskState = 'idle';
        hand.task = null;
        hand.accessoryWanted = false;
        hand.setPath(this.worldPath(this.homeRoute(hand)));
        hand.model.group.visible = true;
      }
      const done = hand.walkPath(dt);
      hand.animate(dt);
      if (done) {
        hand.state = 'home';
        hand.model.group.visible = false;
      }
      return true;
    }
    if (hand.state === 'toHome') hand.state = 'idle';
    if (hand.state === 'home') {
      const home = this.toWorld(N.home);
      hand.position.set(home.x, this.world.heightAt(home.x, home.z), home.z);
      hand.yaw = Math.PI / 2;
      hand.state = 'idle';
      hand.taskState = 'idle';
      hand.timer = 0.6;
      hand.model.group.visible = true;
      hand.animate(dt);
    }
    return false;
  }

  homeRoute(hand) {
    const loc = this.localOf(hand.position);
    const inPasture =
      loc.x > PASTURE.x0 && loc.x < PASTURE.x1 && loc.z > PASTURE.z0 && loc.z < PASTURE.z1;
    const inCowPen =
      loc.x > PENS.cow.x0 &&
      loc.x < PENS.cow.x1 &&
      loc.z > PENS.cow.z0 &&
      loc.z < PENS.cow.z1;
    const inField =
      Math.abs(loc.x - FIELD.x) < FIELD.w / 2 &&
      loc.z > FIELD.z - FIELD.d / 2 &&
      loc.z < FIELD.z + FIELD.d / 2;
    const pts = [];
    if (inField) pts.push(N.fieldIn, N.fieldOut, N.southHouse);
    else if (inCowPen) pts.push(N.cowGateIn, N.laneCow, N.laneMid, N.westIn, N.westOut);
    else if (inPasture) pts.push(N.laneMid, N.westIn, N.westOut);
    else if (loc.x > PASTURE.x0) pts.push(N.southHouse);
    pts.push(N.home);
    return pts;
  }

  farmerRoute(task) {
    const loc = this.localOf(this.farmer.position);
    const inPasture =
      loc.x > PASTURE.x0 && loc.x < PASTURE.x1 && loc.z > PASTURE.z0 && loc.z < PASTURE.z1;
    const inCowPen =
      loc.x > PENS.cow.x0 &&
      loc.x < PENS.cow.x1 &&
      loc.z > PENS.cow.z0 &&
      loc.z < PENS.cow.z1;
    const inField =
      Math.abs(loc.x - FIELD.x) < FIELD.w / 2 &&
      loc.z > FIELD.z - FIELD.d / 2 &&
      loc.z < FIELD.z + FIELD.d / 2;
    const pts = [];
    if (task === 'milk' || task === 'feed') {
      if (inField) pts.push(N.fieldIn, N.fieldOut, N.southOut, N.southIn, N.laneMid);
      else if (!inPasture) pts.push(N.westOut, N.westIn, N.laneMid);
      else if (!inCowPen) pts.push(N.laneMid);
      if (!inCowPen) pts.push(N.laneCow, N.cowGateIn);
      pts.push(task === 'milk' ? N.milk : N.feed);
    } else {
      if (inCowPen) pts.push(N.cowGateIn, N.laneCow, N.laneMid, N.southIn, N.southOut, N.fieldOut, N.fieldIn);
      else if (inPasture) pts.push(N.laneMid, N.southIn, N.southOut, N.fieldOut, N.fieldIn);
      else if (!inField) pts.push(N.southHouse, N.fieldOut, N.fieldIn);
      pts.push(N.field);
    }
    return pts;
  }

  wifeRoute(task) {
    const loc = this.localOf(this.wife.position);
    const pts = [];
    if (task === 'eggs') {
      if (!(loc.x < -10 && loc.z > 1)) pts.push(N.southHouse);
      pts.push(N.egg);
    } else {
      if (loc.x < -8 && loc.z < 1) pts.push(N.southHouse);
      pts.push(N.line);
    }
    return pts;
  }

  updateFarmer(dt, onShift) {
    const h = this.farmer;
    if (this.updateShift(h, dt, onShift)) return;

    if (h.taskState === 'idle') {
      h.timer -= dt;
      if (h.timer > 0) {
        h.animate(dt);
        return;
      }
      this.startFarmerTask(h);
      h.animate(dt);
      return;
    }

    if (h.taskState === 'walk') {
      if (h.walkPath(dt)) {
        h.taskState = 'work';
        h.timer = h.duration;
        h.chop = 0;
      }
      h.animate(dt);
      return;
    }

    const face = h.task === 'milk' ? N.milkFace : h.task === 'feed' ? N.feedFace : { x: 0, z: 13 };
    h.faceTo(this.data.x + face.x, this.data.z + face.z, dt);
    h.timer -= dt;
    if (h.task === 'field') h.chop = (h.chop + dt * 0.8) % 1;
    h.animate(dt, h.task === 'field' ? h.chop : null);
    if (h.timer <= 0) this.finishFarmerTask(h);
  }

  startFarmerTask(h) {
    const order = ['milk', 'feed', 'field'];
    for (let n = 0; n < order.length; n++) {
      const task = order[(h.cycle + n) % order.length];
      if (task === 'milk' && this.milkReady < this.milkEvery) continue;
      if (task === 'feed' && this.feedCooldown > 0) continue;
      if (task === 'field' && (this.season.snow > 0.38 || ![0, 1, 4].includes(this.field.stage))) continue;
      h.task = task;
      h.cycle = (h.cycle + n + 1) % order.length;
      h.taskState = 'walk';
      h.setPath(this.worldPath(this.farmerRoute(task)));
      h.duration =
        task === 'field'
          ? this.field.stage === 0
            ? F.work.plow
            : this.field.stage === 1
              ? F.work.sow
              : F.work.harvest
          : F.work[task];
      h.accessoryWanted = task === 'milk';
      return;
    }
    h.timer = 1.3;
    h.taskState = 'idle';
  }

  finishFarmerTask(h) {
    if (h.task === 'milk') {
      this.stores.milk += F.milkAmount;
      this.milkReady = 0;
    } else if (h.task === 'feed') {
      this.feedCooldown = F.feedCooldown;
    } else if (h.task === 'field') {
      if (this.field.stage === 0) this.field.stage = 1;
      else if (this.field.stage === 1) {
        this.field.stage = 2;
        this.field.timer = 0;
      } else if (this.field.stage === 4) {
        this.stores.harvest += this.fieldSettings.yield;
        this.field.stage = 5;
        this.field.timer = 0;
      }
      this.updateCrops();
    }
    h.task = null;
    h.taskState = 'idle';
    h.timer = F.idle;
    h.accessoryWanted = false;
  }

  updateWife(dt, onShift) {
    const h = this.wife;
    if (this.updateShift(h, dt, onShift)) return;

    if (h.taskState === 'idle') {
      h.timer -= dt;
      if (h.timer > 0) {
        h.animate(dt);
        return;
      }
      this.startWifeTask(h);
      h.animate(dt);
      return;
    }

    if (h.taskState === 'walk') {
      if (h.walkPath(dt)) {
        h.taskState = 'work';
        h.timer = h.duration;
      }
      h.animate(dt);
      return;
    }

    const face = h.task === 'eggs' ? { x: N.egg.x + 1, z: N.egg.z } : { x: N.line.x, z: N.line.z };
    h.faceTo(this.data.x + face.x, this.data.z + face.z, dt);
    h.timer -= dt;
    h.animate(dt);
    if (h.timer <= 0) this.finishWifeTask(h);
  }

  startWifeTask(h) {
    if (this.eggWaiting >= this.eggCollectAt) {
      h.task = 'eggs';
      h.taskState = 'walk';
      h.setPath(this.worldPath(this.wifeRoute('eggs')));
      h.duration = F.work.eggs;
      h.accessoryWanted = true;
      return;
    }
    if (this.laundryTimer >= this.laundryEvery) {
      h.task = 'laundry';
      h.taskState = 'walk';
      h.setPath(this.worldPath(this.wifeRoute('laundry')));
      h.duration = F.work.laundry;
      h.accessoryWanted = true;
      return;
    }
    h.timer = 1.5;
    h.taskState = 'idle';
  }

  finishWifeTask(h) {
    if (h.task === 'eggs') {
      this.stores.eggs += this.eggWaiting;
      this.eggWaiting = 0;
      this.eggTimer = 0;
      this.updateEggs();
    } else if (h.task === 'laundry') {
      this.laundryTimer = 0;
    }
    h.task = null;
    h.taskState = 'idle';
    h.timer = F.idle;
    h.accessoryWanted = false;
  }

  /* ---- Field cycle ----------------------------------------------------- */
  /**
   * Refresh the farm's seasonal look and growth rate. Called with the blended
   * season state from World.applySeason: snow cover buries the field and stops
   * growth, fall turns seedlings gold, early winter tints the stubble.
   */
  applySeason(season) {
    const s = this.season;
    s.snow = clamp(season.snowCover ?? 0, 0, 1);
    s.winter = clamp(season.weights?.winter ?? 0, 0, 1);
    s.fall = clamp(season.weights?.fall ?? 0, 0, 1);
    const w = clamp((s.winter - 0.3) / 0.5, 0, 1);
    s.growth = 1 - w * w * (3 - 2 * w);
    const so = clamp((s.snow - 0.2) / 0.55, 0, 1);
    s.snowOpacity = so * so * (3 - 2 * so) * 0.96;
    if (this.soilSnowMat) {
      this.soilSnowMat.opacity = s.snowOpacity;
      this.soilSnow.visible = s.snowOpacity > 0.01;
    }
    this.updateCrops();
  }

  growField(dt) {
    const step = dt * this.season.growth;
    if (step <= 0) return;
    if (this.field.stage === 2) {
      this.field.timer += step;
      if (this.field.timer >= this.fieldSettings.sprout) {
        this.field.stage = 3;
        this.field.timer = 0;
        this.updateCrops();
      }
    } else if (this.field.stage === 3) {
      this.field.timer += step;
      if (this.field.timer >= this.fieldSettings.grow) {
        this.field.stage = 4;
        this.field.timer = 0;
        this.updateCrops();
      }
    } else if (this.field.stage === 5) {
      this.field.timer += step;
      if (this.field.timer >= this.fieldSettings.stubble) {
        this.field.stage = 0;
        this.field.timer = 0;
        this.updateCrops();
      }
    }
  }

  updateCrops() {
    const stage = this.field.stage;
    const s = this.season ?? { snow: 0, fall: 0, winter: 0 };
    const scale = stage === 2 ? 0.32 : stage === 3 ? 0.7 : stage === 4 ? 1 : stage === 5 ? 0.16 : 0;
    // Deep snow buries the crop: the field reads as a snowed-in fallow plot.
    this.crops.visible = scale > 0 && s.snow < 0.38;
    if (!this.crops.visible) return;
    const color = new THREE.Color(
      stage === 4 ? this.data.cropColor ?? '#d9bd63' : stage === 5 ? '#a88d5c' : '#6f9440'
    );
    if (stage <= 3) color.lerp(new THREE.Color('#d6bd6a'), s.fall * 0.55);
    if (s.winter > 0.35) color.lerp(new THREE.Color('#b5a17b'), ((s.winter - 0.35) / 0.65) * 0.5);
    const dummy = this._dummy;
    for (let i = 0; i < this.cropSpots.length; i++) {
      const c = this.cropSpots[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.setScalar(scale * c.scale);
      dummy.updateMatrix();
      this.crops.setMatrixAt(i, dummy.matrix);
      this.crops.setColorAt(i, color);
    }
    this.crops.instanceMatrix.needsUpdate = true;
    if (this.crops.instanceColor) this.crops.instanceColor.needsUpdate = true;
  }

  /* ---- Frame ----------------------------------------------------------- */
  setNight(night) {
    const level = 0.3 + 0.7 * clamp(night, 0, 1);
    if (Math.abs(level - this._glowLevel) < 0.002) return;
    this._glowLevel = level;
    this.houseGlowMat.color.setScalar(level);
  }

  update(dt, focus, hour, night) {
    this.time += dt;
    this.setNight(night ?? 0);
    const onShift = hour === null || hour === undefined ? true : hour >= F.shift.start && hour < F.shift.end;

    this.growField(dt);
    if (onShift) {
      this.milkReady = Math.min(this.milkEvery, this.milkReady + dt);
      this.eggTimer += dt;
      if (this.eggTimer >= this.eggEvery) {
        this.eggTimer -= this.eggEvery;
        if (this.eggWaiting < F.eggCap) {
          this.eggWaiting += 1;
          this.updateEggs();
        }
      }
      this.laundryTimer += dt;
      this.feedCooldown = Math.max(0, this.feedCooldown - dt);
    }

    this.updateFarmer(dt, onShift);
    this.updateWife(dt, onShift);
    this.updateGates(dt);
    this.updateAnimals(dt);

    for (const cloth of this.clothes) {
      cloth.mesh.rotation.z = Math.sin(this.time * 1.3 + cloth.phase) * 0.08;
    }
  }

  get status() {
    return {
      name: this.data.name,
      field: this.field.stage,
      fieldTimer: +this.field.timer.toFixed(1),
      season: {
        snow: +this.season.snow.toFixed(3),
        winter: +this.season.winter.toFixed(3),
        growth: +this.season.growth.toFixed(3),
        cropVisible: this.crops?.visible ?? false,
      },
      stores: { ...this.stores },
      milkReady: +this.milkReady.toFixed(1),
      eggsWaiting: this.eggWaiting,
      laundry: +this.laundryTimer.toFixed(1),
      farmer: { state: this.farmer.taskState, task: this.farmer.task },
      wife: { state: this.wife.taskState, task: this.wife.task },
      gates: this.gates.map((g) => `${g.id}:${g.open ? 'open' : 'closed'}`),
      animals: this.animalGroups.map((g) => `${g.kind}:${g.animals.length}`),
      cowsInside: (this.animalGroups.find((g) => g.kind === 'cow')?.animals ?? []).filter(
        (a) => a.barnMode === 'inside' || a.barnMode === 'enter'
      ).length,
    };
  }
}
