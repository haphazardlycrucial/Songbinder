/**
 * Workers — the camp's hands, as agents.
 *
 * Fellers pick a standing tree, walk to it, chop it down, then haul the log to
 * the pile. The sawyer takes raw logs off that pile, feeds the mill, and carries
 * the finished planks out to the handcart at the trail.
 *
 * The crew is built to never park: if the log yard is full, a feller carries
 * his log straight to the saw instead of standing at a full pile; if the plank
 * stack is full, the sawyer loads the cart and walks it out, which empties the
 * stack so the mill can run again. Camp owns the place and the stocks, this
 * file owns the behaviour, and every timing lives in CONFIG.workers.
 */
import * as THREE from 'three';
import { createWorkerModel } from '../entities/WorkerModel.js';
import { angleDamp, clamp } from '../core/MathUtils.js';
import { CONFIG } from '../core/Config.js';

const W = CONFIG.workers;

class Worker {
  constructor({ role, variant, home, camp, world, scene, offset = 0, bedIndex = 0 }) {
    this.role = role;
    // Each hand works his own side of a shared pile.
    this.offset = offset;
    this.camp = camp;
    this.world = world;
    this.bunkhouse = world.bunkhouse;
    this.bedIndex = bedIndex;
    this.home = home;

    this.model = createWorkerModel(variant);
    scene.add(this.model.group);

    this.position = new THREE.Vector3(home.x, world.heightAt(home.x, home.z), home.z);
    this.yaw = home.yaw ?? 0;
    this.state = role === 'feller' ? 'seek' : 'idle';
    this.timer = 0;
    this.chopT = 0;
    this.hitAt = 0;
    this.hits = 0;
    this.carrying = null; // null | 'log' | 'planks'
    this.animSpeed = 0;
    this.animAcc = 0;
    this.tree = null;
    this.claimed = null;
    this.walkT = 0;
    // Set while walking home or back out in the morning.
    this.path = [];
    this.pathIndex = 0;
  }

  /** `onShift` comes from the world clock; `focus` is the camera's subject. */
  update(dt, focus, onShift = true) {
    const step = Math.min(dt, 0.05);

    // Asleep indoors: no simulation and no model. The whole crew costs three
    // comparisons a frame from dusk until dawn.
    if (this.state === 'home') {
      if (onShift) this.wake();
      return;
    }

    if (this.state === 'toHome') {
      // The clock can be scrubbed (or a day skipped); turn around rather than
      // walking home during the working day.
      if (onShift) {
        this.wake();
        return;
      }
      this.walkPath(step);
      this.animate(step, focus);
      return;
    }

    if (this.state === 'toWork') {
      if (!onShift) {
        this.goHome();
        this.walkPath(step);
        this.animate(step, focus);
        return;
      }
      this.walkPath(step);
      this.animate(step, focus);
      return;
    }

    if (!onShift) {
      this.goHome();
      this.walkPath(step);
      this.animate(step, focus);
      return;
    }

    if (this.role === 'feller') this.updateFeller(step);
    else this.updateMiller(step);

    this.animate(step, focus);
  }

  /** Walk the model, stepping the cycle down when the camera is far away. */
  animate(step, focus) {
    const far = focus
      ? Math.hypot(this.position.x - focus.x, this.position.z - focus.z) > W.animDistance
      : false;
    this.animAcc += step;
    const animate = !far || this.animAcc >= 1 / W.animFarRate;
    if (animate) this.animAcc = 0;

    this.placeModel(step, animate);
  }

  /* ---- The working day ------------------------------------------------- */

  walkPath(dt) {
    const spot = this.path[this.pathIndex];
    if (!spot) {
      this.finishPath();
      return;
    }
    if (this.moveToward(spot.x, spot.z, W.walk, dt, 0.4)) {
      this.pathIndex += 1;
      if (this.pathIndex >= this.path.length) this.finishPath();
    }
  }

  finishPath() {
    if (this.state === 'toHome') {
      this.state = 'home';
      this.model.group.visible = false;
      this.animSpeed = 0;
      return;
    }
    this.state = this.role === 'feller' ? 'seek' : 'idle';
    this.timer = 0;
    this.walkT = 0;
  }

  /** Clocking off: put the log down, walk home, and be inside until dawn. */
  goHome() {
    this.releaseTree();
    this.tree = null;
    // Honest stocks: a log or bundle in hand goes back on its pile if it fits.
    if (this.carrying === 'log') this.camp.addLog();
    else if (this.carrying === 'planks') this.camp.addPlank();
    this.carrying = null;

    const home = this.bunkhouse;
    this.path = [
      home.approach,
      home.doorOutside,
      home.doorInside,
      home.roomCenter,
      home.bedSpot(this.bedIndex),
    ];
    this.pathIndex = 0;
    this.state = 'toHome';
    this.animSpeed = 0;
  }

  /** Dawn: step out through the door and pick the day back up. */
  wake() {
    const home = this.bunkhouse;
    const door = home.doorInside;
    this.model.group.visible = true;
    this.position.set(door.x, this.world.heightAt(door.x, door.z), door.z);
    this.yaw = Math.PI / 2;
    this.path = [home.doorOutside, home.approach];
    this.pathIndex = 0;
    this.state = 'toWork';
    this.animSpeed = 0;
    this.animAcc = 0;
    this.placeModel(0);
  }

  /* ---- Logging --------------------------------------------------------- */
  updateFeller(dt) {
    switch (this.state) {
      case 'seek': {
        if (this.carrying) {
          this.state = 'carry';
          break;
        }
        this.releaseTree();
        this.tree = this.camp.nearestStandingTree(this.position, this);
        if (!this.tree) {
          // The ring is bare for a moment while it regrows: a breath, not a stop.
          this.state = 'rest';
          this.timer = 1.2;
          break;
        }
        this.tree.claimed = this;
        this.claimed = this.tree;
        this.hits = 0;
        this.walkT = 0;
        this.state = 'walkToTree';
        break;
      }
      case 'walkToTree': {
        if (!this.tree || this.tree.state !== 'standing') {
          this.state = 'seek';
          break;
        }
        this.walkT += dt;
        const spot = this.camp.standPoint(this.tree);
        if (this.moveToward(spot.x, spot.z, W.walk, dt)) {
          this.state = 'chop';
          this.chopT = 0;
          this.hitAt = 0.34;
          this.hits = 0;
        } else if (this.walkT > 9) {
          // Hemmed in by a tent or a stack: give the tree up and try another.
          this.releaseTree();
          this.state = 'seek';
        }
        break;
      }
      case 'chop': {
        const tree = this.tree;
        if (!tree || tree.state !== 'standing') {
          this.state = 'seek';
          break;
        }
        this.faceTo(tree.x, tree.z, dt);
        this.chopT += dt;
        if (this.chopT >= this.hitAt) {
          this.hitAt += W.chopCycle;
          this.hits += 1;
          this.camp.hitTree(tree);
          if (this.hits >= W.hits) {
            this.camp.fellTree(tree);
            this.releaseTree();
            this.carrying = 'log';
            this.tree = null;
            this.state = 'carry';
            this.chopT = 0;
          }
        }
        break;
      }
      case 'carry': {
        const pile = this.camp.accessPoint('logs', this.offset);
        if (this.moveToward(pile.x, pile.z, W.carry, dt, 0.3)) {
          if (this.camp.addLog()) {
            this.carrying = null;
            this.state = 'seek';
          } else {
            // No room in the yard: take it to the saw himself rather than park.
            this.state = 'toMillFeed';
            this.walkT = 0;
          }
        }
        break;
      }
      case 'toMillFeed': {
        const mill = this.camp.accessPoint('mill', this.offset);
        this.walkT += dt;
        if (this.moveToward(mill.x, mill.z, W.carry, dt, 0.3)) {
          this.state = 'feedMill';
          this.timer = W.feed;
        } else if (this.walkT > 16) {
          this.carrying = null;
          this.state = 'seek';
        }
        break;
      }
      case 'feedMill': {
        this.faceTo(this.camp.data.mill.x, this.camp.data.mill.z, dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          this.camp.feedLog();
          this.carrying = null;
          this.state = 'seek';
        }
        break;
      }
      case 'rest': {
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'seek';
        break;
      }
      default:
        break;
    }
  }

  /* ---- Milling --------------------------------------------------------- */
  updateMiller(dt) {
    const camp = this.camp;
    switch (this.state) {
      case 'idle': {
        this.timer -= dt;
        if (this.timer > 0) break;
        this.timer = 0;
        if (camp.planks >= camp.data.plankCap) {
          // The stack is full: load it onto the cart so the saw can work again.
          this.state = 'toPlanks';
          this.walkT = 0;
        } else if (camp.logs > 0 && camp.millQueue < W.millQueueMax) {
          this.state = 'toPile';
          this.walkT = 0;
        } else {
          this.timer = 0.4; // a beat, then look again
        }
        break;
      }
      case 'toPile': {
        const pile = camp.accessPoint('logs', this.offset);
        this.walkT += dt;
        if (this.moveToward(pile.x, pile.z, W.walk, dt, 0.3)) {
          this.state = 'grab';
          this.timer = W.grab;
        } else if (this.walkT > 14) {
          this.state = 'idle';
        }
        break;
      }
      case 'grab': {
        this.timer -= dt;
        this.faceTo(camp.data.logPile.x, camp.data.logPile.z, dt);
        if (this.timer <= 0) {
          if (camp.takeLog()) {
            this.carrying = 'log';
            this.state = 'toMill';
            this.walkT = 0;
          } else {
            this.state = 'idle';
          }
        }
        break;
      }
      case 'toMill': {
        const mill = camp.accessPoint('mill', this.offset);
        this.walkT += dt;
        if (this.moveToward(mill.x, mill.z, W.carry, dt, 0.3)) {
          this.state = 'feed';
          this.timer = W.feed;
        } else if (this.walkT > 14) {
          this.state = 'idle';
        }
        break;
      }
      case 'feed': {
        this.faceTo(camp.data.mill.x, camp.data.mill.z, dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          camp.feedLog();
          this.carrying = null;
          this.state = 'idle';
        }
        break;
      }
      case 'toPlanks': {
        const pile = camp.accessPoint('planks', this.offset);
        this.walkT += dt;
        if (this.moveToward(pile.x, pile.z, W.walk, dt, 0.3)) {
          this.state = 'loadPlanks';
          this.timer = W.load;
        } else if (this.walkT > 16) {
          this.state = 'idle';
        }
        break;
      }
      case 'loadPlanks': {
        this.faceTo(camp.data.plankPile.x, camp.data.plankPile.z, dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          camp.shipPlanks();
          this.carrying = 'planks';
          this.state = 'toCart';
          this.walkT = 0;
        }
        break;
      }
      case 'toCart': {
        const cart = camp.accessPoint('cart', this.offset);
        this.walkT += dt;
        if (this.moveToward(cart.x, cart.z, W.carry, dt, 0.3)) {
          this.state = 'unload';
          this.timer = W.unload;
        } else if (this.walkT > 22) {
          this.carrying = null;
          this.state = 'idle';
        }
        break;
      }
      case 'unload': {
        this.faceTo(camp.data.cart.x, camp.data.cart.z, dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          this.carrying = null;
          this.state = 'idle';
        }
        break;
      }
      default:
        break;
    }
  }

  releaseTree() {
    if (this.claimed) {
      this.claimed.claimed = null;
      this.claimed = null;
    }
  }

  /* ---- Movement -------------------------------------------------------- */
  /**
   * `arrive` is how close counts as there. Interaction spots use a wide one:
   * a man shouldn't be held off a pile by a shoulder, or by a rounding error.
   */
  moveToward(x, z, speed, dt, arrive = 0.08) {
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= arrive) {
      this.animSpeed = 0;
      return true;
    }

    const stepLen = Math.min(speed * dt, dist);
    this.position.x += (dx / dist) * stepLen;
    this.position.z += (dz / dist) * stepLen;
    this.world.resolveBody(this.position, 0.38);
    this.position.y = this.world.heightAt(this.position.x, this.position.z);

    this.yaw = angleDamp(this.yaw, Math.atan2(dx, dz), 9, dt);
    this.animSpeed = speed;
    return dist - stepLen <= arrive;
  }

  faceTo(x, z, dt) {
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.001) {
      this.yaw = angleDamp(this.yaw, Math.atan2(dx, dz), 10, dt);
    }
    this.animSpeed = 0;
  }

  placeModel(dt, animate = true) {
    const group = this.model.group;
    group.position.copy(this.position);
    group.rotation.y = this.yaw;
    if (!animate) return;

    const chop =
      this.state === 'chop' ? clamp((this.chopT % W.chopCycle) / W.chopCycle, 0, 0.999) : null;

    this.model.setAnim(dt, {
      speedRatio: clamp(this.animSpeed / W.walk, 0, 1.2),
      chop,
      carry: this.carrying,
    });
    this.animSpeed = 0;
  }

  reset() {
    this.position.set(this.home.x, this.world.heightAt(this.home.x, this.home.z), this.home.z);
    this.yaw = this.home.yaw ?? 0;
    this.state = this.role === 'feller' ? 'seek' : 'idle';
    this.timer = 0;
    this.chopT = 0;
    this.hitAt = 0;
    this.hits = 0;
    this.carrying = null;
    this.tree = null;
    this.releaseTree();
    this.walkT = 0;
    this.path = [];
    this.pathIndex = 0;
    this.model.group.visible = true;
    this.animSpeed = 0;
    this.animAcc = 0;
    this.placeModel(0);
  }
}

export class Workers {
  constructor(camp, world, scene) {
    const c = camp.data;
    this.camp = camp;
    this.bunkhouse = world.bunkhouse;
    this.shiftActive = true;
    this.workers = [
      new Worker({
        role: 'feller',
        variant: 0,
        home: { x: c.x - 2.4, z: c.z + 1.6, yaw: 1.4 },
        offset: -0.95,
        bedIndex: 0,
        camp,
        world,
        scene,
      }),
      new Worker({
        role: 'feller',
        variant: 1,
        home: { x: c.x + 1.8, z: c.z + 0.6, yaw: -1.9 },
        offset: 0.95,
        bedIndex: 1,
        camp,
        world,
        scene,
      }),
      new Worker({
        role: 'miller',
        variant: 2,
        home: { x: c.mill.x, z: c.mill.z + 2.05, yaw: 0 },
        offset: 0,
        bedIndex: 2,
        camp,
        world,
        scene,
      }),
    ];
  }

  isShift(hour) {
    const shift = CONFIG.workers.shift;
    return hour >= shift.start && hour < shift.end;
  }

  /** `focus` is the camera's subject; `hour` is world time (0-24). */
  update(dt, focus = null, hour = null) {
    this.shiftActive = hour === null ? true : this.isShift(hour);
    for (const worker of this.workers) worker.update(dt, focus, this.shiftActive);

    // Nobody stands inside anybody: a soft shove keeps the crew legible.
    for (let i = 0; i < this.workers.length; i++) {
      for (let j = i + 1; j < this.workers.length; j++) {
        const a = this.workers[i];
        const b = this.workers[j];
        if (a.state === 'home' || b.state === 'home') continue;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const d = Math.hypot(dx, dz);
        const min = 0.62;
        if (d > 0.0001 && d < min) {
          const push = (min - d) * 0.5;
          a.position.x -= (dx / d) * push;
          a.position.z -= (dz / d) * push;
          b.position.x += (dx / d) * push;
          b.position.z += (dz / d) * push;
          for (const w of [a, b]) {
            w.world.resolveBody(w.position, 0.38);
            w.position.y = w.world.heightAt(w.position.x, w.position.z);
            w.model.group.position.copy(w.position);
          }
        }
      }
    }
  }

  reset() {
    for (const worker of this.workers) worker.reset();
    this.camp.reset();
  }

  get states() {
    return this.workers.map((w) => `${w.role}:${w.state}`);
  }
}
