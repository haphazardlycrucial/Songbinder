/**
 * Enemy — one mob: senses, chases, attacks, leashes home, and carries the
 * slow / pacify states that the songs put on it.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { angleDamp, clamp, TAU } from '../core/MathUtils.js';
import { enemyXp } from '../systems/EnemyXp.js';
import { createEnemyModel, createFarMesh } from './EnemyModels.js';

// Past this distance an enemy shows its one-draw-call baked silhouette instead
// of the ~40-part animated model. The far mesh still walks and turns.
const LOD_DISTANCE = 34;

const RING_COLORS = {
  idle: '#3d4238',
  aggro: '#cf5a4a',
  windup: '#e0a34a',
  calm: '#7fb0e8',
  slowed: '#7fd6cf',
  war: '#d9773f',
};

export class Enemy {
  constructor(type, spawn, scene, world, bus, combat = null) {
    this.type = type;
    this.kind = 'enemy';
    this.def = CONFIG.enemies[type];
    // One computed value, read by Progression, Herald and the HUD.
    this.xpValue = enemyXp(this.def);
    // The tribe this member belongs to (all wild-camp folk, including
    // tribesmen and wayfarers). Camp wars compares these tribe keys.
    this.tribe = spawn.tribe ?? spawn.pack ?? null;
    // Raided packs of a wild camp (EnemyManager groups raiders by this).
    // A spawn names its own camp, so every tribe keeps its own packs; an
    // explicit null keeps wayfarers and tribesmen out of raider packs.
    this.packCamp = spawn.pack !== undefined ? spawn.pack : this.def.pack ?? null;
    this.world = world;
    this.bus = bus;
    this.combat = combat;
    // A dormant mob is not a fight yet: the traveller never aggroes and no
    // song or hit lands on it. `Herald` clears this when the fight opens.
    this.dormant = !!this.def.dormant;
    this.awake = !this.dormant;
    // Which way it runs round the rim of the vale when it is cornered.
    this.rimSide = Math.random() < 0.5 ? -1 : 1;

    this.model = createEnemyModel(type);
    this.model.group.scale.setScalar(this.def.scale);
    // Only the large parts need to cast a shadow. The eyes, tusks, feathers
    // and trinkets are invisible in a silhouette, so they skip the shadow pass.
    this.model.group.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = (o.geometry.boundingSphere?.radius ?? 0) * Math.max(o.scale.x, o.scale.y, o.scale.z);
      o.castShadow = r > 0.18;
    });
    // Camp folk: `role` decides what a tribesman stands at; a title is for the
    // HUD so the drum-keeper reads as the drum-keeper, not just a tribesman.
    this.role = spawn.role ?? null;
    this.name = spawn.title ?? this.def.name;
    if (this.role) this.model.group.name = `${type}-${this.role}`;
    scene.add(this.model.group);

    // Stable id and stored state: the world remembers where this one stands.
    this.id = spawn.id ?? null;
    this.roamWorld = spawn.roam === 'world';
    this.far = createFarMesh(type);
    this.far.scale.setScalar(this.def.scale);
    this.far.visible = false;
    scene.add(this.far);
    this.lodFar = false;

    this.home = { x: spawn.x, z: spawn.z };
    this.spawnYaw = spawn.facing ?? 0;
    this.position = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.radius = this.def.radius;

    // Camp folk should not start — or leash back to — a spot inside their own
    // huts, totems and racks. Nudge the spawn clear, and make that its home.
    this.world.resolveBody(this.position, this.radius * 0.9);
    this.home.x = this.position.x;
    this.home.z = this.position.z;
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
    // A pack member is given a meeting point by the EnemyManager now and then;
    // it ambles there and waits until the manager lets the pack go.
    this.packMeet = null;
    // Where a walker last stood still and for how long; see wanderWorld.
    this.stuckAnchor = null;
    this.stuckTime = 0;

    this.cooldown = 0;
    this.attack = { active: false, phase: 0, landed: false, target: null };
    // A rival from an enemy tribe. EnemyManager sets and clears this; it is
    // separate from `aggroed`, which means hunting the player.
    this.rival = null;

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
    this.attack.landed = false;
    this.attack.target = null;
    this.rival = null;
    this.slowed = false;
    this.pacified = false;
    this.slowUntil = -1;
    this.pacifyUntil = -1;
    this.wanderTarget = { ...this.home };
    this.wanderWait = 1 + Math.random() * 2;
    this.packMeet = null;
    this.stuckAnchor = null;
    this.stuckTime = 0;
    this.animSpeed = 0;
    this.vitality = this.vitalityMax;
    this.dead = false;
    this.deathTimer = 0;
    this.respawnTimer = 0;
    this.dots.length = 0;
    this.model.group.visible = true;
    this.model.group.rotation.z = 0;
    this.ring.visible = true;
    this.far.visible = false;
    this.lodFar = false;
    this.setSelected(false);
    this.setHovered(false);
    this.syncTransform(0);
    // The progression system watches respawns: a raider coming back empties
    // its camp's clear set, so a camp clear has to be one clean sweep.
    this.bus.emit('enemy:respawn', { enemy: this });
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
    if (this.dormant) return false;
    this.slowed = true;
    this.slowPotency = speedMult;
    this.slowUntil = Math.max(this.slowUntil, this.time + duration);
    return true;
  }

  /** Returns false if the mob is too angry to be calmed. */
  applyPacify(duration, { aggroMult, speedMult }) {
    if (this.aggroed || this.rival || this.dormant) return false;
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
    // Nothing lands on a dormant foe. The traveller reads as a person you
    // simply cannot reach yet, not as a mob with invisible armour.
    if (this.dormant) return false;
    // A static target (the training scarecrow) cannot be brought down.
    this.vitality = Math.max(this.def.static ? 1 : 0, this.vitality - amount);
    if (!this.aggroed) {
      // Damage from another wild-camp member starts a war fight; anything
      // else (the player, a song) turns the mob against the player as before.
      if (meta.attacker && meta.attacker.kind === 'enemy') this.engageRival(meta.attacker);
      else this.provoke();
    }
    if (this.vitality <= 0) this.die(meta);
    return true;
  }

  /** A damage-over-time from a song. Re-applying the same song refreshes it. */
  applyDot({ id, base, interval = 3, ticks = 5, type = 'arcane', attacker = null, source = '' }) {
    if (this.dead || this.dormant) return false;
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
    this.rival = null;
    this.attack.target = null;
    this.state = 'idle';
    this.setSelected(false);
    this.setHovered(false);
    this.ring.visible = false;
    this.far.visible = false;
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

  /** Engage another wild-camp member from an enemy tribe. */
  engageRival(other) {
    if (!other || other === this || other.dead || other.dormant) return false;
    if (this.dead || this.dormant || this.def.static || this.aggroed || !this.tribe) return false;
    if (this.rival === other) {
      if (this.state !== 'war') this.state = 'war';
      return false;
    }
    this.rival = other;
    this.state = 'war';
    this.packMeet = null;
    this.attack.active = false;
    this.attack.phase = 0;
    this.attack.landed = false;
    this.attack.target = null;
    this.bus.emit('campwar:engage', { a: this, b: other });
    return true;
  }

  /** Drop the rival fight. goHome sends a camp-bound member back to its post. */
  clearRival(goHome = false) {
    const had = this.rival;
    this.rival = null;
    if (this.attack.active && this.attack.target && this.attack.target.kind === 'enemy') {
      this.attack.active = false;
      this.attack.phase = 0;
      this.attack.landed = false;
      this.attack.target = null;
    }
    if (had && this.state === 'war') {
      this.state = goHome ? 'return' : 'idle';
      this.wanderWait = 1 + Math.random() * 2;
    }
    return had;
  }

  beginAttack(target) {
    this.attack.active = true;
    this.attack.phase = 0;
    this.attack.landed = false;
    this.attack.target = target;
    this.bus.emit('enemy:windup', this);
  }

  /** Returns true only if this call actually turned the mob hostile. */
  provoke() {
    // A scarecrow never takes a side; leaving it calm is what keeps pacify
    // songs working on it, since a pacified mob refuses to be calmed again.
    if (this.def.static || this.aggroed || this.dormant) return false;
    // Turning on the player ends any rival fight and cancels that swing.
    if (this.attack.active && this.attack.target && this.attack.target.kind === 'enemy') {
      this.attack.active = false;
      this.attack.phase = 0;
      this.attack.landed = false;
      this.attack.target = null;
    }
    this.rival = null;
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

    // The traveller: no fight, no aggro, just errands and an exit.
    if (this.def.flees && !this.awake) {
      this.updateFlee(step, player);
      return;
    }

    const pdx = player.position.x - this.position.x;
    const pdz = player.position.z - this.position.z;
    const pDist = Math.hypot(pdx, pdz);
    const rivalDist = this.rival
      ? Math.hypot(this.rival.position.x - this.position.x, this.rival.position.z - this.position.z)
      : Infinity;
    this.lodFar = Math.min(pDist, rivalDist) > LOD_DISTANCE;

    if (player.downed && this.aggroed) {
      this.aggroed = false;
      this.state = 'return';
      this.attack.active = false;
      this.attack.target = null;
    }

    // Attack resolution runs regardless of state so a committed swing lands.
    if (this.attack.active) {
      const target = this.attack.target ?? player;
      const tdx = target.position.x - this.position.x;
      const tdz = target.position.z - this.position.z;
      const tDist = Math.hypot(tdx, tdz);
      this.attack.phase += step / this.def.windup;
      this.faceTowards(tdx, tdz, step, 6);
      if (!this.attack.landed && this.attack.phase >= 0.6) {
        this.attack.landed = true;
        if (target === player) {
          if (pDist < this.def.attackRange + 0.9 && !player.downed) {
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
        } else if (!target.dead && !target.dormant && tDist < this.def.attackRange + 0.9) {
          // Camp war blow: no player xp, no enemy:hit thud for the player.
          if (this.combat) {
            this.combat.deal(this, target, {
              base: this.def.damage,
              type: 'physical',
              source: 'camp-war',
              tags: ['melee', 'camp-war'],
            });
          } else {
            target.applyDamage(this.def.damage, {
              attacker: this,
              type: 'physical',
              source: 'camp-war',
              tags: ['melee', 'camp-war'],
            });
          }
        }
      }
      if (this.attack.phase >= 1) {
        this.attack.active = false;
        this.attack.phase = 0;
        this.attack.landed = false;
        this.attack.target = null;
        this.cooldown = this.def.attackCooldown;
      }
      this.animSpeed = 0;
      this.syncTransform(dt);
      return;
    }

    // Camp wars: a rival from an enemy tribe replaces wandering and the player chase.
    if (this.rival && !this.aggroed) {
      const rival = this.rival;
      if (rival.dead || rival.dormant) {
        this.clearRival();
      } else {
        this.state = 'war';
        if (rivalDist < this.def.attackRange) {
          // In reach: swing when ready, otherwise hold ground and face the rival.
          if (this.cooldown <= 0) this.beginAttack(rival);
          else this.faceTowards(rival.position.x - this.position.x, rival.position.z - this.position.z, step, this.def.turnRate);
        } else {
          const goal = this.routeTo(rival.position.x, rival.position.z);
          this.steerTo(goal.x, goal.z, this.currentSpeed, step);
        }
        this.syncTransform(dt);
        return;
      }
    }

    switch (this.state) {
      case 'idle': {
        if (!player.downed && pDist < this.effectiveAggroRadius) {
          // A wayfarer leaves the bard alone while she stands on the quiet
          // ground round the shrine and the measuring ring.
          if (this.roamWorld && this.world.inPeaceGround?.(player.position.x, player.position.z)) break;
          this.provoke();
          break;
        }
        this.wander(step);
        break;
      }
      case 'chase': {
        // A wayfarer has no leash; the whole vale is its ground — except the
        // quiet reserve, where it loses interest and walks off.
        if (this.roamWorld && this.world.inPeaceGround?.(player.position.x, player.position.z)) {
          this.state = 'idle';
          this.aggroed = false;
          this.attack.active = false;
          this.attack.phase = 0;
          this.wanderWait = 0.6;
          this.pickWorldPoint();
          this.bus.emit('enemy:leash', this);
          break;
        }
        if (!this.roamWorld && this.distanceFromHome > this.def.leash) {
          this.state = 'return';
          this.aggroed = false;
          this.bus.emit('enemy:leash', this);
          break;
        }
        if (pDist < this.def.attackRange && this.cooldown <= 0) {
          this.beginAttack(player);
          break;
        }
        {
          const goal = this.routeTo(player.position.x, player.position.z);
          this.steerTo(goal.x, goal.z, this.currentSpeed, step);
        }
        break;
      }
      case 'war': {
        // Rival gone: fall back to ordinary camp life.
        this.clearRival();
        break;
      }
      case 'return': {
        if (this.distanceFromHome < 1.5) {
          // Back on its own ground, a pack member may drift back toward the
          // camp over the next few minutes, so a raid never thins the camp.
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
    if (this.roamWorld) {
      this.wanderWorld(dt);
      return;
    }
    if (this.wanderWait > 0) {
      this.wanderWait -= dt;
      this.animSpeed = 0;
      return;
    }
    // A gathering pack ambles to the meeting point EnemyManager set for it and
    // waits there; the manager clears it once the pack has met or waited long
    // enough, after which each one wanders off in its own time.
    if (this.packMeet) {
      const mx = this.packMeet.x;
      const mz = this.packMeet.z;
      if (Math.hypot(mx - this.position.x, mz - this.position.z) > 1.2) {
        this.steerTo(mx, mz, Math.min(this.def.wanderSpeed * 1.6, this.currentSpeed), dt);
      } else {
        this.animSpeed = 0;
      }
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

  /** A wayfarer's walk: any clear point in the vale, camp to camp. */
  wanderWorld(dt) {
    if (this.wanderWait > 0) {
      this.wanderWait -= dt;
      this.animSpeed = 0;
      return;
    }
    const dx = this.wanderTarget.x - this.position.x;
    const dz = this.wanderTarget.z - this.position.z;
    if (Math.hypot(dx, dz) < 2.2) {
      this.pickWorldPoint();
      this.wanderWait = 1 + Math.random() * 3;
      this.stuckAnchor = null;
      this.stuckTime = 0;
      return;
    }
    const speed = Math.min(this.def.wanderSpeed, this.currentSpeed);
    const goal = this.routeTo(this.wanderTarget.x, this.wanderTarget.z);
    this.steerTo(goal.x, goal.z, speed, dt);
    // Straight-line steering can wedge a walker against a tent, a totem or a
    // house, where every step forward is pushed straight back. Standing in
    // one spot for a spell while still trying to walk means it is wedged:
    // head for a clear point nearby that leads back out into the open.
    const a = this.stuckAnchor;
    if (!a) {
      this.stuckAnchor = { x: this.position.x, z: this.position.z };
      this.stuckTime = 0;
      return;
    }
    if (Math.hypot(this.position.x - a.x, this.position.z - a.z) > 1.4) {
      this.stuckAnchor.x = this.position.x;
      this.stuckAnchor.z = this.position.z;
      this.stuckTime = 0;
      return;
    }
    this.stuckTime += dt;
    if (this.stuckTime >= 2) {
      this.stuckTime = 0;
      this.stuckAnchor = null;
      this.wanderTarget = this._nearbyWorldPoint() ?? this._pickWorldPoint();
    }
  }

  /**
   * Closest camp, village or kingdom ground the point is inside, with its
   * keep-out radius. Wayfarers walk the open vale: a destination inside a
   * settlement ends with them wedged among its props, so those are skipped.
   */
  _settlementAt(x, z) {
    const data = this.world.data;
    let best = null;
    const consider = (cx, cz, r) => {
      const d = Math.hypot(x - cx, z - cz);
      if (d < r && (!best || r - d > best.depth)) best = { x: cx, z: cz, r, depth: r - d };
    };
    for (const t of data.tribes ?? []) consider(t.x, t.z, t.radius + t.clearing + 6);
    for (const v of data.villages ?? []) consider(v.x, v.z, (v.clear ?? 30) + 6);
    const k = data.kingdom;
    if (k) consider(k.x, k.z, (k.radius ?? 100) + 6);
    return best;
  }

  _inSettlement(x, z) {
    return this._settlementAt(x, z) !== null;
  }

  /** A clear point a few metres off, leading out of a camp when inside one. */
  _nearbyWorldPoint() {
    const limit = (this.world.data?.radius ?? 500) - 25;
    const here = this._settlementAt(this.position.x, this.position.z);
    const out = here ? Math.atan2(this.position.z - here.z, this.position.x - here.x) : null;
    for (let i = 0; i < 24; i++) {
      const a = out == null ? Math.random() * TAU : out + (Math.random() - 0.5) * 1.6;
      const r = 6 + Math.random() * 9;
      const x = this.position.x + Math.cos(a) * r;
      const z = this.position.z + Math.sin(a) * r;
      if (Math.hypot(x, z) > limit) continue;
      if (this.world.insideCave(x, z, 6)) continue;
      if (this.world.inPeaceGround?.(x, z)) continue;
      if (this._legTouchesPeace(x, z)) continue;
      // The point and the middle of the leg to it must both be clear, so the
      // escape does not simply aim at the far side of the same house.
      if (this.world.isBlocked(x, z, this.radius + 0.3)) continue;
      const hx = (this.position.x + x) * 0.5;
      const hz = (this.position.z + z) * 0.5;
      if (this.world.isBlocked(hx, hz, this.radius + 0.1)) continue;
      return { x, z };
    }
    return null;
  }

  /** A random clear point in the open vale. Returns it and stores it. */
  _pickWorldPoint() {
    const limit = (this.world.data?.radius ?? 500) - 25;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * limit;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (this.world.insideCave(x, z, 6)) continue;
      if (this.world.inPeaceGround?.(x, z)) continue;
      if (this._legTouchesPeace(x, z)) continue;
      if (this._inSettlement(x, z)) continue;
      if (this.world.isBlocked(x, z, this.radius)) continue;
      this.wanderTarget = { x, z };
      return this.wanderTarget;
    }
    return this.wanderTarget;
  }

  pickWorldPoint() {
    this._pickWorldPoint();
  }

  /** True when the straight walk from here to (x, z) would cross the quiet reserve. */
  _legTouchesPeace(x, z) {
    const s = this.world.data?.peaceGround;
    if (!s || !this.world.inPeaceGround || this.world.inPeaceGround(this.position.x, this.position.z)) return false;
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) return false;
    const t = Math.max(0, Math.min(1, ((s.x - this.position.x) * dx + (s.z - this.position.z) * dz) / len2));
    const cx = this.position.x + dx * t;
    const cz = this.position.z + dz * t;
    return Math.hypot(cx - s.x, cz - s.z) < s.radius + 4;
  }

  /* ---- The traveller -------------------------------------------------- */
  /**
   * It walks the vale on its own errands and leaves the moment the bard comes
   * within its wary radius. Its sprint is read off her own speed, so no point
   * of agility and no song ever closes the gap: it is faster by definition.
   */
  updateFlee(dt, player) {
    const H = CONFIG.herald;
    const roam = this.world.data.herald?.roam ?? { x: 0, z: 0 };
    this.animSpeed = 0;

    const dx = this.position.x - player.position.x;
    const dz = this.position.z - player.position.z;
    const dist = Math.hypot(dx, dz);

    this.lodFar = dist > LOD_DISTANCE;
    if (!player.downed && dist < H.waryRadius) {
      let ax = dist > 0.001 ? dx / dist : 1;
      let az = dist > 0.001 ? dz / dist : 0;
      // Near the world's edge it runs round the rim instead of into the fog.
      const fromCentre = Math.hypot(this.position.x - roam.x, this.position.z - roam.z);
      const rim = Math.max(0, (fromCentre - H.roamRadius * 0.7) / (H.roamRadius * 0.3));
      if (rim > 0) {
        const a = Math.atan2(az, ax) + this.rimSide * rim * (Math.PI / 2);
        ax = Math.cos(a);
        az = Math.sin(a);
      }
      const speed = Math.max(H.fleeSpeed, player.speed * H.fleeLead);
      const goal = this.routeTo(this.position.x + ax * 40, this.position.z + az * 40);
      this.steerTo(goal.x, goal.z, speed, dt);
      this.syncTransform(dt);
      return;
    }

    this.wanderRoam(dt, roam);
    this.syncTransform(dt);
  }

  /** A slow walk between two points of the vale, never inside the hill. */
  wanderRoam(dt, roam) {
    const H = CONFIG.herald;
    if (this.wanderWait > 0) {
      this.wanderWait -= dt;
      this.animSpeed = 0;
      return;
    }
    const dx = this.wanderTarget.x - this.position.x;
    const dz = this.wanderTarget.z - this.position.z;
    if (Math.hypot(dx, dz) < 1.4) {
      this.pickRoamPoint(roam);
      this.wanderWait = 1 + Math.random() * 3;
      return;
    }
    const goal = this.routeTo(this.wanderTarget.x, this.wanderTarget.z);
    this.steerTo(goal.x, goal.z, H.cruise, dt);
  }

  pickRoamPoint(roam) {
    const H = CONFIG.herald;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * H.roamRadius;
      const x = roam.x + Math.cos(a) * r;
      const z = roam.z + Math.sin(a) * r;
      if (this.world.insideCave(x, z, 6)) continue;
      if (this.world.isBlocked(x, z, this.radius)) continue;
      this.wanderTarget = { x, z };
      return;
    }
    this.wanderTarget = {
      x: roam.x + (Math.random() - 0.5) * 30,
      z: roam.z + (Math.random() - 0.5) * 30,
    };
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
    this.far.position.copy(this.position);
    this.far.rotation.y = this.yaw;

    if (this.dead) return;
    this.model.group.visible = !this.lodFar;
    this.far.visible = this.lodFar;
    if (this.lodFar) return;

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
    } else if (this.rival && !this.aggroed) {
      color = RING_COLORS.war;
      opacity = 0.7;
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

  /** Compact persisted state: only what must survive a reload. */
  saveState() {
    return {
      i: this.id,
      x: Math.round(this.position.x * 10) / 10,
      z: Math.round(this.position.z * 10) / 10,
      y: Math.round(this.yaw * 100) / 100,
      h: Math.round(this.vitality),
      d: this.dead ? 1 : 0,
      r: this.dead ? Math.max(0, Math.round(this.respawnTimer)) : 0,
    };
  }

  /** Put a saved state back without a respawn teleport. */
  applyState(rec) {
    if (!rec) return;
    this.position.set(rec.x, this.world.heightAt(rec.x, rec.z), rec.z);
    this.yaw = rec.y ?? this.yaw;
    this.targetYaw = this.yaw;
    this.vitality = Math.max(0, Math.min(this.vitalityMax, rec.h ?? this.vitality));
    this.wanderTarget = { x: rec.x, z: rec.z };
    this.stuckAnchor = null;
    this.stuckTime = 0;
    if (rec.d) {
      this.dead = true;
      this.deathTimer = 0;
      this.respawnTimer = rec.r > 0 ? rec.r : (this.def.respawn ?? 45);
      this.model.group.visible = false;
      this.far.visible = false;
      this.ring.visible = false;
      return;
    }
    this.dead = false;
    this.deathTimer = 0;
    this.respawnTimer = 0;
    this.model.group.visible = true;
    this.ring.visible = true;
    this.lodFar = false;
    this.syncTransform(0);
  }

  /** Nameplate payload for the HUD. */
  getLabel() {
    const tags = [];
    if (!this.dormant) {
      if (this.pacified) tags.push({ text: 'pacified', tone: 'calm' });
      if (this.slowed) tags.push({ text: 'slowed', tone: 'slow' });
      if (this.aggroed) tags.push({ text: 'hunting you', tone: 'aggro' });
      else if (this.rival) tags.push({ text: 'at war', tone: 'aggro' });
    }
    return {
      name: this.name,
      // A dormant foe carries no wound to read: the window shows no bar.
      hideVitality: this.dormant,
      con: this.def.con,
      rank: this.def.rank,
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
