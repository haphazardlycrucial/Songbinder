/**
 * Camp — the logging camp as a place: the mill, the stacks, the tents and the
 * ring of standing timber the crew is allowed to cut.
 *
 * It owns the objects and their states (standing / falling / stump / growing)
 * and the piles' counts, but no behaviour: Workers decides who cuts what and
 * when the mill runs. Everything here is either merged into one mesh or an
 * instanced stack, so the whole camp is a dozen draw calls.
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { clamp, makeRng, rngRange, TAU } from '../core/MathUtils.js';
import { CONFIG } from '../core/Config.js';

const WOOD = '#6b4f34';
const WOOD_DARK = '#54402b';
const WOOD_LIGHT = '#8a6a44';
const CANVAS = '#94865f';
const CANVAS_DARK = '#7d7252';
const IRON = '#8f9390';
const STUMP = '#7a5f3f';
const LOG_COL = '#8a6238';

function baked(rng, parts) {
  return merge(
    parts.map(({ geo, color, ...t }) => {
      const g = paint(flatten(geo), color, rng, 0.09);
      place(g, t);
      return g;
    })
  );
}

/** A small pine with its base at y=0 — the camp's standing timber. */
function treeGeometry(rng) {
  const parts = [];
  const h = rngRange(rng, 6.2, 7.4);
  const trunkH = h * 0.36;

  const trunk = paint(flatten(new THREE.CylinderGeometry(0.2, 0.36, trunkH, 5)), WOOD_DARK, rng, 0.1);
  place(trunk, { y: trunkH * 0.5 });
  parts.push(trunk);

  const tiers = 3;
  const baseR = rngRange(rng, 1.5, 2.1);
  const foliage = (h - trunkH) * 0.96;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const cone = paint(
      flatten(new THREE.ConeGeometry(baseR * (1 - t * 0.45), (foliage / tiers) * 1.75, 6)),
      t === 0 ? '#33502f' : '#3d5c35',
      rng,
      0.12
    );
    place(cone, {
      y: trunkH + t * foliage * 0.7 + ((foliage / tiers) * 1.75) * 0.5,
      ry: rng() * TAU,
    });
    parts.push(cone);
  }
  return merge(parts);
}

export class Camp {
  constructor(scene, world) {
    this.world = world;
    this.data = world.data.camp;
    this.trees = [];
    this.logs = 0;
    this.planks = 0;
    this.millRunning = false;
    this.millTimer = 0;
    this.millQueue = 0;
    this.pileDirty = true;

    this.group = new THREE.Group();
    this.group.name = 'logging-camp';
    scene.add(this.group);

    const d = this.data;
    this.y0 = world.heightAt(d.x, d.z);

    this.buildStructures();
    this.buildTrees();
    this.buildPiles();
    this.buildMill();
  }

  /* ---- Construction ---------------------------------------------------- */

  buildStructures() {
    const rng = makeRng(this.data.x * 131 + this.data.z * 17);
    const d = this.data;
    const y = this.y0;
    const parts = [];

    const box = (w, h, dep, color, x, yy, z, ry = 0, rx = 0, rz = 0) => {
      parts.push({ geo: new THREE.BoxGeometry(w, h, dep), color, x, y: yy, z, ry, rx, rz });
    };
    const cyl = (rt, rb, h, seg, color, x, yy, z, rx = 0, rz = 0) => {
      parts.push({ geo: new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y: yy, z, rx, rz });
    };

    // ---- Tents ----------------------------------------------------------
    for (const tent of d.tents) {
      const tx = tent.x;
      const tz = tent.z;
      const ty = this.world.heightAt(tx, tz) - 0.05;
      const ry = tent.ry;
      const cos = Math.cos(ry);
      const sin = Math.sin(ry);
      // Two slabs leaning together into a ridge at ~1.3 m.
      for (const side of [-1, 1]) {
        const lx = side * 0.94;
        parts.push({
          geo: new THREE.BoxGeometry(2.3, 0.07, 2.2),
          color: side < 0 ? CANVAS : CANVAS_DARK,
          x: tx + lx * cos,
          y: ty + 0.67,
          z: tz - lx * sin,
          ry,
          rz: -side * 0.62,
        });
      }
      cyl(0.055, 0.055, 2.35, 5, WOOD, tx, ty + 1.32, tz, Math.PI / 2, 0);
      // Canvas back wall, so the tent reads as a tent and not two leaning boards.
      box(2.02, 1.12, 0.06, CANVAS_DARK, tx - Math.sin(ry) * 1.02, ty + 0.56, tz - cos * 1.02, ry);
      // A bedroll inside the mouth, so the tent reads as lived in.
      box(0.7, 0.16, 1.35, '#7a6a4c', tx + Math.sin(ry) * 0.45, ty + 0.1, tz + cos * 0.45, ry);
      // Pegs.
      for (const s of [-1, 1]) {
        cyl(0.03, 0.03, 0.5, 4, WOOD_DARK, tx + s * 1.45 * cos, ty + 0.22, tz - s * 1.45 * sin);
      }
    }

    // ---- Banner ---------------------------------------------------------
    const b = d.banner;
    const by = this.world.heightAt(b.x, b.z) - 0.05;
    cyl(0.06, 0.08, 3.4, 5, WOOD, b.x, by + 1.7, b.z);
    box(1.0, 0.62, 0.03, '#7d3f2e', b.x + 0.5, by + 2.9, b.z);
    box(0.22, 0.62, 0.035, '#5e2d21', b.x + 0.11, by + 2.9, b.z);
    box(0.5, 0.12, 0.05, WOOD_LIGHT, b.x, by + 3.42, b.z);

    // ---- Crates, barrels and a chopping block by the mill ---------------
    const mill = d.mill;
    const my = this.world.heightAt(mill.x, mill.z) - 0.05;
    for (let i = 0; i < 3; i++) {
      const cx = mill.x + 1.85 + (i % 2) * 0.62;
      const cz = mill.z + 0.9 + i * 0.55;
      box(0.55, 0.55, 0.55, i === 1 ? WOOD_DARK : WOOD, cx, my + 0.28, cz, i * 0.3);
    }
    cyl(0.34, 0.34, 0.72, 7, WOOD_DARK, mill.x - 2.0, my + 0.36, mill.z + 1.1);
    cyl(0.03, 0.03, 0.74, 4, IRON, mill.x - 2.0, my + 0.37, mill.z + 1.1);
    cyl(0.42, 0.46, 0.42, 6, STUMP, mill.x - 1.1, my + 0.21, mill.z + 2.1);
    box(0.16, 0.5, 0.16, WOOD_LIGHT, mill.x - 1.3, my + 0.6, mill.z + 2.35, 0.4, 0.3);

    // ---- Pile rails ------------------------------------------------------
    for (const pile of [d.logPile, d.plankPile]) {
      const py = this.world.heightAt(pile.x, pile.z) - 0.04;
      for (const side of [-1, 1]) {
        box(1.75, 0.14, 0.1, WOOD_DARK, pile.x, py + 0.12, pile.z + side * 0.78);
        cyl(0.06, 0.08, 0.5, 4, WOOD, pile.x - 0.7, py + 0.25, pile.z + side * 0.78);
        cyl(0.06, 0.08, 0.5, 4, WOOD, pile.x + 0.7, py + 0.25, pile.z + side * 0.78);
      }
    }

    // ---- Handcart at the trail ------------------------------------------
    // Finished planks leave on it, which is what keeps the mill from stalling.
    const cart = d.cart;
    const cy = this.world.heightAt(cart.x, cart.z) - 0.04;
    box(0.95, 0.1, 1.55, WOOD, cart.x, cy + 0.44, cart.z);
    box(0.95, 0.36, 0.08, WOOD_DARK, cart.x, cy + 0.64, cart.z - 0.74);
    for (const s of [-1, 1]) {
      box(0.06, 0.3, 1.4, WOOD_DARK, cart.x + s * 0.46, cy + 0.55, cart.z);
      for (const z of [0.32, -0.34]) {
        cyl(0.33, 0.33, 0.08, 8, WOOD_DARK, cart.x + s * 0.5, cy + 0.33, cart.z + z, 0, Math.PI / 2);
      }
    }
    for (const s of [-1, 1]) {
      cyl(0.045, 0.045, 1.05, 4, WOOD_DARK, cart.x + s * 0.4, cy + 0.72, cart.z + 1.0, 0.5, 0);
    }

    const mesh = new THREE.Mesh(baked(rng, parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'camp-structures';
    this.group.add(mesh);

    // Solid things the player and workers must walk around.
    for (const tent of d.tents) {
      this.world.collision.addCircle(tent.x, tent.z, 1.35, 'camp-tent');
    }
    this.world.collision.addCircle(d.mill.x, d.mill.z, 1.5, 'camp-mill');
    this.world.collision.addCircle(d.banner.x, d.banner.z, 0.25, 'camp-banner');
    this.world.collision.addCircle(d.mill.x - 2.0, d.mill.z + 1.1, 0.4, 'camp-barrel');
    this.world.collision.addCircle(d.cart.x, d.cart.z, 0.85, 'camp-cart');
  }

  buildTrees() {
    const rng = makeRng(this.data.x * 977 + 41);
    const geos = [treeGeometry(rng), treeGeometry(rng)];
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const stumpGeo = paint(flatten(new THREE.CylinderGeometry(0.3, 0.38, 0.42, 6)), STUMP, rng, 0.12);
    place(stumpGeo, { y: 0.21 });

    for (const spot of this.data.trees) {
      const y = this.world.heightAt(spot.x, spot.z);
      const group = new THREE.Group();
      group.position.set(spot.x, y, spot.z);
      group.rotation.y = rng() * TAU;

      const mesh = new THREE.Mesh(geos[Math.floor(rng() * geos.length)], material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      const stump = new THREE.Mesh(stumpGeo, material);
      stump.castShadow = true;
      stump.receiveShadow = true;
      stump.visible = false;
      group.add(stump);

      this.group.add(group);

      const scale = rngRange(rng, 0.95, 1.12);
      group.scale.setScalar(scale);

      this.trees.push({
        x: spot.x,
        z: spot.z,
        group,
        mesh,
        stump,
        scale,
        state: 'standing',
        fallT: 0,
        fallSign: rng() < 0.5 ? -1 : 1,
        respawnT: 0,
        growT: 0,
        shakeT: 0,
        collider: this.world.collision.addCircle(spot.x, spot.z, 0.42, 'camp-tree'),
      });
    }
  }

  buildPiles() {
    const d = this.data;
    const logGeo = new THREE.CylinderGeometry(0.17, 0.17, 1.5, 6);
    logGeo.rotateZ(Math.PI / 2);
    const logMat = new THREE.MeshLambertMaterial({ color: LOG_COL, flatShading: true });
    this.logMesh = new THREE.InstancedMesh(logGeo, logMat, d.logCap);
    this.logMesh.castShadow = true;
    this.logMesh.receiveShadow = true;
    this.logMesh.position.set(d.logPile.x, this.world.heightAt(d.logPile.x, d.logPile.z), d.logPile.z);
    this.logMesh.count = 0;
    this.group.add(this.logMesh);

    const plankGeo = new THREE.BoxGeometry(1.5, 0.13, 0.34);
    const plankMat = new THREE.MeshLambertMaterial({ color: '#c2a06a', flatShading: true });
    this.plankMesh = new THREE.InstancedMesh(plankGeo, plankMat, d.plankCap);
    this.plankMesh.castShadow = true;
    this.plankMesh.receiveShadow = true;
    this.plankMesh.position.set(d.plankPile.x, this.world.heightAt(d.plankPile.x, d.plankPile.z), d.plankPile.z);
    this.plankMesh.count = 0;
    this.group.add(this.plankMesh);

    this.dummy = new THREE.Object3D();
    this.refreshPiles();
  }

  buildMill() {
    const rng = makeRng(5150);
    const d = this.data;
    const mill = d.mill;
    const y = this.world.heightAt(mill.x, mill.z) - 0.05;
    const parts = [];

    const box = (w, h, dep, color, x, yy, z, rz = 0, rx = 0) => {
      parts.push({ geo: new THREE.BoxGeometry(w, h, dep), color, x, y: yy, z, rz, rx });
    };

    // Posts.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(0.17, 2.3, 0.17, WOOD_DARK, mill.x + sx * 1.15, y + 1.15, mill.z + sz * 0.9);
      }
    }
    // Roof: two slabs.
    for (const side of [-1, 1]) {
      box(1.55, 0.1, 2.35, side < 0 ? WOOD : WOOD_DARK, mill.x + side * 0.6, y + 2.45, mill.z, side * 0.44);
    }
    box(2.2, 0.14, 0.16, WOOD_LIGHT, mill.x, y + 2.95, mill.z);
    // Back wall and bench.
    box(2.35, 2.1, 0.12, WOOD_DARK, mill.x, y + 1.05, mill.z - 0.95);
    box(2.1, 0.16, 1.5, WOOD, mill.x, y + 0.78, mill.z + 0.15);
    for (const sx of [-1, 1]) box(0.14, 0.78, 0.14, WOOD_DARK, mill.x + sx * 0.9, y + 0.39, mill.z + 0.7);
    // Saw guard and a sawdust heap.
    box(0.9, 0.7, 0.14, WOOD_DARK, mill.x + 0.55, y + 1.45, mill.z + 0.42);
    parts.push({
      geo: new THREE.ConeGeometry(0.85, 0.5, 7),
      color: '#b39a6c',
      x: mill.x - 1.6,
      y: y + 0.25,
      z: mill.z + 1.9,
    });

    const mesh = new THREE.Mesh(baked(rng, parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // The blade is separate so it can spin.
    const bladeGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.05, 14);
    bladeGeo.rotateX(Math.PI / 2);
    const blade = new THREE.Mesh(bladeGeo, new THREE.MeshLambertMaterial({ color: '#b9bdbb', flatShading: true }));
    blade.position.set(mill.x + 0.55, y + 1.45, mill.z + 0.52);
    blade.castShadow = true;
    this.group.add(blade);
    this.blade = blade;

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.1, 6),
      new THREE.MeshLambertMaterial({ color: '#6d6f6b', flatShading: true })
    );
    hub.rotation.x = Math.PI / 2;
    hub.position.copy(blade.position);
    hub.position.z += 0.03;
    this.group.add(hub);
    this.bladeHub = hub;
  }

  /* ---- Queries --------------------------------------------------------- */

  /** The nearest unclaimed standing tree; a crew member calls dibs by passing itself. */
  nearestStandingTree(pos, owner = null) {
    let best = null;
    let bestD = Infinity;
    for (const tree of this.trees) {
      if (tree.state !== 'standing') continue;
      if (tree.claimed && tree.claimed !== owner) continue;
      const d = Math.hypot(tree.x - pos.x, tree.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = tree;
      }
    }
    return best;
  }

  /**
   * Where a feller stands to work, just inside the trunk. Tries a fan of
   * angles so a tent or a stack in the way does not make the tree unusable.
   */
  standPoint(tree, offset = 1.35) {
    const base = Math.atan2(this.data.x - tree.x, this.data.z - tree.z);
    for (const off of [0, 0.55, -0.55, 1.05, -1.05, 1.55, -1.55, 2.3, -2.3]) {
      const a = base + off;
      const x = tree.x + Math.sin(a) * offset;
      const z = tree.z + Math.cos(a) * offset;
      if (!this.world.isBlocked(x, z, 0.4)) return { x, z };
    }
    return { x: tree.x + Math.sin(base) * offset, z: tree.z + Math.cos(base) * offset };
  }

  /**
   * Where a hand stands to use a stock. `offset` slides the spot sideways so
   * two men working the same pile don't shoulder each other off it.
   */
  accessPoint(kind, offset = 0) {
    const d = this.data;
    if (kind === 'logs') return { x: d.logPile.x + offset, z: d.logPile.z + 1.55 };
    if (kind === 'planks') return { x: d.plankPile.x + offset, z: d.plankPile.z + 1.55 };
    if (kind === 'cart') return { x: d.cart.x + offset, z: d.cart.z + 1.9 };
    return { x: d.mill.x + offset, z: d.mill.z + 2.05 };
  }

  /* ---- Stocks ---------------------------------------------------------- */

  addLog() {
    if (this.logs >= this.data.logCap) return false;
    this.logs += 1;
    this.pileDirty = true;
    return true;
  }

  takeLog() {
    if (this.logs <= 0) return false;
    this.logs -= 1;
    this.pileDirty = true;
    return true;
  }

  addPlank() {
    if (this.planks >= this.data.plankCap) return false;
    this.planks += 1;
    this.pileDirty = true;
    return true;
  }

  /** Load the finished planks onto the cart. Returns how many left. */
  shipPlanks() {
    const shipped = this.planks;
    this.planks = 0;
    this.pileDirty = true;
    return shipped;
  }

  /**
   * Put a log on the saw. The blade then works through its queue on its own,
   * so a worker can walk away the moment he has fed it.
   */
  feedLog() {
    if (this.millQueue >= CONFIG.workers.millQueueMax) return false;
    this.millQueue += 1;
    if (this.millTimer <= 0) this.millTimer = this.data.millTime;
    return true;
  }

  setMillRunning(on) {
    this.millRunning = on;
  }

  /* ---- Trees ----------------------------------------------------------- */

  hitTree(tree) {
    if (tree.state === 'standing') tree.shakeT = 0.3;
  }

  fellTree(tree) {
    if (tree.state !== 'standing') return;
    tree.state = 'falling';
    tree.fallT = 0;
    tree.shakeT = 0;
    if (tree.collider) {
      this.world.collision.removeCircle(tree.collider);
      tree.collider = null;
    }
  }

  /* ---- Frame ----------------------------------------------------------- */

  update(dt) {
    const step = Math.min(dt, 0.05);

    // The saw works through its queue by itself: feed it an action, not a job.
    if (this.millQueue > 0) {
      this.millTimer -= step;
      if (this.millTimer <= 0) {
        this.millQueue -= 1;
        this.addPlank();
        this.millTimer = this.millQueue > 0 ? this.data.millTime : 0;
      }
    }
    this.millRunning = this.millQueue > 0;

    if (this.millRunning) {
      this.blade.rotation.z += step * 9;
      this.bladeHub.rotation.z += step * 9;
    }

    for (const tree of this.trees) {
      switch (tree.state) {
        case 'standing': {
          if (tree.shakeT > 0) {
            tree.shakeT = Math.max(0, tree.shakeT - step);
            tree.group.rotation.z = Math.sin(tree.shakeT * 55) * 0.035 * (tree.shakeT / 0.3);
          } else {
            tree.group.rotation.z = 0;
          }
          break;
        }
        case 'falling': {
          tree.fallT += step;
          const k = clamp(tree.fallT / 0.9, 0, 1);
          tree.group.rotation.z = tree.fallSign * 1.45 * k * k;
          if (k >= 1) {
            tree.group.visible = false;
            tree.group.rotation.z = 0;
            tree.stump.visible = true;
            tree.state = 'stump';
            tree.respawnT = this.data.respawn * (0.85 + Math.random() * 0.35);
          }
          break;
        }
        case 'stump': {
          tree.respawnT -= step;
          if (tree.respawnT <= 0) {
            tree.state = 'growing';
            tree.growT = 0;
            tree.group.visible = true;
            tree.group.scale.setScalar(0.04);
          }
          break;
        }
        case 'growing': {
          tree.growT += step;
          const k = clamp(tree.growT / 3.2, 0, 1);
          const eased = 1 - Math.pow(1 - k, 3);
          tree.group.scale.setScalar(Math.max(0.04, tree.scale * eased));
          tree.stump.visible = k < 0.35;
          if (k >= 1) {
            tree.state = 'standing';
            tree.stump.visible = false;
            tree.group.scale.setScalar(tree.scale);
            tree.collider = this.world.collision.addCircle(tree.x, tree.z, 0.42, 'camp-tree');
          }
          break;
        }
        default:
          break;
      }
    }

    if (this.pileDirty) this.refreshPiles();
  }

  refreshPiles() {
    const d = this.data;
    const dummy = this.dummy;

    for (let i = 0; i < this.logs; i++) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      dummy.position.set(0, 0.17 + row * 0.34, (col - 1.5) * 0.36);
      dummy.rotation.set(0, (row % 2) * 0.08, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.logMesh.setMatrixAt(i, dummy.matrix);
    }
    this.logMesh.count = this.logs;
    this.logMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.planks; i++) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      dummy.position.set(0, 0.07 + row * 0.14, (col - 1.5) * 0.38);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.plankMesh.setMatrixAt(i, dummy.matrix);
    }
    this.plankMesh.count = this.planks;
    this.plankMesh.instanceMatrix.needsUpdate = true;

    this.pileDirty = false;
  }

  /** Back to a fresh camp: standing trees, empty stacks, cold mill. */
  reset() {
    this.logs = 0;
    this.planks = 0;
    this.millRunning = false;
    this.millQueue = 0;
    this.millTimer = 0;
    this.pileDirty = true;

    for (const tree of this.trees) {
      tree.state = 'standing';
      tree.claimed = null;
      tree.fallT = 0;
      tree.growT = 0;
      tree.shakeT = 0;
      tree.respawnT = 0;
      tree.group.visible = true;
      tree.group.rotation.z = 0;
      tree.group.scale.setScalar(tree.scale);
      tree.stump.visible = false;
      if (!tree.collider) {
        tree.collider = this.world.collision.addCircle(tree.x, tree.z, 0.42, 'camp-tree');
      }
    }

    this.refreshPiles();
  }

  get standingTrees() {
    return this.trees.filter((t) => t.state === 'standing').length;
  }
}
