/**
 * Targeting — turns the free cursor into a selection tool.
 *
 * Picks mobs with a ray against generous bounding spheres so small, fast
 * silhouettes are still clickable, and offers keyboard selection: Q grabs the
 * nearest living mob, Tab steps through them. Selection is presentation only:
 * songs stay positional, but the target frame is how you read a mob at a glance.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';

export class Targeting {
  constructor(camera, world, enemyManager, input) {
    this.camera = camera;
    this.world = world;
    this.enemies = enemyManager;
    this.input = input;

    this.target = null;
    this.hovered = null;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.center = new THREE.Vector3();
    this.sphere = new THREE.Sphere();
    this.hitPoint = new THREE.Vector3();
    this.cursor = '';
  }

  update() {
    this.hovered = this.pick(this.input.pointer.nx, this.input.pointer.ny);

    if (this.target && (this.target.dead || !this.enemies.enemies.includes(this.target))) {
      this.target = null;
    }

    for (const enemy of this.enemies.enemies) {
      enemy.setSelected(enemy === this.target);
      enemy.setHovered(enemy === this.hovered && enemy !== this.target);
    }

    this.updateCursor(this.hovered ? 'pointer' : '');
  }

  handleClicks(clicks) {
    for (const click of clicks) {
      const hit = this.pick(click.nx, click.ny);
      this.select(hit);
    }
  }

  select(enemy) {
    if (this.target === enemy) return;
    this.target = enemy;
  }

  /** Q — the closest living mob, no cursor needed. Null clears the target. */
  selectNearest(player) {
    let best = null;
    let bestDistance = Infinity;
    for (const enemy of this.enemies.enemies) {
      if (enemy.dead) continue;
      const d = this.distanceTo(enemy, player);
      if (d > CONFIG.targeting.maxDistance) continue;
      if (d < bestDistance) {
        bestDistance = d;
        best = enemy;
      }
    }
    this.select(best);
    return best;
  }

  /** Tab — the next living mob, nearest first, wrapping round at the end. */
  cycle(player) {
    const living = this.enemies.enemies
      .filter((enemy) => !enemy.dead && this.distanceTo(enemy, player) <= CONFIG.targeting.maxDistance)
      .sort((a, b) => this.distanceTo(a, player) - this.distanceTo(b, player));
    if (!living.length) {
      this.select(null);
      return null;
    }
    const index = living.indexOf(this.target);
    const next = living[(index + 1) % living.length];
    this.select(next);
    return next;
  }

  distanceTo(enemy, player) {
    return Math.hypot(enemy.position.x - player.position.x, enemy.position.z - player.position.z);
  }

  pick(nx, ny) {
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
    this.camera.updateMatrixWorld();
    this.ndc.set(nx, ny);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    let best = null;
    let bestDistance = Infinity;
    for (const enemy of this.enemies.enemies) {
      if (enemy.dead) continue;
      const h = enemy.model.height;
      this.center.set(enemy.position.x, enemy.position.y + h * 0.5, enemy.position.z);
      this.sphere.set(
        this.center,
        Math.max(h * 0.5, enemy.radius * 1.4) * CONFIG.targeting.pickScale
      );
      const hit = this.raycaster.ray.intersectSphere(this.sphere, this.hitPoint);
      if (!hit) continue;
      const distance = hit.distanceTo(this.camera.position);
      if (distance > CONFIG.targeting.maxDistance) continue;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = enemy;
      }
    }
    return best;
  }

  updateCursor(style) {
    const canvas = this.input.canvas;
    if (!canvas || this.input.isDragging) return;
    if (this.cursor === style) return;
    this.cursor = style;
    canvas.style.cursor = style;
  }
}
