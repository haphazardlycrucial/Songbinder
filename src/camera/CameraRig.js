/**
 * CameraRig — free orbit, smooth zoom from shoulder to battlefield, and
 * collision so the view never buries itself in a tree or a cave wall.
 *
 * Yaw turns the camera about the bard; re-centring (numpad 0) eases the yaw
 * round to look along her facing, so a run that is already curving keeps its
 * shape on screen instead of jumping to a new line. Pitch sets the angle and
 * height, and is never changed by re-centring.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { angleDelta, clamp, damp } from '../core/MathUtils.js';

const C = CONFIG.camera;

/**
 * The yaw that looks the way the bard is facing. She faces (sin f, cos f) on
 * the ground, and the lens sits at `focus + (sin yaw, cos yaw) · distance`
 * looking back at her, so it looks along (-sin yaw, -cos yaw). That is her
 * heading exactly when yaw = f + π. Picking the copy nearest the lens's own
 * yaw keeps the turn within half a circle, so it is never the long way round.
 */
function facingYaw(cameraYaw, facing) {
  return cameraYaw + angleDelta(cameraYaw, facing + Math.PI);
}

export class CameraRig {
  constructor(camera, world, input) {
    this.camera = camera;
    this.world = world;
    this.input = input;

    this.yaw = 2.62;
    this.pitch = C.startPitch;
    this.distance = C.startDistance;
    this.desired = C.startDistance;
    this.actual = C.startDistance;

    this.focus = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.first = true;
    // Numpad 0 aims the lens at her facing. Only the yaw moves; pitch (the
    // angle, and with it the height) is kept. `swinging` is true while the
    // lens is coming round, and `swingVel` is its turn rate for that chase.
    this.swinging = false;
    this.swingGoal = 0;
    this.swingVel = 0;
    this.swingTime = 0;
    this._recentreRequested = false;
    this.indoor = 0; // 0 outdoors .. 1 in the room profile
  }

  /**
   * `indoor` blends the camera into the room profile: lower focus, shorter
   * reach, capped pitch and a ceiling clamp. The game sets it a few metres
   * before the door, so the blend is done by the threshold. Nothing switches
   * visibility, so walking in does not pop the roof or the walls.
   */
  /**
   * `facing` is the bard's yaw: numpad 0 looks along it, never at her back.
   * `profile` picks the room shape: the bunkhouse uses the narrow default and
   * the castle halls pass their own wider reach and pitch.
   */
  update(dt, targetPosition, indoor = false, facing = null, profile = null) {
    const I = C.indoor;
    this.indoor += ((indoor ? 1 : 0) - this.indoor) * (1 - Math.exp(-I.blendRate * dt));
    const mix = this.indoor;
    const room = profile ?? I;
    const roomReach = room.reach ?? I.reach;
    const roomPitch = room.maxPitch ?? I.maxPitch;
    const roomFocus = room.focusHeight ?? I.focusHeight;

    const { dx, dy } = this.input.consumeLookDelta();
    if (dx || dy) {
      // A drag takes the wheel: any half-finished swing is dropped.
      this.swinging = false;
      this.swingVel = 0;
      this.swingTime = 0;
      this.yaw -= dx * C.sensitivity;
      this.pitch = clamp(this.pitch + dy * C.sensitivity, C.minPitch, C.maxPitch);
    }
    // Numpad 0: bring the lens round to look along her heading. The request is
    // taken once per press, so a short hitch cannot steer the lens twice. The
    // yaw is pulled by a spring, not set: it starts from rest, never jumps, and
    // re-aims every frame, so a curve that is still rounding off is followed
    // and the lens settles behind her instead of at the heading she had at the
    // press. Pitch, and with it the height, is left where the player put it.
    if (this._recentreRequested) {
      this._recentreRequested = false;
      this.swinging = facing !== null;
      // The goal is fixed at the press. Movement is camera-relative, so as the
      // lens turns she turns with it; re-aiming every frame would chase her
      // round and spin the pair instead of keeping her run angle.
      this.swingGoal = facing !== null ? facingYaw(this.yaw, facing) : this.yaw;
      this.swingVel = 0;
      this.swingTime = 0;
    }
    if (this.swinging) {
      const delta = angleDelta(this.yaw, this.swingGoal);
      this.swingTime += dt;
      this.swingVel += (delta * C.recentreStiffness - this.swingVel * C.recentreDamping) * dt;
      this.yaw += this.swingVel * dt;
      // The pull runs its fixed time and then ends, so it can never keep
      // steering after her.
      if (this.swingTime >= C.recentreMaxTime) {
        this.swingVel = 0;
        this.swinging = false;
      }
    }
    // The stored pitch is kept: indoors the view only stops at the (blended)
    // cap, and leaving the house gives the player their angle back.
    const pitch = Math.min(this.pitch, C.maxPitch + (roomPitch - C.maxPitch) * mix);

    const wheel = this.input.consumeWheel();
    if (wheel !== 0) {
      this.desired = clamp(this.desired + wheel * C.zoomStep, C.minDistance, C.maxDistance);
    }
    this.distance = damp(this.distance, this.desired, C.distanceDamping, dt);

    const focusX = targetPosition.x;
    const focusY = targetPosition.y + C.height + (roomFocus - C.height) * mix;
    const focusZ = targetPosition.z;

    if (this.first) {
      this.focus.set(focusX, focusY, focusZ);
      this.first = false;
    } else {
      const k = 1 - Math.exp(-12 * dt);
      this.focus.x += (focusX - this.focus.x) * k;
      this.focus.y += (focusY - this.focus.y) * k;
      this.focus.z += (focusZ - this.focus.z) * k;
    }

    const cp = Math.cos(pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(pitch), Math.cos(this.yaw) * cp);

    // March outward and stop at the first obstruction. The user's zoom is
    // kept for outdoors; the room profile merely caps how far this frame
    // reaches, so the camera never has to jump at the threshold.
    const reach = Math.min(this.distance, C.maxDistance + (roomReach - C.maxDistance) * mix);

    let allowed = reach;
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      const d = (reach * i) / steps;
      const px = this.focus.x + this.dir.x * d;
      const py = this.focus.y + this.dir.y * d;
      const pz = this.focus.z + this.dir.z * d;
      const ground = this.world.heightAt(px, pz, targetPosition.y) + 0.45;
      if (py < ground || this.world.isBlocked(px, pz, 0.45, py)) {
        // No minimum here: a floor would push the lens back into the wall.
        allowed = Math.max(0.9, d - 0.5);
        break;
      }
    }

    // Walls get an exact segment test, so a fast blend or a coarse march
    // cannot step the camera through one.
    const endX = this.focus.x + this.dir.x * reach;
    const endZ = this.focus.z + this.dir.z * reach;
    const wallT = this.world.boxHit(
      this.focus.x,
      this.focus.z,
      endX,
      endZ,
      0.3,
      this.focus.y,
      this.focus.y + this.dir.y * reach
    );
    if (wallT < 1) allowed = Math.min(allowed, Math.max(0.2, reach * wallT - 0.05));

    // Snap inward instantly, ease back out.
    this.actual = allowed < this.actual ? allowed : damp(this.actual, allowed, 8, dt);

    const px = this.focus.x + this.dir.x * this.actual;
    const pz = this.focus.z + this.dir.z * this.actual;
    let py = Math.max(
      this.focus.y + this.dir.y * this.actual,
      this.world.heightAt(px, pz, targetPosition.y) + 0.5
    );
    // Under the eaves: the roof stays drawn, the camera fits beneath it.
    const ceiling = this.world.ceilingAt(px, pz, targetPosition.y);
    if (py > ceiling - I.margin) py = ceiling - I.margin;

    this.camera.position.set(px, py, pz);
    this.camera.lookAt(this.focus.x, this.focus.y + 0.1, this.focus.z);
  }

  /**
   * Look where she is facing: swing the lens round until it looks along her
   * heading, keeping the same distance and angle (and so the same height).
   * Kiting on the numpad should not need a mouse. Nothing turns her.
   */
  lookAhead() {
    // A press during an earlier swing restarts the pull from the current yaw.
    this.swingVel = 0;
    this.swingTime = 0;
    this._recentreRequested = true;
  }

  addZoom(delta) {
    this.desired = clamp(this.desired + delta, C.minDistance, C.maxDistance);
  }
}
