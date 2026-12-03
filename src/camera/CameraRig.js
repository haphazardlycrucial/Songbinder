/**
 * CameraRig — free orbit, smooth zoom from shoulder to battlefield, and
 * collision so the view never buries itself in a tree or a cave wall.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { clamp, damp } from '../core/MathUtils.js';

const C = CONFIG.camera;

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
    this.indoor = 0; // 0 outdoors .. 1 in the room profile
  }

  /**
   * `indoor` blends the camera into the room profile: lower focus, shorter
   * reach, capped pitch and a ceiling clamp. The game sets it a few metres
   * before the door, so the blend is done by the threshold. Nothing switches
   * visibility, so walking in does not pop the roof or the walls.
   */
  update(dt, targetPosition, indoor = false) {
    const I = C.indoor;
    this.indoor += ((indoor ? 1 : 0) - this.indoor) * (1 - Math.exp(-I.blendRate * dt));
    const mix = this.indoor;

    const { dx, dy } = this.input.consumeLookDelta();
    if (dx || dy) {
      this.yaw -= dx * C.sensitivity;
      this.pitch = clamp(this.pitch + dy * C.sensitivity, C.minPitch, C.maxPitch);
    }
    // The stored pitch is kept: indoors the view only stops at the (blended)
    // cap, and leaving the house gives the player their angle back.
    const pitch = Math.min(this.pitch, C.maxPitch + (I.maxPitch - C.maxPitch) * mix);

    const wheel = this.input.consumeWheel();
    if (wheel !== 0) {
      this.desired = clamp(this.desired + wheel * C.zoomStep, C.minDistance, C.maxDistance);
    }
    this.distance = damp(this.distance, this.desired, C.distanceDamping, dt);

    const focusX = targetPosition.x;
    const focusY = targetPosition.y + C.height + (I.focusHeight - C.height) * mix;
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
    const reach = Math.min(this.distance, C.maxDistance + (I.reach - C.maxDistance) * mix);

    let allowed = reach;
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      const d = (reach * i) / steps;
      const px = this.focus.x + this.dir.x * d;
      const py = this.focus.y + this.dir.y * d;
      const pz = this.focus.z + this.dir.z * d;
      const ground = this.world.heightAt(px, pz) + 0.45;
      if (py < ground || this.world.isBlocked(px, pz, 0.45)) {
        // No minimum here: a floor would push the lens back into the wall.
        allowed = Math.max(0.9, d - 0.5);
        break;
      }
    }

    // Walls get an exact segment test, so a fast blend or a coarse march
    // cannot step the camera through one.
    const endX = this.focus.x + this.dir.x * reach;
    const endZ = this.focus.z + this.dir.z * reach;
    const wallT = this.world.boxHit(this.focus.x, this.focus.z, endX, endZ, 0.3);
    if (wallT < 1) allowed = Math.min(allowed, Math.max(0.2, reach * wallT - 0.05));

    // Snap inward instantly, ease back out.
    this.actual = allowed < this.actual ? allowed : damp(this.actual, allowed, 8, dt);

    const px = this.focus.x + this.dir.x * this.actual;
    const pz = this.focus.z + this.dir.z * this.actual;
    let py = Math.max(
      this.focus.y + this.dir.y * this.actual,
      this.world.heightAt(px, pz) + 0.5
    );
    // Under the eaves: the roof stays drawn, the camera fits beneath it.
    const ceiling = this.world.ceilingAt(px, pz);
    if (py > ceiling - I.margin) py = ceiling - I.margin;

    this.camera.position.set(px, py, pz);
    this.camera.lookAt(this.focus.x, this.focus.y + 0.1, this.focus.z);
  }

  addZoom(delta) {
    this.desired = clamp(this.desired + delta, C.minDistance, C.maxDistance);
  }
}
