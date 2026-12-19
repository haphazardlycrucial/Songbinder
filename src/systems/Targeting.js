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
  constructor(camera, world, enemyManager, input, critters = null) {
    this.camera = camera;
    this.world = world;
    this.enemies = enemyManager;
    this.critters = critters;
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

    if (!this.isValidTarget(this.target)) this.target = null;

    for (const enemy of this.enemies.enemies) {
      enemy.setSelected(enemy === this.target);
      enemy.setHovered(enemy === this.hovered && enemy !== this.target);
    }
    this.critters?.setSelected(this.target?.kind === 'critter' ? this.target : null);
    this.critters?.setHovered(this.hovered?.kind === 'critter' ? this.hovered : null);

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

  /** Everything alive the player may choose: mobs, then nearby critters. */
  selectables() {
    const list = [];
    for (const enemy of this.enemies.enemies) if (!enemy.dead) list.push(enemy);
    for (const c of this.critters?.list ?? []) if (c.visible && !c.dead) list.push(c);
    return list;
  }

  isValidTarget(target) {
    if (!target || target.dead) return false;
    if (target.kind === 'critter') {
      return !!this.critters && this.critters.list.includes(target) && target.visible;
    }
    return this.enemies.enemies.includes(target);
  }

  /** Q — the closest living thing, no cursor needed. Null clears the target. */
  selectNearest(player) {
    let best = null;
    let bestDistance = Infinity;
    for (const candidate of this.selectables()) {
      const d = this.distanceTo(candidate, player);
      if (d > CONFIG.targeting.maxDistance) continue;
      if (d < bestDistance) {
        bestDistance = d;
        best = candidate;
      }
    }
    this.select(best);
    return best;
  }

  /** Tab — the next living thing, nearest first, wrapping round at the end. */
  cycle(player) {
    const living = this.selectables()
      .filter((candidate) => this.distanceTo(candidate, player) <= CONFIG.targeting.maxDistance)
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

  distanceTo(target, player) {
    return Math.hypot(target.position.x - player.position.x, target.position.z - player.position.z);
  }

  pick(nx, ny) {
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
    this.camera.updateMatrixWorld();
    this.ndc.set(nx, ny);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    let best = null;
    let bestDistance = Infinity;
    const consider = (candidate) => {
      const h = candidate.height ?? candidate.model?.height ?? 0.5;
      const baseY = candidate.position.y ?? candidate.y ?? 0;
      this.center.set(candidate.position.x, baseY + h * 0.5, candidate.position.z);
      this.sphere.set(
        this.center,
        Math.max(h * 0.5, (candidate.radius ?? 0.4) * 1.4) * CONFIG.targeting.pickScale
      );
      const hit = this.raycaster.ray.intersectSphere(this.sphere, this.hitPoint);
      if (!hit) return;
      const distance = hit.distanceTo(this.camera.position);
      if (distance > CONFIG.targeting.maxDistance) return;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate;
      }
    };
    for (const enemy of this.enemies.enemies) if (!enemy.dead) consider(enemy);
    for (const c of this.critters?.list ?? []) if (c.visible && !c.dead) consider(c);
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
