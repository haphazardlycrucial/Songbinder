/**
 * Villagers — the people who live in the four human villages.
 *
 * Every villager is a deterministic routine walker on a village's lane graph:
 * farmers go to fields, crafters to forges and workshops, merchants to stalls,
 * guards patrol the gates on day or night shifts, children and elders gather in
 * the plaza, and everyone goes home at dusk. Low village spirit (from missed
 * resource deliveries) keeps more people home in the evening and slows them;
 * good spirit brings the whole square out.
 *
 * Rendering uses one InstancedMesh per role. Only people within view distance
 * are written to the instance buffers, and sleepers at home are hidden.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { TAU } from '../core/MathUtils.js';
import { VILLAGER_TYPES, villagerGeometry, winterVillagerGeometry } from '../entities/VillagerModels.js';

const DRAW_DIST2 = 160 * 160;

const BASE_SPEED = {
  child: 1.55,
  farmer: 1.22,
  crafter: 1.18,
  merchant: 1.3,
  guard: 1.42,
  elder: 0.82,
  noble: 1.05,
};

function rand(p) {
  p.seed = (Math.imul(p.seed, 1664525) + 1013904223) >>> 0;
  return p.seed / 4294967296;
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length) % list.length];
}

function pickOther(list, current, p) {
  if (list.length < 2) return current;
  for (let i = 0; i < 6; i++) {
    const n = list[Math.floor(rand(p) * list.length) % list.length];
    if (n !== current) return n;
  }
  return list[(list.indexOf(current) + 1) % list.length];
}

function turnToward(current, target, t) {
  let d = (target - current) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return current + d * Math.min(1, t);
}

export class Villagers {
  constructor(villages, parent) {
    this.villages = villages;
    this.parent = parent;
    this.list = [];
    this.typeCounts = {};
    this.meshes = {};
    // Winter clothing layer: one extra InstancedMesh per role, written in
    // lockstep with the body mesh and faded in by the winter weight.
    this.winterMeshes = {};
    this.winterMaterial = null;
    this.winterAmount = 0;
    this.economy = null;
    this.time = 0;
    this._dummy = new THREE.Object3D();

    for (const village of villages) {
      const rng = (() => {
        let s = (village.data.seed ?? 8000) + 71;
        return () => {
          s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
          return s / 4294967296;
        };
      })();
      this._spawnVillage(village, rng);
    }
    this._buildMeshes();
  }

  _spawnVillage(village, rng) {
    const layout = village.layout;
    const plaza = layout.plaza.length ? layout.plaza : [0];
    const homes = layout.homes.length ? layout.homes : plaza;
    const farmers = layout.farmerSpots.length ? layout.farmerSpots : plaza;
    const crafters = layout.crafters.length ? layout.crafters : plaza;
    const merchants = layout.merchants.length ? layout.merchants : plaza;
    const nobles = layout.nobles.length ? layout.nobles : plaza;
    const pairs = layout.guardPairs.length ? layout.guardPairs : [{ post: plaza[0], plaza: plaza[0] }];
    const plan = village.people;
    let guardIndex = 0;

    for (const role of VILLAGER_TYPES) {
      const count = plan[role] ?? 0;
      for (let i = 0; i < count; i++) {
        const home = pick(homes, rng);
        let work;
        if (role === 'farmer') work = pick(farmers, rng);
        else if (role === 'crafter') work = pick(crafters, rng);
        else if (role === 'merchant') work = pick(merchants, rng);
        else if (role === 'noble') work = pick(nobles, rng);
        else work = pick(plaza, rng);

        const pair = pairs[guardIndex % pairs.length];
        const shift =
          role === 'guard'
            ? guardIndex === 0
              ? 'day'
              : guardIndex % 2 === 0
                ? 'day'
                : 'night'
            : 'day';
        if (role === 'guard') guardIndex++;

        const homeNode = village.nav.nodes[home];
        const jitter = { x: (rng() - 0.5) * 1.05, z: (rng() - 0.5) * 1.05 };
        const slot = this.typeCounts[role] ?? 0;
        this.typeCounts[role] = slot + 1;
        const person = {
          village,
          role,
          type: role,
          slot,
          seed: (Math.floor(rng() * 0x7fffffff) + 17) >>> 0,
          x: homeNode.x + jitter.x,
          z: homeNode.z + jitter.z,
          curNode: home,
          home,
          work,
          plazaNode: pick(plaza, rng),
          patrolPair: pair,
          patrolPost: rng() < 0.6,
          guardShift: shift,
          social: rng() < 0.62,
          speed: BASE_SPEED[role] * (0.9 + rng() * 0.22),
          yaw: rng() * TAU,
          phase: rng() * TAU,
          jitter,
          path: [],
          goalKey: '',
          goalNode: -1,
          mode: '',
          atGoal: true,
          hidden: false,
          drawn: false,
          wait: 0.5 + rng() * 2.5,
          leisureNext: 3 + rng() * 7,
          villageVisible: false,
        };
        this.list.push(person);
      }
    }
  }

  _buildMeshes() {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.material = material;
    const dummy = this._dummy;
    dummy.position.set(0, -999, 0);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    const winterMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.winterMaterial = winterMaterial;
    for (const type of VILLAGER_TYPES) {
      const count = this.typeCounts[type] ?? 0;
      if (!count) continue;
      const mesh = new THREE.InstancedMesh(villagerGeometry(type), material, count);
      mesh.name = `villagers-${type}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      this.parent.add(mesh);
      this.meshes[type] = mesh;

      const winter = new THREE.InstancedMesh(winterVillagerGeometry(type), winterMaterial, count);
      winter.name = `villagers-winter-${type}`;
      winter.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      winter.frustumCulled = false;
      winter.castShadow = true;
      winter.receiveShadow = false;
      winter.visible = false;
      for (let i = 0; i < count; i++) winter.setMatrixAt(i, dummy.matrix);
      winter.instanceMatrix.needsUpdate = true;
      this.parent.add(winter);
      this.winterMeshes[type] = winter;
    }
  }

  /** Fade the winter clothing layer in as winter weight rises. */
  applySeason(winterWeight = 0) {
    const amount = Math.max(0, Math.min(1, winterWeight));
    if (Math.abs(amount - this.winterAmount) < 0.002) return;
    this.winterAmount = amount;
    if (this.winterMaterial) this.winterMaterial.opacity = amount;
    const visible = amount > 0.02;
    for (const type of Object.keys(this.winterMeshes)) {
      this.winterMeshes[type].visible = visible;
    }
  }

  attachEconomy(economy) {
    this.economy = economy;
  }

  spiritOf(village) {
    const camp = this.economy?.campByKey?.get(village.key);
    return camp ? camp.spirit : CONFIG.economy.spirit.start;
  }

  _hide(person, dirty) {
    if (!person.drawn) return;
    const dummy = this._dummy;
    dummy.position.set(0, -999, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    this.meshes[person.type].setMatrixAt(person.slot, dummy.matrix);
    this.winterMeshes[person.type]?.setMatrixAt(person.slot, dummy.matrix);
    person.drawn = false;
    dirty.add(person.type);
  }

  _arrive(person, goal, village) {
    person.atGoal = true;
    person.curNode = goal.node;
    const node = village.nav.nodes[goal.node];
    person.x = node.x + person.jitter.x;
    person.z = node.z + person.jitter.z;
    if (goal.mode === 'patrol') person.wait = 2.2 + rand(person) * 3.4;
    if (goal.mode === 'leisure') {
      person.leisureNext =
        person.role === 'child' ? 2.2 + rand(person) * 4 : person.role === 'elder' ? 8 + rand(person) * 8 : 5 + rand(person) * 8;
    }
    if (goal.mode === 'home' && goal.hide) person.hidden = true;
  }

  update(dt, playerPos, hours) {
    this.time += dt;
    const h = hours == null ? 12 : hours;
    const px = playerPos ? playerPos.x : 1e9;
    const pz = playerPos ? playerPos.z : 1e9;
    const dummy = this._dummy;
    const dirty = new Set();

    for (const person of this.list) {
      const village = person.village;
      const spirit = this.spiritOf(village);
      const low = spirit < 35;
      const high = spirit > 72;
      const eveningEnd = low ? 19 : high ? 20.5 : 20;
      const isNight = h < 6 || h >= eveningEnd;
      const isWorker = person.role === 'farmer' || person.role === 'crafter' || person.role === 'merchant' || person.role === 'noble';

      let mode;
      let node;
      let hide = false;
      let key;

      if (person.role === 'guard') {
        const dayShift = person.guardShift === 'day';
        const onDuty = dayShift ? h >= 6 && h < 18 : h >= 18 || h < 6;
        if (!onDuty) {
          mode = 'home';
          node = person.home;
          hide = true;
          key = 'home:night';
        } else {
          if (person.atGoal && person.mode === 'patrol' && person.goalKey.startsWith('patrol')) {
            person.wait -= dt;
            if (person.wait <= 0) {
              person.patrolPost = !person.patrolPost;
              person.wait = 2.2 + rand(person) * 3.4;
            }
          }
          mode = 'patrol';
          node = person.patrolPost ? person.patrolPair.post : person.patrolPair.plaza;
          key = `patrol:${person.patrolPost ? 1 : 0}`;
        }
      } else if (isNight) {
        mode = 'home';
        node = person.home;
        hide = true;
        key = 'home:night';
      } else if (h >= 17) {
        const skipSocial = low && !person.social && person.role !== 'noble' && person.role !== 'elder' && person.role !== 'child';
        if (skipSocial) {
          mode = 'home';
          node = person.home;
          key = 'home:day';
        } else {
          mode = 'leisure';
          key = 'leisure';
        }
      } else if (isWorker && h >= 6) {
        mode = 'work';
        node = person.work;
        key = 'work';
      } else {
        mode = 'leisure';
        key = 'leisure';
      }

      if (mode === 'leisure') {
        if (person.atGoal && person.mode === 'leisure') {
          person.leisureNext -= dt * (person.role === 'child' ? 1.7 : 1);
          if (person.leisureNext <= 0) {
            person.plazaNode = pickOther(layoutPlaza(village), person.plazaNode, person);
            person.leisureNext =
              person.role === 'child' ? 2.2 + rand(person) * 4 : person.role === 'elder' ? 8 + rand(person) * 8 : 5 + rand(person) * 8;
          }
        }
        node = person.plazaNode;
      }

      if (key !== person.goalKey || node !== person.goalNode || hide !== person.goalHide) {
        person.goalKey = key;
        person.goalNode = node;
        person.goalHide = hide;
        person.mode = mode;
        const path = village.findPath(person.curNode, node);
        person.path = path;
        person.atGoal = false;
        if (person.hidden && !hide) person.hidden = false;
        if (path.length === 0) {
          this._arrive(person, { mode, node, hide }, village);
        }
      }

      if (person.hidden) {
        this._hide(person, dirty);
        continue;
      }

      let moving = false;
      if (person.path.length) {
        const nextId = person.path[0];
        const target = village.nav.nodes[nextId];
        const last = person.path.length === 1;
        const tx = target.x + (last ? person.jitter.x : 0);
        const tz = target.z + (last ? person.jitter.z : 0);
        let dx = tx - person.x;
        let dz = tz - person.z;
        const dist = Math.hypot(dx, dz);
        const mood = low ? 0.84 : high ? 1.04 : 1;
        const step = person.speed * mood * dt;
        if (dist <= Math.max(step, 0.05)) {
          person.x = tx;
          person.z = tz;
          person.curNode = nextId;
          person.path.shift();
          if (person.path.length === 0) {
            this._arrive(person, { mode: person.mode, node: person.goalNode, hide: person.goalHide }, village);
            if (person.hidden) {
              this._hide(person, dirty);
              continue;
            }
          }
        } else {
          person.x += (dx / dist) * step;
          person.z += (dz / dist) * step;
          person.yaw = turnToward(person.yaw, Math.atan2(dx, dz), dt * 8);
          moving = true;
        }
      } else if (person.atGoal && person.mode === 'leisure') {
        const face = Math.atan2(-person.x, -person.z);
        person.yaw = turnToward(person.yaw, face, dt * 2.2);
      }

      if (moving) person.phase += dt * (4.6 + person.speed * 1.25);
      const bob = moving ? Math.abs(Math.sin(person.phase)) * 0.055 : 0;

      const wx = village.x + person.x;
      const wz = village.z + person.z;
      const ddx = wx - px;
      const ddz = wz - pz;
      if (ddx * ddx + ddz * ddz < DRAW_DIST2) {
        dummy.position.set(wx, village.baseY + 0.075 + bob, wz);
        dummy.rotation.set(0, person.yaw, moving ? Math.sin(person.phase) * 0.035 : 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        this.meshes[person.type].setMatrixAt(person.slot, dummy.matrix);
        this.winterMeshes[person.type]?.setMatrixAt(person.slot, dummy.matrix);
        person.drawn = true;
        person.villageVisible = true;
        dirty.add(person.type);
      } else {
        this._hide(person, dirty);
      }
    }

    for (const type of dirty) {
      this.meshes[type].instanceMatrix.needsUpdate = true;
      if (this.winterMeshes[type]) this.winterMeshes[type].instanceMatrix.needsUpdate = true;
    }
  }

  snapshot() {
    const byVillage = {};
    for (const village of this.villages) {
      byVillage[village.key] = { total: 0, outside: 0, home: 0, moving: 0 };
    }
    for (const person of this.list) {
      const s = byVillage[person.village.key];
      if (!s) continue;
      s.total += 1;
      if (person.hidden) s.home += 1;
      else {
        s.outside += 1;
        if (person.path.length) s.moving += 1;
      }
    }
    return {
      total: this.list.length,
      byType: { ...this.typeCounts },
      byVillage,
      winterClothing: { amount: +this.winterAmount.toFixed(3), roles: Object.keys(this.winterMeshes).length },
    };
  }
}

function layoutPlaza(village) {
  return village.layout.plaza;
}
