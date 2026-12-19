/**
 * Collision — one authority for solid things: circular props, axis-aligned
 * boxes (walls, furniture) and the cave wall ring.
 * Bodies are circles on the XZ plane; terrain height handles the vertical.
 *
 * Circles live in a uniform hash grid (12 m cells). The world carries a few
 * thousand trees and huts, and every enemy asks "what am I touching?" every
 * frame; scanning the whole list would be the frame's biggest cost. A query
 * looks at nine cells and nothing else, with no allocation.
 */
import { clamp } from '../core/MathUtils.js';

const CELL = 12;
// A standing body is a little under two metres tall. Colliders with a `bottom`
// above the feet (an upper-floor wall or a balcony rail) are skipped when the
// body fits underneath them.
const BODY_CLEARANCE = 1.55;
// Keys are integers, not strings: a query builds nine keys a frame, and a
// template string per cell would churn the heap. The offsets keep negative
// cell coordinates distinct; the world only ever needs a few hundred cells.
const KEY_OFFSET = 32768;
const KEY_STRIDE = 65536;

function cellKey(cx, cz) {
  return (cx + KEY_OFFSET) * KEY_STRIDE + (cz + KEY_OFFSET);
}

export class Collision {
  constructor(worldRadius) {
    this.circles = [];
    this.boxes = [];
    this.orientedBoxes = [];
    this.rings = [];
    this.worldRadius = worldRadius;
    this.cell = CELL;
    this.grid = new Map();
  }

  /** The bucket for one cell. Created on first use, deleted when empty. */
  bucket(cx, cz, create = false) {
    const key = cellKey(cx, cz);
    let list = this.grid.get(key);
    if (!list && create) {
      list = [];
      this.grid.set(key, list);
    }
    return list;
  }

  /** Returns the circle so a caller that owns it (a felled tree) can remove it. */
  addCircle(x, z, r, tag = 'prop') {
    const circle = { x, z, r, tag };
    this.circles.push(circle);
    this.bucket(Math.floor(x / CELL), Math.floor(z / CELL), true).push(circle);
    return circle;
  }

  removeCircle(circle) {
    const i = this.circles.indexOf(circle);
    if (i >= 0) this.circles.splice(i, 1);
    const cx = Math.floor(circle.x / CELL);
    const cz = Math.floor(circle.z / CELL);
    const list = this.bucket(cx, cz);
    if (!list) return;
    const j = list.indexOf(circle);
    if (j >= 0) list.splice(j, 1);
    if (!list.length) this.grid.delete(cellKey(cx, cz));
  }

  /**
   * Half-extents in X and Z, centred on (x, z). `blocksCamera` is false for
   * low furniture: it stops a body but the camera looks over it. `top` is the
   * world height a body must clear to pass over it; fences use this so a jump
   * can carry the player over them, while walls keep the default of no top.
   */
  addBox(x, z, hx, hz, tag = 'prop', blocksCamera = true, top = Infinity, bottom = -Infinity) {
    const box = { x, z, hx, hz, tag, blocksCamera, top, bottom };
    this.boxes.push(box);
    return box;
  }

  removeBox(box) {
    const i = this.boxes.indexOf(box);
    if (i >= 0) this.boxes.splice(i, 1);
  }

  /**
   * A box rotated around Y by `ry` (the same yaw as Object3D.rotation.y).
   * Village buildings and wall segments sit at arbitrary lane angles, so they
   * need their own footprint rather than a loose axis-aligned wrapper.
   */
  addObb(x, z, hx, hz, ry, tag = 'prop', blocksCamera = true, top = Infinity, bottom = -Infinity) {
    const box = {
      x,
      z,
      hx,
      hz,
      cos: Math.cos(ry),
      sin: Math.sin(ry),
      tag,
      blocksCamera,
      top,
      bottom,
    };
    this.orientedBoxes.push(box);
    return box;
  }

  /**
   * Exact first hit along a segment against the boxes, as a fraction 0..1.
   * Used by the camera: a coarse march can step over a thin wall, and a wall
   * you can see through is worse than any pop.
   */
  boxHit(x0, z0, x1, z1, radius = 0.2, y0 = null, y1 = null) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    let best = 1;
    const lowY = y0 == null ? null : Math.min(y0, y1 ?? y0);
    const highY = y0 == null ? null : Math.max(y0, y1 ?? y0);
    const skipsY = (b) =>
      lowY !== null && (highY < b.bottom - 0.15 || lowY > b.top + 0.15);

    const slab = (b, ox, oz, ddx, ddz) => {
      const minX = b.x - b.hx - radius;
      const maxX = b.x + b.hx + radius;
      const minZ = b.z - b.hz - radius;
      const maxZ = b.z + b.hz + radius;
      let tmin = 0;
      let tmax = best;
      if (Math.abs(ddx) < 1e-6) {
        if (ox < minX || ox > maxX) return;
      } else {
        let t1 = (minX - ox) / ddx;
        let t2 = (maxX - ox) / ddx;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
      }
      if (Math.abs(ddz) < 1e-6) {
        if (oz < minZ || oz > maxZ) return;
      } else {
        let t1 = (minZ - oz) / ddz;
        let t2 = (maxZ - oz) / ddz;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
      }
      if (tmin <= tmax && tmin < best) best = tmin;
    };

    for (const b of this.boxes) {
      if (b.blocksCamera === false || skipsY(b)) continue;
      slab(b, x0, z0, dx, dz);
    }
    for (const b of this.orientedBoxes) {
      if (b.blocksCamera === false || skipsY(b)) continue;
      const px = x0 - b.x;
      const pz = z0 - b.z;
      slab(
        { x: 0, z: 0, hx: b.hx, hz: b.hz },
        px * b.cos - pz * b.sin,
        px * b.sin + pz * b.cos,
        dx * b.cos - dz * b.sin,
        dx * b.sin + dz * b.cos
      );
    }
    return best;
  }

  addRing({ x, z, inner, outer, doorAngle = 0, doorHalfWidth = 0, doors = null, top = Infinity, bottom = -Infinity }) {
    this.rings.push({ x, z, inner, outer, doorAngle, doorHalfWidth, doors, top, bottom });
  }

  /**
   * True if a point (with radius) is inside solid geometry. Used by the camera.
   * The nine-cell window is always enough: the largest circle plus the largest
   * camera radius is under 6 m, half a cell's span.
   */
  blocked(x, z, radius = 0.2, y = null) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = this.bucket(gx, gz);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          const dx = x - c.x;
          const dz = z - c.z;
          const rr = c.r + radius;
          if (dx * dx + dz * dz < rr * rr) return true;
        }
      }
    }
    const skipsY = (b) => y !== null && (y > b.top + 0.18 || y < b.bottom - 0.18);
    for (const b of this.boxes) {
      if (b.blocksCamera === false || skipsY(b)) continue;
      if (Math.abs(x - b.x) < b.hx + radius && Math.abs(z - b.z) < b.hz + radius) return true;
    }
    for (const b of this.orientedBoxes) {
      if (b.blocksCamera === false || skipsY(b)) continue;
      const dx = x - b.x;
      const dz = z - b.z;
      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;
      if (Math.abs(lx) < b.hx + radius && Math.abs(lz) < b.hz + radius) return true;
    }
    for (const ring of this.rings) {
      if (y !== null && (y > ring.top + 0.18 || y < ring.bottom - 0.18)) continue;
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
    const check = (doorAngle, doorHalfWidth) => {
      let diff = (angle - doorAngle) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      return Math.abs(diff) < doorHalfWidth * 0.92;
    };
    if (ring.doors) {
      for (const door of ring.doors) {
        if (check(door.angle ?? door, door.halfWidth ?? ring.doorHalfWidth)) return true;
      }
      return false;
    }
    return check(ring.doorAngle, ring.doorHalfWidth);
  }

  /**
   * Push a circular body out of anything solid. Two passes settles corners.
   * `feetY` is optional: when it is above a box's top, the body is airborne
   * over that box, which is what lets a jump clear a fence. Callers that do
   * not jump (the farm hands, enemies) leave it out and stay blocked.
   */
  resolve(pos, radius, feetY = null) {
    let moved = false;
    const cx = Math.floor(pos.x / CELL);
    const cz = Math.floor(pos.z / CELL);
    for (let pass = 0; pass < 2; pass++) {
      // Nine cells cover every circle that can touch this body. A circle has
      // one home cell, so nothing is visited twice.
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const list = this.bucket(gx, gz);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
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
        }
      }

      for (const b of this.boxes) {
        if (feetY !== null && (feetY >= b.top || feetY + BODY_CLEARANCE <= b.bottom)) continue;
        // Nearest point on the box to the body centre.
        const bx = clamp(pos.x, b.x - b.hx, b.x + b.hx);
        const bz = clamp(pos.z, b.z - b.hz, b.z + b.hz);
        const dx = pos.x - bx;
        const dz = pos.z - bz;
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

      for (const b of this.orientedBoxes) {
        if (feetY !== null && (feetY >= b.top || feetY + BODY_CLEARANCE <= b.bottom)) continue;
        const dx = pos.x - b.x;
        const dz = pos.z - b.z;
        let lx = dx * b.cos - dz * b.sin;
        let lz = dx * b.sin + dz * b.cos;
        const qx = clamp(lx, -b.hx, b.hx);
        const qz = clamp(lz, -b.hz, b.hz);
        const ox = lx - qx;
        const oz = lz - qz;
        const d2 = ox * ox + oz * oz;
        let hit = false;
        if (ox === 0 && oz === 0) {
          // Centre is inside the footprint: leave by the nearest face.
          const left = lx + b.hx + radius;
          const right = b.hx - lx + radius;
          const near = lz + b.hz + radius;
          const far = b.hz - lz + radius;
          const least = Math.min(left, right, near, far);
          if (least === left) lx = -b.hx - radius;
          else if (least === right) lx = b.hx + radius;
          else if (least === near) lz = -b.hz - radius;
          else lz = b.hz + radius;
          hit = true;
        } else if (d2 < radius * radius) {
          const d = Math.sqrt(d2);
          const push = (radius - d) / d;
          lx += ox * push;
          lz += oz * push;
          hit = true;
        }
        if (hit) {
          pos.x = b.x + lx * b.cos + lz * b.sin;
          pos.z = b.z - lx * b.sin + lz * b.cos;
          moved = true;
        }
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
