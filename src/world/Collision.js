/**
 * Collision — one authority for solid things: circular props, axis-aligned
 * boxes (walls, furniture) and the cave wall ring.
 * Bodies are circles on the XZ plane; terrain height handles the vertical.
 */
import { clamp } from '../core/MathUtils.js';

export class Collision {
  constructor(worldRadius) {
    this.circles = [];
    this.boxes = [];
    this.rings = [];
    this.worldRadius = worldRadius;
  }

  /** Returns the circle so a caller that owns it (a felled tree) can remove it. */
  addCircle(x, z, r, tag = 'prop') {
    const circle = { x, z, r, tag };
    this.circles.push(circle);
    return circle;
  }

  removeCircle(circle) {
    const i = this.circles.indexOf(circle);
    if (i >= 0) this.circles.splice(i, 1);
  }

  /**
   * Half-extents in X and Z, centred on (x, z). `blocksCamera` is false for
   * low furniture: it stops a body but the camera looks over it.
   */
  addBox(x, z, hx, hz, tag = 'prop', blocksCamera = true) {
    const box = { x, z, hx, hz, tag, blocksCamera };
    this.boxes.push(box);
    return box;
  }

  removeBox(box) {
    const i = this.boxes.indexOf(box);
    if (i >= 0) this.boxes.splice(i, 1);
  }

  /**
   * Exact first hit along a segment against the boxes, as a fraction 0..1.
   * Used by the camera: a coarse march can step over a thin wall, and a wall
   * you can see through is worse than any pop.
   */
  boxHit(x0, z0, x1, z1, radius = 0.2) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    let best = 1;

    for (const b of this.boxes) {
      if (b.blocksCamera === false) continue;
      const minX = b.x - b.hx - radius;
      const maxX = b.x + b.hx + radius;
      const minZ = b.z - b.hz - radius;
      const maxZ = b.z + b.hz + radius;
      let tmin = 0;
      let tmax = best;

      if (Math.abs(dx) < 1e-6) {
        if (x0 < minX || x0 > maxX) continue;
      } else {
        let t1 = (minX - x0) / dx;
        let t2 = (maxX - x0) / dx;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
      }

      if (Math.abs(dz) < 1e-6) {
        if (z0 < minZ || z0 > maxZ) continue;
      } else {
        let t1 = (minZ - z0) / dz;
        let t2 = (maxZ - z0) / dz;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
      }

      if (tmin <= tmax && tmin < best) best = tmin;
    }
    return best;
  }

  addRing({ x, z, inner, outer, doorAngle, doorHalfWidth }) {
    this.rings.push({ x, z, inner, outer, doorAngle, doorHalfWidth });
  }

  /** True if a point (with radius) is inside solid geometry. Used by the camera. */
  blocked(x, z, radius = 0.2) {
    for (const c of this.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const rr = c.r + radius;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    for (const b of this.boxes) {
      if (b.blocksCamera === false) continue;
      if (Math.abs(x - b.x) < b.hx + radius && Math.abs(z - b.z) < b.hz + radius) return true;
    }
    for (const ring of this.rings) {
      const dx = x - ring.x;
      const dz = z - ring.z;
      const d = Math.hypot(dx, dz);
      if (d > ring.inner - radius && d < ring.outer + radius) {
        if (!this.inDoorway(ring, Math.atan2(dz, dx))) return true;
      }
    }
    return false;
  }

  inDoorway(ring, angle) {
    let diff = (angle - ring.doorAngle) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) < ring.doorHalfWidth * 0.92;
  }

  /** Push a circular body out of anything solid. Two passes settles corners. */
  resolve(pos, radius) {
    let moved = false;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.circles) {
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const min = c.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
        moved = true;
      }

      for (const b of this.boxes) {
        // Nearest point on the box to the body centre.
        const cx = clamp(pos.x, b.x - b.hx, b.x + b.hx);
        const cz = clamp(pos.z, b.z - b.hz, b.z + b.hz);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;

        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = (radius - d) / d;
          pos.x += dx * push;
          pos.z += dz * push;
        } else {
          // Centre is inside: leave by the nearest face.
          const left = pos.x - (b.x - b.hx);
          const right = b.x + b.hx - pos.x;
          const near = pos.z - (b.z - b.hz);
          const far = b.z + b.hz - pos.z;
          const least = Math.min(left, right, near, far);
          if (least === left) pos.x = b.x - b.hx - radius;
          else if (least === right) pos.x = b.x + b.hx + radius;
          else if (least === near) pos.z = b.z - b.hz - radius;
          else pos.z = b.z + b.hz + radius;
        }
        moved = true;
      }

      for (const ring of this.rings) {
        const dx = pos.x - ring.x;
        const dz = pos.z - ring.z;
        const d = Math.hypot(dx, dz) || 0.0001;
        if (this.inDoorway(ring, Math.atan2(dz, dx))) continue;
        if (d < ring.inner - radius || d > ring.outer + radius) continue;

        const mid = (ring.inner + ring.outer) * 0.5;
        const target = d < mid ? ring.inner - radius : ring.outer + radius;
        const nx = dx / d;
        const nz = dz / d;
        pos.x = ring.x + nx * target;
        pos.z = ring.z + nz * target;
        moved = true;
      }
    }

    // World edge: a soft circular wall hidden by the treeline and fog.
    const d = Math.hypot(pos.x, pos.z);
    const limit = this.worldRadius - radius;
    if (d > limit) {
      pos.x = (pos.x / d) * limit;
      pos.z = (pos.z / d) * limit;
      moved = true;
    }
    return moved;
  }
}
