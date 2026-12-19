/**
 * Player — movement, vitality and respawn. Owns the bard model.
 * Movement is camera-relative; the camera's yaw is passed in each frame.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { angleDamp, angleDelta, clamp } from '../core/MathUtils.js';
import { createPlayerModel } from './PlayerModel.js';
import { WORLD_DATA } from '../world/WorldData.js';
import { FREE_POINTS, combatStats, createPrimaries, deriveStats, normalizePrimaries } from '../systems/StatData.js';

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
    // Free look: a left-drag holds the movement frame at the yaw where the
    // drag began, so the lens can swing while she keeps her line.
    this.lookFrame = null;
    // Autorun runs forward. Back turns her round; letting go of back keeps
    // her running that way until forward is pressed again.
    this.autorunFlipped = false;
    this.autorunBackHeld = false;
    // The mouse chord walks her forward and lets the drag steer. The angle
    // between her facing and the view is held from the moment the chord goes
    // down, so the first step never veers; a camera swing turns both by the
    // same amount.
    this.chordHeld = false;
    this.chordView = 0;

    this.kind = 'player';
    // Attributes are the source; derived combat and song stats are rebuilt
    // whenever the character sheet spends a point. `level` (and the points it
    // has earned) is written by systems/Progression.js; the sheet spends them.
    this.level = 1;
    this.bonusPoints = 0;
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

  /** Creation points plus one per level gained. The only point budget. */
  get pointBudget() {
    return FREE_POINTS + this.bonusPoints;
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

  /**
   * Set the level (and therefore the point budget). Progression is the only
   * caller; a reload restores the level through this same path, so a saved
   * character can never arrive with fewer points than its level earned.
   */
  setLevel(level) {
    const next = Math.max(1, Math.floor(Number(level) || 1));
    this.level = next;
    this.bonusPoints = next - 1;
    // Re-normalise the spread against the new budget (a save made at a lower
    // level still has to fit, and one made at a higher level may spend more).
    this.setPrimaries({ ...this.primaries });
  }

  /** Spend attributes from the character sheet. Rebuilds every derived number. */
  setPrimaries(next) {
    const beforeMax = this.maxVitality;
    this.primaries = normalizePrimaries(next, this.pointBudget);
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
    // Autorun is just "hold forward". Forward is a manual takeover that also
    // turns her away from the camera again; back turns her round, and letting
    // go of back keeps her running that way until forward is pressed. "/" or
    // a double tap of a forward key turns autorun itself off.
    if (input.autorun) {
      if (az > 0) this.autorunFlipped = false;
      else if (this.autorunBackHeld && az === 0) this.autorunFlipped = true;
      this.autorunBackHeld = az < 0;
      if (az === 0) az = this.autorunFlipped ? -1 : 1;
    } else {
      this.autorunFlipped = false;
      this.autorunBackHeld = false;
    }
    // Both mouse buttons held is the same "hold forward".
    if (input.chordHeld()) az = Math.max(az, 1);
    const chord = input.chordHeld();
    if (chord && !this.chordHeld) {
      this.chordView = angleDelta(cameraYaw, this.yaw);
    }
    this.chordHeld = chord;
    // A left-drag is free look. The run keeps the frame it had when the drag
    // began; changing the keys afterwards hands control back to the new view.
    // A right-drag is the moving hand: it drops the free-look frame, so the
    // run follows the view again and she turns with it.
    if (input.isRightDragging) {
      this.lookFrame = null;
    } else if (input.isLeftDragging) {
      if (!this.lookFrame) this.lookFrame = { yaw: cameraYaw, ax, az };
      this.lookFrame.ax = ax;
      this.lookFrame.az = az;
    } else if (this.lookFrame && (ax !== this.lookFrame.ax || az !== this.lookFrame.az)) {
      this.lookFrame = null;
    }
    const frameYaw = this.lookFrame ? this.lookFrame.yaw : cameraYaw;

    const forwardX = -Math.sin(frameYaw);
    const forwardZ = -Math.cos(frameYaw);
    const rightX = Math.cos(frameYaw);
    const rightZ = -Math.sin(frameYaw);

    let wishX = forwardX * az + rightX * ax;
    let wishZ = forwardZ * az + rightZ * ax;
    let wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    } else {
      wishX = 0;
      wishZ = 0;
    }
    // Both buttons walk her forward along her own facing. The drag steers
    // that facing, so the walk follows the camera swing (see Facing below).
    if (input.chordHeld()) {
      wishX = Math.sin(this.yaw);
      wishZ = Math.cos(this.yaw);
      wishLen = 1;
    }

    const targetSpeed = wishLen > 0 ? this.speed : 0;
    const k = 1 - Math.exp(-P.acceleration * dt);
    this.velocity.x += (wishX * targetSpeed - this.velocity.x) * k;
    this.velocity.z += (wishZ * targetSpeed - this.velocity.z) * k;
    if (Math.abs(this.velocity.x) < 0.02) this.velocity.x = 0;
    if (Math.abs(this.velocity.z) < 0.02) this.velocity.z = 0;

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.world.resolveBody(this.position, P.radius, this.position.y);

    // --- Ground and jumping ---------------------------------------------
    // Pass her feet height so stacked castle floors pick the level she is on.
    const ground = this.world.heightAt(this.position.x, this.position.z, this.position.y);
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
    // She faces where she walks. Dragging a mouse button only turns the lens;
    // it never turns her.
    if (input.chordHeld()) {
      // The chord keeps the angle she held to the view when the buttons went
      // down; swinging the camera therefore turns her by the same amount,
      // and the walk follows. This is the steering wheel of the run.
      this.targetYaw = cameraYaw + this.chordView;
    } else if (wishLen > 0.001) {
      this.targetYaw = Math.atan2(wishX, wishZ);
    } else if (input.isRightDragging) {
      // Standing, the right button is the turning hand: she faces the way the
      // camera looks, so a turn in place needs no movement key.
      this.targetYaw = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
    }
    this.yaw = angleDamp(this.yaw, this.targetYaw, P.turnRate, dt);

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
    this.lookFrame = null;
    this.autorunFlipped = false;
    this.autorunBackHeld = false;
    this.chordHeld = false;
    this.chordView = 0;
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
