/**
 * Lighting — sun, ambient fill and cave torches.
 * The sun's shadow camera follows the player so a modest shadow map
 * still reads crisply at close third-person range.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';

export class Lighting {
  constructor(scene) {
    this.scene = scene;

    this.hemi = new THREE.HemisphereLight(
      CONFIG.world.hemiSky,
      CONFIG.world.hemiGround,
      CONFIG.world.hemiIntensity
    );
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(CONFIG.world.sunColor, CONFIG.world.sunIntensity);
    this.sun.castShadow = true;
    this.sun.target.position.set(0, 0, 0);
    scene.add(this.sun.target);

    const extent = CONFIG.world.shadowExtent;
    const cam = this.sun.shadow.camera;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = 220;
    cam.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(CONFIG.world.shadowMapSize, CONFIG.world.shadowMapSize);
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.06;
    scene.add(this.sun);

    this.torches = [];
    this._focus = new THREE.Vector3();
    this.time = 0;
  }

  addTorch({ x, y, z, color = '#ffb867', intensity = 22, distance = 26 }) {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    this.scene.add(light);
    const torch = { light, baseIntensity: intensity, seed: Math.random() * 100, mesh: null };
    this.torches.push(torch);
    return torch;
  }

  /**
   * Adopt a moment of the day: colours, intensities and where the sun hangs.
   * The shadow frustum still follows the player, so the map stays crisp.
   */
  applySky(sky) {
    this.sun.color.set(sky.sunColor);
    this.sun.intensity = sky.sunIntensity;
    this.hemi.color.set(sky.hemiSky);
    this.hemi.groundColor.set(sky.hemiGround);
    this.hemi.intensity = sky.hemiIntensity;
    this._sunDir = sky.sunDir;
  }

  update(dt, focus) {
    this.time += dt;
    if (focus) this._focus.copy(focus);

    // Keep the shadow frustum centred on the action, and the sun on its arc.
    const dir = this._sunDir || { x: 0.58, y: 0.76, z: 0.29 };
    this.sun.position.set(
      this._focus.x + dir.x * 110,
      this._focus.y + dir.y * 130,
      this._focus.z + dir.z * 110
    );
    this.sun.target.position.copy(this._focus);
    this.sun.target.updateMatrixWorld();

    for (const t of this.torches) {
      const flicker =
        0.82 +
        Math.sin(this.time * 7.3 + t.seed) * 0.08 +
        Math.sin(this.time * 13.1 + t.seed * 2.1) * 0.05;
      t.light.intensity = t.baseIntensity * flicker;
      if (t.mesh) t.mesh.material.emissiveIntensity = 0.9 + flicker * 0.5;
    }
  }
}
