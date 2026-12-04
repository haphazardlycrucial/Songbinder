/**
 * Enemy — one mob: senses, chases, attacks, leashes home, and carries the
 * slow / pacify states that the songs put on it.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { angleDamp, clamp, TAU } from '../core/MathUtils.js';
import { createEnemyModel } from './EnemyModels.js';

const RING_COLORS = {
  idle: '#3d4238',
  aggro: '#cf5a4a',
  windup: '#e0a34a',
  calm: '#7fb0e8',
  slowed: '#7fd6cf',
};

export class Enemy {
  constructor(type, spawn, scene, world, bus, combat = null) {
    this.type = type;
    this.kind = 'enemy';
    this.def = CONFIG.enemies[type];
    this.world = world;
    this.bus = bus;
    this.combat = combat;

    this.model = createEnemyModel(type);
    this.model.group.scale.setScalar(this.def.scale);
    scene.add(this.model.group);

    this.home = { x: spawn.x, z: spawn.z };
    this.spawnYaw = spawn.facing ?? 0;
    this.position = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.radius = this.def.radius;
    this.time = 0;
    this.animSpeed = 0;

    // Combat stats in the same shape the player uses; Damage.js reads them.
    this.stats = {
      power: this.def.power ?? 0,
      damageBonus: 0,
      critChance: this.def.critChance ?? 0,
      critMultiplier: CONFIG.combat.critMultiplier,
      armor: this.def.armor ?? 0,
      warding: this.def.warding ?? 0,
      damageTakenMult: 1,
    };
    this.vitalityMax = this.def.vitalityMax ?? 50;
    this.vitality = this.vitalityMax;
    this.dead = false;
    this.deathTimer = 0;
    this.respawnTimer = 0;
    this.dots = [];

    this.state = 'idle';
    this.aggroed = false;
    this.targetYaw = this.spawnYaw;
    this.yaw = this.spawnYaw;

    this.wanderTarget = { x: spawn.x, z: spawn.z };
    this.wanderWait = 1 + Math.random() * 3;

    this.cooldown = 0;
    this.attack = { active: false, phase: 0, landed: false };

    this.slowed = false;
    this.slowUntil = -1;
    this.slowPotency = 1;
    this.pacified = false;
    this.pacifyUntil = -1;
    this.pacifyAggro = 1;
    this.pacifySpeed = 1;

    this.buildRing();
    this.reset();
  }

  buildRing() {
    const geo = new THREE.RingGeometry(this.radius * 1.15, this.radius * 1.45, 20);
    const mat = new THREE.MeshBasicMaterial({
      color: RING_COLORS.idle,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(geo, mat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.05;
    this.model.group.add(this.ring);

    // Hover: a faint ring under the cursor's target.
    const hoverGeo = new THREE.RingGeometry(this.radius * 1.55, this.radius * 1.7, 22);
    this.hoverRing = new THREE.Mesh(
      hoverGeo,
      new THREE.MeshBasicMaterial({
        color: '#ded6bd',
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.position.y = 0.055;
    this.hoverRing.visible = false;
    this.model.group.add(this.hoverRing);

    // Selection: a bright ring that reads from across the cave.
    const selGeo = new THREE.RingGeometry(this.radius * 1.85, this.radius * 2.05, 26);
    this.selRing = new THREE.Mesh(
      selGeo,
      new THREE.MeshBasicMaterial({
        color: '#e8c987',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.selRing.rotation.x = -Math.PI / 2;
    this.selRing.position.y = 0.06;
    this.selRing.visible = false;
    this.model.group.add(this.selRing);
  }

  setSelected(on) {
    if (this.selRing.visible !== on) this.selRing.visible = on;
  }

  setHovered(on) {
    if (this.hoverRing.visible !== on) this.hoverRing.visible = on;
  }

  reset() {
    this.position.set(this.home.x, this.world.heightAt(this.home.x, this.home.z), this.home.z);
    this.state = 'idle';
    this.aggroed = false;
    this.yaw = this.spawnYaw;
    this.targetYaw = this.spawnYaw;
    this.cooldown = 0;
    this.attack.active = false;
    this.attack.phase = 0;
    this.slowed = false;
    this.pacified = false;
    this.slowUntil = -1;
    this.pacifyUntil = -1;
    this.wanderTarget = { ...this.home };
    this.wanderWait = 1 + Math.random() * 2;
    this.animSpeed = 0;
    this.vitality = this.vitalityMax;
    this.dead = false;
    this.deathTimer = 0;
    this.respawnTimer = 0;
    this.dots.length = 0;
    this.model.group.visible = true;
    this.model.group.rotation.z = 0;
    this.ring.visible = true;
    this.setSelected(false);
    this.setHovered(false);
    this.syncTransform(0);
  }

  /* ---- Stats ---------------------------------------------------------- */
  get currentSpeed() {
    let s = this.def.speed;
    if (this.slowed) s *= this.slowPotency;
    if (this.pacified) s *= this.pacifySpeed;
    return s;
  }

  get effectiveAggroRadius() {
    let r = this.def.aggroRadius;
    if (this.pacified) r *= this.pacifyAggro;
    return r;
  }

  get distanceFromHome() {
    return Math.hypot(this.position.x - this.home.x, this.position.z - this.home.z);
  }

  /* ---- Song effects --------------------------------------------------- */
  applySlow(duration, speedMult) {
    this.slowed = true;
    this.slowPotency = speedMult;
    this.slowUntil = Math.max(this.slowUntil, this.time + duration);
  }

  /** Returns false if the mob is too angry to be calmed. */
  applyPacify(duration, { aggroMult, speedMult }) {
    if (this.aggroed) return false;
    this.pacified = true;
    this.pacifyAggro = aggroMult;
    this.pacifySpeed = speedMult;
    this.pacifyUntil = Math.max(this.pacifyUntil, this.time + duration);
    this.state = 'idle';
    return true;
  }

  /* ---- Damage --------------------------------------------------------- */
  applyDamage(amount, meta = {}) {
    if (this.dead) return false;
    // A static target (the training scarecrow) cannot be brought down.
    this.vitality = Math.max(this.def.static ? 1 : 0, this.vitality - amount);
    if (!this.aggroed) this.provoke();
    if (this.vitality <= 0) this.die(meta);
    return true;
  }

  /** A damage-over-time from a song. Re-applying the same song refreshes it. */
  applyDot({ id, base, interval = 3, ticks = 5, type = 'arcane', attacker = null, source = '' }) {
    if (this.dead) return false;
    this.dots = this.dots.filter((dot) => dot.id !== id);
    this.dots.push({
      id,
      base,
      interval,
      ticksLeft: ticks,
      nextTick: this.time,
      type,
      attacker,
      source,
    });
    return true;
  }

  tickDots(dt) {
    if (!this.dots.length) return;
    for (let i = this.dots.length - 1; i >= 0; i--) {
      const dot = this.dots[i];
      if (this.time < dot.nextTick) continue;
      dot.ticksLeft -= 1;
      dot.nextTick = this.time + dot.interval;
      if (dot.ticksLeft <= 0) this.dots.splice(i, 1);
      if (this.combat) {
        this.combat.deal(dot.attacker, this, {
          base: dot.base,
          type: dot.type,
          source: dot.source,
          tags: ['dot'],
        });
      }
      if (this.dead) return;
    }
  }

  die(meta = {}) {
    if (this.dead) return;
    this.dead = true;
    this.deathTimer = CONFIG.combat.corpseTime;
    this.attack.active = false;
    this.attack.phase = 0;
    this.dots.length = 0;
    this.aggroed = false;
    this.pacified = false;
    this.slowed = false;
    this.state = 'idle';
    this.setSelected(false);
    this.setHovered(false);
    this.ring.visible = false;
    this.bus.emit('enemy:died', { enemy: this, meta });
  }

  updateDeath(dt) {
    if (this.deathTimer > 0) {
      this.deathTimer -= dt;
      const fallen = 1 - Math.max(0, this.deathTimer) / CONFIG.combat.corpseTime;
      this.model.group.rotation.z = Math.min(1.45, fallen * 2.4);
      this.model.group.position.y = this.position.y - fallen * 0.5;
      if (this.deathTimer <= 0) {
        this.model.group.visible = false;
        this.model.group.rotation.z = 0;
        this.respawnTimer = this.def.respawn ?? 45;
      }
      return;
    }
    this.respawnTimer -= dt;
    if (this.respawnTimer <= 0) this.reset();
  }

  /** Returns true only if this call actually turned the mob hostile. */
  provoke() {
    // A scarecrow never takes a side; leaving it calm is what keeps pacify
    // songs working on it, since a pacified mob refuses to be calmed again.
    if (this.def.static || this.aggroed) return false;
    this.aggroed = true;
    this.state = 'chase';
    this.pacified = false;
    this.pacifyUntil = -1;
    this.bus.emit('enemy:aggro', this);
    return true;
  }

  /* ---- Behaviour ------------------------------------------------------ */
  update(dt, player) {
    const step = Math.min(dt, 0.05);
    this.time += step;

    if (this.dead) {
      this.updateDeath(step);
      return;
    }

    this.animSpeed = 0;
    this.tickDots(step);

    if (this.cooldown > 0) this.cooldown -= step;
    if (this.slowed && this.time >= this.slowUntil) this.slowed = false;
    if (this.pacified && this.time >= this.pacifyUntil) this.pacified = false;

    // A static target only needs its timers and its ring kept current.
    if (this.def.static) {
      this.syncTransform(step);
      return;
    }

    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);

    if (player.downed && this.aggroed) {
      this.aggroed = false;
      this.state = 'return';
      this.attack.active = false;
    }

    // Attack resolution runs regardless of state so a committed swing lands.
    if (this.attack.active) {
      this.attack.phase += step / this.def.windup;
      this.faceTowards(dx, dz, step, 6);
      if (!this.attack.landed && this.attack.phase >= 0.6) {
        this.attack.landed = true;
        if (dist < this.def.attackRange + 0.9 && !player.downed) {
          const strike = this.combat
            ? this.combat.deal(this, player, {
                base: this.def.damage,
                type: 'physical',
                source: 'melee',
                tags: ['melee'],
              })
            : { amount: this.def.damage, applied: player.applyDamage(this.def.damage, { source: 'melee' }) };
          if (strike.applied) this.bus.emit('enemy:hit', { enemy: this, damage: strike.amount });
        }
      }
      if (this.attack.phase >= 1) {
        this.attack.active = false;
        this.attack.phase = 0;
        this.cooldown = this.def.attackCooldown;
      }
      this.animSpeed = 0;
      this.syncTransform(dt);
      return;
    }

    switch (this.state) {
      case 'idle': {
        if (!player.downed && dist < this.effectiveAggroRadius) {
          this.provoke();
          break;
        }
        this.wander(step);
        break;
      }
      case 'chase': {
        if (this.distanceFromHome > this.def.leash) {
          this.state = 'return';
          this.aggroed = false;
          this.bus.emit('enemy:leash', this);
          break;
        }
        if (dist < this.def.attackRange && this.cooldown <= 0) {
          this.attack.active = true;
          this.attack.phase = 0;
          this.attack.landed = false;
          this.bus.emit('enemy:windup', this);
          break;
        }
        {
          const goal = this.routeTo(player.position.x, player.position.z);
          this.steerTo(goal.x, goal.z, this.currentSpeed, step);
        }
        break;
      }
      case 'return': {
        if (this.distanceFromHome < 1.5) {
          this.state = 'idle';
          this.aggroed = false;
          this.wanderWait = 1.5;
          break;
        }
        const wanderSpeed = Math.min(this.currentSpeed, this.def.wanderSpeed * 2);
        const goal = this.routeTo(this.home.x, this.home.z);
        this.steerTo(goal.x, goal.z, wanderSpeed, step);
        break;
      }
      default:
        break;
    }

    this.syncTransform(dt);
  }

  wander(dt) {
    if (this.wanderWait > 0) {
      this.wanderWait -= dt;
      this.animSpeed = 0;
      return;
    }
    const dx = this.wanderTarget.x - this.position.x;
    const dz = this.wanderTarget.z - this.position.z;
    if (Math.hypot(dx, dz) < 0.9) {
      this.wanderWait = 2 + Math.random() * 3.5;
      const a = Math.random() * TAU;
      const r = Math.random() * this.def.wanderRadius;
      this.wanderTarget = {
        x: this.home.x + Math.cos(a) * r,
        z: this.home.z + Math.sin(a) * r,
      };
      return;
    }
    const speed = Math.min(this.def.wanderSpeed, this.currentSpeed);
    this.steerTo(this.wanderTarget.x, this.wanderTarget.z, speed, dt);
  }

  /**
   * Direct routing, with one exception: when a mob and its goal are on opposite
   * sides of the cave mouth, it aims for the doorway first. Without this a chase
   * just grinds along the inside of the wall instead of leaving.
   */
  routeTo(x, z) {
    const insideSelf = this.world.insideCave(this.position.x, this.position.z, 0);
    const insideGoal = this.world.insideCave(x, z, 0);
    if (insideSelf === insideGoal) return { x, z };
    return this.world.doorPoint(insideSelf ? 6 : -6);
  }

  /** Move toward a point, deflecting around pillars and walls. */
  steerTo(tx, tz, speed, dt) {
    let dx = tx - this.position.x;
    let dz = tz - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.0001 || speed <= 0.01) return;
    dx /= dist;
    dz /= dist;

    const probe = 1.6 + this.radius;
    if (this.world.isBlocked(this.position.x + dx * probe, this.position.z + dz * probe, this.radius * 0.85)) {
      const base = Math.atan2(dx, dz);
      const offsets = [0.65, -0.65, 1.2, -1.2, 1.9, -1.9];
      for (const off of offsets) {
        const a = base + off;
        const px = this.position.x + Math.sin(a) * probe;
        const pz = this.position.z + Math.cos(a) * probe;
        if (!this.world.isBlocked(px, pz, this.radius * 0.85)) {
          dx = Math.sin(a);
          dz = Math.cos(a);
          break;
        }
      }
    }

    const before = { x: this.position.x, z: this.position.z };
    this.position.x += dx * Math.max(0, dt) * speed;
    this.position.z += dz * Math.max(0, dt) * speed;
    this.world.resolveBody(this.position, this.radius);
    this.position.y = this.world.heightAt(this.position.x, this.position.z);

    const moved = Math.hypot(this.position.x - before.x, this.position.z - before.z);
    this.animSpeed = dt > 0 ? moved / dt : 0;
    this.faceTowards(tx - before.x, tz - before.z, dt, this.def.turnRate);
  }

  faceTowards(dx, dz, dt, rate) {
    if (Math.abs(dx) + Math.abs(dz) > 0.0001) this.targetYaw = Math.atan2(dx, dz);
    this.yaw = angleDamp(this.yaw, this.targetYaw, rate, dt);
  }

  syncTransform(dt) {
    this.position.y = this.world.heightAt(this.position.x, this.position.z);
    this.model.group.position.copy(this.position);
    this.model.group.rotation.y = this.yaw;

    const calm = this.pacified;
    this.model.setAnim(dt, {
      moveRatio: clamp(this.animSpeed / Math.max(this.def.speed, 0.1), 0, 1.4),
      attackPhase: this.attack.active ? this.attack.phase : null,
      calm,
    });

    let color = RING_COLORS.idle;
    let opacity = 0.35;
    if (this.attack.active) {
      color = RING_COLORS.windup;
      opacity = 0.85;
    } else if (this.pacified) {
      color = RING_COLORS.calm;
      opacity = 0.6;
    } else if (this.aggroed) {
      color = RING_COLORS.aggro;
      opacity = 0.8;
    } else if (this.slowed) {
      color = RING_COLORS.slowed;
      opacity = 0.6;
    }
    this.ring.material.color.set(color);
    this.ring.material.opacity = opacity;
    if (this.selRing.visible) {
      this.selRing.material.opacity = 0.65 + Math.sin(this.time * 3.4) * 0.25;
    }
  }

  /** Nameplate payload for the HUD. */
  getLabel() {
    const tags = [];
    if (this.pacified) tags.push({ text: 'pacified', tone: 'calm' });
    if (this.slowed) tags.push({ text: 'slowed', tone: 'slow' });
    if (this.aggroed) tags.push({ text: 'hunting you', tone: 'aggro' });
    return {
      name: this.def.name,
      con: this.def.con,
      level: this.def.level,
      tags,
      position: this.position,
      height: this.model.height,
      state: this.state,
      vitality: this.vitality,
      vitalityMax: this.vitalityMax,
      dead: this.dead,
    };
  }
}
