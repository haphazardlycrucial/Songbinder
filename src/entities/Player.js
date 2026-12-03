/**
 * Player — movement, vitality and respawn. Owns the bard model.
 * Movement is camera-relative; the camera's yaw is passed in each frame.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { angleDamp, clamp } from '../core/MathUtils.js';
import { createPlayerModel } from './PlayerModel.js';
import { WORLD_DATA } from '../world/WorldData.js';
import { combatStats, createPrimaries, deriveStats, normalizePrimaries } from '../systems/StatData.js';

const P = CONFIG.player;

export class Player {
  constructor(scene, world, bus) {
    this.world = world;
    this.bus = bus;
    this.model = createPlayerModel();
    scene.add(this.model.group);

    this.position = new THREE.Vector3(
      WORLD_DATA.spawn.x,
      world.heightAt(WORLD_DATA.spawn.x, WORLD_DATA.spawn.z),
      WORLD_DATA.spawn.z
    );
    this.velocity = new THREE.Vector3();
    this.vy = 0;
    this.grounded = true;
    this.yaw = 2.62;
    this.targetYaw = this.yaw;
    // Set for one frame by Game when the player right-drags; null means
    // "face the direction of travel" instead.
    this.overrideYaw = null;

    this.kind = 'player';
    // Attributes are the source; derived combat and song stats are rebuilt
    // whenever the character sheet spends a point.
    this.primaries = createPrimaries();
    this.derived = deriveStats(this.primaries);
    this.stats = combatStats(this.derived);
    this.songStats = this.buildSongStats();
    this.vitality = this.derived.maxVitality;
    this.maxVitality = this.derived.maxVitality;
    this.downed = false;
    this.downedTimer = 0;

    this.time = 0;
    this.lastHitAt = -99;
    this.lastDamageAt = -99;
    this.singing = false;

    // Written by SongSystem; everything else reads it.
    this.modifiers = { moveSpeed: 1 };

    this.syncModel();
  }

  get speed() {
    return P.speed * this.derived.moveMult * this.modifiers.moveSpeed;
  }

  get speedRatio() {
    return Math.hypot(this.velocity.x, this.velocity.z) / P.speed;
  }

  get inCombat() {
    return this.time - this.lastDamageAt < 6;
  }

  buildSongStats() {
    const d = this.derived;
    return {
      castTimeMult: d.castTimeMult,
      durationMult: 1,
      radiusMult: d.radiusMult,
      potencyMult: d.songPower,
      pacifyMult: d.pacifyMult,
      fizzleChance: d.fizzleChance,
    };
  }

  /** Spend attributes from the character sheet. Rebuilds every derived number. */
  setPrimaries(next) {
    const beforeMax = this.maxVitality;
    this.primaries = normalizePrimaries(next);
    this.derived = deriveStats(this.primaries);
    this.stats = combatStats(this.derived);
    this.songStats = this.buildSongStats();
    this.maxVitality = this.derived.maxVitality;
    if (!this.downed) {
      const gain = Math.max(0, this.maxVitality - beforeMax);
      this.vitality = Math.min(this.maxVitality, this.vitality + gain);
    }
    this.bus.emit('player:stats-changed', {
      primaries: { ...this.primaries },
      derived: this.derived,
    });
  }

  update(dt, input, cameraYaw) {
    this.time += dt;

    if (this.downed) {
      this.downedTimer -= dt;
      this.model.setAnim(dt, { speedRatio: 0, singing: false, grounded: true, downed: true });
      this.syncModel();
      if (this.downedTimer <= 0) this.respawn();
      return;
    }

    // --- Camera-relative movement ---------------------------------------
    const bind = CONFIG.controls;
    const ax = input.axis(bind.left, bind.right);
    let az = input.axis(bind.back, bind.forward);
    // Autorun is just "hold forward", so a hand on the keys overrides it.
    if (input.autorun) az = Math.max(az, 1);
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let wishX = forwardX * az + rightX * ax;
    let wishZ = forwardZ * az + rightZ * ax;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    } else {
      wishX = 0;
      wishZ = 0;
    }

    const targetSpeed = wishLen > 0 ? this.speed : 0;
    const k = 1 - Math.exp(-P.acceleration * dt);
    this.velocity.x += (wishX * targetSpeed - this.velocity.x) * k;
    this.velocity.z += (wishZ * targetSpeed - this.velocity.z) * k;
    if (Math.abs(this.velocity.x) < 0.02) this.velocity.x = 0;
    if (Math.abs(this.velocity.z) < 0.02) this.velocity.z = 0;

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.world.resolveBody(this.position, P.radius);

    // --- Ground and jumping ---------------------------------------------
    const ground = this.world.heightAt(this.position.x, this.position.z);
    if (this.grounded && input.anyPressed(...bind.jump)) {
      this.vy = P.jumpVelocity;
      this.grounded = false;
    }
    this.vy -= P.gravity * dt;
    this.position.y += this.vy * dt;
    if (this.position.y <= ground) {
      this.position.y = ground;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // --- Facing ----------------------------------------------------------
    // A right-drag steers her directly; otherwise she faces where she walks.
    if (this.overrideYaw !== null) {
      this.targetYaw = this.overrideYaw;
      this.yaw = angleDamp(this.yaw, this.overrideYaw, P.turnRate * 2, dt);
      this.overrideYaw = null;
    } else {
      if (wishLen > 0.001) this.targetYaw = Math.atan2(wishX, wishZ);
      this.yaw = angleDamp(this.yaw, this.targetYaw, P.turnRate, dt);
    }

    // --- Out-of-combat regeneration (quality of life, not free healing) --
    if (this.time - this.lastDamageAt > P.regenDelay && this.vitality < this.maxVitality) {
      this.vitality = Math.min(this.maxVitality, this.vitality + this.derived.regen * dt);
    }

    if (this.vitality <= 0) this.goDown();

    this.model.setAnim(dt, {
      speedRatio: clamp(this.speedRatio, 0, 1.6),
      singing: this.singing,
      grounded: this.grounded,
      downed: false,
    });
    this.syncModel();
  }

  /** Turn her to face a heading for this frame (right-drag steering). */
  faceHeading(yaw) {
    this.overrideYaw = yaw;
  }

  syncModel() {
    this.model.group.position.set(this.position.x, this.position.y, this.position.z);
    this.model.group.rotation.y = this.yaw;
  }

  /** Called by systems/Damage.js. Returns false when the hit is ignored. */
  applyDamage(amount, meta = {}) {
    if (this.downed) return false;
    if (this.time - this.lastHitAt < 0.22) return false; // brief global i-frames
    this.lastHitAt = this.time;
    this.lastDamageAt = this.time;
    this.vitality = Math.max(0, this.vitality - amount);
    this.bus.emit('player:damage', {
      amount,
      vitality: this.vitality,
      source: meta.source ?? null,
      meta,
    });
    if (this.vitality <= 0) this.goDown();
    return true;
  }

  goDown() {
    if (this.downed) return;
    this.downed = true;
    this.downedTimer = P.downedDuration;
    this.vitality = 0;
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.bus.emit('player:downed', {});
  }

  heal(amount) {
    this.vitality = Math.min(this.maxVitality, this.vitality + amount);
  }

  respawn() {
    this.position.set(WORLD_DATA.respawn.x, 0, WORLD_DATA.respawn.z);
    this.position.y = this.world.heightAt(this.position.x, this.position.z);
    this.vitality = this.maxVitality;
    this.downed = false;
    this.downedTimer = 0;
    this.vy = 0;
    this.velocity.set(0, 0, 0);
    this.yaw = 2.62;
    this.targetYaw = this.yaw;
    this.overrideYaw = null;
    this.lastDamageAt = -99;
    this.syncModel();
    this.bus.emit('player:respawned', {});
  }

  /** Snap back to the spawn shrine (used by the pause menu's restart). */
  reset() {
    this.vitality = this.maxVitality;
    this.downed = false;
    this.lastDamageAt = -99;
    this.respawn();
  }
}
