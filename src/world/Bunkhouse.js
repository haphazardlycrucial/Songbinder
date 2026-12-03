/**
 * Bunkhouse — the crew's home, and the one building with an inside.
 *
 * It is built from the same painted primitives as the rest of the vale and
 * merged into three meshes: the shell (walls, gables, floor, furniture), the
 * roof, and a tiny unlit glow mesh for the windows, the hearth and a candle.
 * That is three draw calls for a room full of furniture, and no real lights:
 * the glow mesh is a single unlit material whose colour follows the night
 * factor, so the cabin lights up at dusk for one uniform write.
 *
 * The roof stays on, all the time. The camera has a room profile (see
 * CameraRig) that lowers its focus, shortens its reach, caps the pitch and
 * clamps it under the eaves, so the third-person view fits inside the room
 * without hiding anything and without a pop at the door.
 *
 * Collision is axis-aligned boxes, added to world/Collision.js: four walls
 * (the east one split around the door) and the furniture. The door is a real
 * gap 1.5 m wide, so walking in is walking in.
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { clamp, makeRng } from '../core/MathUtils.js';

const WOOD = '#6e5138';
const WOOD_DARK = '#57402b';
const WOOD_LIGHT = '#856445';
const STONE = '#6f6a5e';
const STONE_DARK = '#5a564d';
const ROOF = '#4b3c2c';
const ROOF_DARK = '#3e3225';
const FLOOR = '#8a6a44';
const MATTRESS = '#d8cbb0';
const PILLOW = '#e7dfc9';
const RUG = '#7a4a3c';
const FIREBOX = '#241d18';
const BLANKETS = ['#8e4b3f', '#4e6b4a', '#8a7a4a'];
const CLOTH = ['#6f5a3c', '#4f5f4a', '#6b4a3c'];

/** Paint, transform and collect geometry for one merged mesh. */
class Builder {
  constructor(seed) {
    this.rng = makeRng(seed);
    this.parts = [];
  }

  add(w, h, d, color, x, y, z, opts = {}) {
    const g = paint(flatten(new THREE.BoxGeometry(w, h, d)), color, this.rng, 0.07);
    place(g, { x, y, z, ...opts });
    this.parts.push(g);
    return g;
  }

  cyl(rt, rb, h, seg, color, x, y, z, opts = {}) {
    const g = paint(flatten(new THREE.CylinderGeometry(rt, rb, h, seg)), color, this.rng, 0.08);
    place(g, { x, y, z, ...opts });
    this.parts.push(g);
    return g;
  }

  shape(geo, color, x, y, z, opts = {}) {
    const g = paint(flatten(geo), color, this.rng, 0.06);
    place(g, { x, y, z, ...opts });
    this.parts.push(g);
    return g;
  }

  merge() {
    return merge(this.parts);
  }
}

export class Bunkhouse {
  constructor(parent, data, terrain, collision) {
    this.data = data;
    this.terrain = terrain;
    this.collision = collision;

    this.w = 5.2;
    this.d = 5.2;
    this.half = this.w / 2;
    this.wallH = 2.25;
    this.ceilingH = 2.05; // clearance under the eaves, for the camera
    this.doorHalf = 0.75; // 1.5 m doorway: a body fits with room to spare
    this.doorH = 2.0;
    this.bedOffsets = [-1.55, 0, 1.55];

    // Sit the floor on the highest corner of the footprint, so the doorstep is
    // never below the ground and the foundation hides the rest of the slope.
    const corners = [terrain.heightAt(data.x, data.z)];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        corners.push(
          terrain.heightAt(data.x + sx * (this.half - 0.3), data.z + sz * (this.half - 0.3))
        );
      }
    }
    this.floorY = Math.max(...corners) + 0.07;

    this.group = new THREE.Group();
    this.group.name = 'bunkhouse';
    this.group.position.set(data.x, this.floorY, data.z);
    parent.add(this.group);

    this.buildShell();
    this.buildRoof();
    this.buildGlow();
    this.buildCollision();

    this.inside = false;
    this._glowLevel = -1;
    this.setNight(0);
  }

  /* ---- Construction ---------------------------------------------------- */

  buildShell() {
    const b = new Builder(9107);
    const half = this.half;
    const t = 0.26;
    const wallH = this.wallH;
    const doorHalf = this.doorHalf;
    const doorH = this.doorH;
    const wallZ = half - t / 2;
    const segLen = half - doorHalf;

    // Foundation, floor.
    b.add(this.w + 0.2, 0.9, this.d + 0.2, STONE, 0, -0.4, 0);
    b.add(this.w - 0.26, 0.18, this.d - 0.26, FLOOR, 0, -0.09, 0);

    // Walls. The east wall is the front, split around the door.
    b.add(this.w, wallH, t, WOOD, 0, wallH / 2, wallZ);
    b.add(this.w, wallH, t, WOOD_DARK, 0, wallH / 2, -wallZ);
    b.add(t, wallH, this.d - t * 2, WOOD, -wallZ, wallH / 2, 0);
    for (const side of [-1, 1]) {
      b.add(t, wallH, segLen, WOOD, wallZ, wallH / 2, side * (doorHalf + segLen / 2));
    }
    b.add(t, wallH - doorH, doorHalf * 2 + 0.12, WOOD_DARK, wallZ, doorH + (wallH - doorH) / 2, 0);

    // Corner posts and horizontal trim: the walls read as stacked timber.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.add(
          t + 0.1,
          wallH + 0.06,
          t + 0.1,
          WOOD_DARK,
          sx * (half - 0.18),
          (wallH + 0.06) / 2,
          sz * (half - 0.18)
        );
      }
    }
    for (const y of [0.55, 1.1, 1.65, 2.1]) {
      b.add(this.w + 0.04, 0.05, 0.03, WOOD_LIGHT, 0, y, half + 0.015);
      b.add(this.w + 0.04, 0.05, 0.03, WOOD_LIGHT, 0, y, -half - 0.015);
      b.add(0.03, 0.05, this.d + 0.04, WOOD_LIGHT, -half - 0.015, y, 0);
    }

    // Door frame, threshold and a stone step.
    for (const side of [-1, 1]) {
      b.add(0.16, doorH + 0.08, 0.16, WOOD_DARK, half + 0.03, (doorH + 0.08) / 2, side * (doorHalf + 0.08));
    }
    b.add(0.2, 0.14, doorHalf * 2 + 0.36, WOOD_DARK, half + 0.03, doorH + 0.06, 0);
    b.add(0.42, 0.09, doorHalf * 2, WOOD_LIGHT, half + 0.06, 0.045, 0);
    b.add(0.6, 0.18, doorHalf * 2 + 0.24, STONE, half + 0.55, -0.02, 0);

    // Windows are panes set on the wall, not holes: cheaper and it keeps the
    // shell one watertight mesh. The dark board is the frame.
    for (const side of [-1, 1]) {
      const z = side * 1.72;
      b.add(0.07, 0.8, 0.9, WOOD_DARK, half + 0.01, 1.35, z);
      b.add(0.05, 0.06, 0.9, WOOD, half + 0.075, 1.35, z);
      b.add(0.05, 0.78, 0.06, WOOD, half + 0.075, 1.35, z);
    }
    b.add(0.94, 0.8, 0.07, WOOD_DARK, 1.1, 1.35, -half - 0.01);
    b.add(0.94, 0.06, 0.05, WOOD, 1.1, 1.35, -half - 0.075);

    // Gable triangles: a shape extruded through the wall thickness.
    const rise = 1.0;
    const shape = new THREE.Shape();
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(0, rise);
    shape.closePath();
    for (const side of [-1, 1]) {
      b.shape(
        new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }),
        WOOD_DARK,
        side > 0 ? half - t : -half,
        wallH,
        0,
        { ry: Math.PI / 2 }
      );
    }

    // ---- Inside: three beds along the west wall --------------------------
    for (let i = 0; i < 3; i++) {
      const z = this.bedOffsets[i];
      b.add(2.0, 0.16, 0.94, WOOD_DARK, -1.3, 0.22, z);
      b.add(1.92, 0.18, 0.84, MATTRESS, -1.31, 0.37, z);
      b.add(1.2, 0.09, 0.86, BLANKETS[i], -0.92, 0.49, z);
      b.add(0.42, 0.12, 0.62, PILLOW, -2.0, 0.49, z);
    }

    // ---- Table and stools, kept clear of the doorway ---------------------
    // The door opens onto bare floor: you walk in and the room is ahead of
    // you, not the back of a chair.
    b.add(1.25, 0.09, 0.85, WOOD_LIGHT, 1.5, 0.74, -1.5);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.add(0.08, 0.72, 0.08, WOOD_DARK, 1.5 + sx * 0.52, 0.36, -1.5 + sz * 0.32);
      }
    }
    for (const sx of [-1, 1]) {
      const x = 1.5 + sx * 0.33;
      b.add(0.36, 0.06, 0.36, WOOD_LIGHT, x, 0.44, -0.82);
      for (const qx of [-1, 1]) {
        for (const qz of [-1, 1]) {
          b.add(0.05, 0.42, 0.05, WOOD_DARK, x + qx * 0.14, 0.21, -0.82 + qz * 0.14);
        }
      }
    }
    b.cyl(0.12, 0.09, 0.07, 6, '#c7bda6', 1.25, 0.82, -1.35);
    b.cyl(0.1, 0.08, 0.06, 6, '#a9b2a6', 1.72, 0.815, -1.62);
    b.cyl(0.07, 0.06, 0.17, 6, '#d9cba9', 1.5, 0.87, -1.5);

    // ---- Hearth on the north wall ---------------------------------------
    b.add(1.8, 0.14, 1.0, STONE_DARK, 0.75, 0.07, 2.02);
    b.add(1.8, 1.75, 0.3, STONE, 0.75, 0.875, 2.2);
    b.add(0.3, 1.55, 0.85, STONE, -0.08, 0.775, 2.06);
    b.add(0.3, 1.55, 0.85, STONE, 1.58, 0.775, 2.06);
    b.add(1.3, 1.0, 0.06, FIREBOX, 0.75, 0.55, 2.03);
    b.add(2.0, 0.1, 0.38, WOOD_DARK, 0.75, 1.78, 2.16);
    b.cyl(0.08, 0.08, 0.7, 5, '#5a3f28', 0.75, 0.22, 1.92, { rz: Math.PI / 2, ry: 0.4 });
    b.cyl(0.07, 0.07, 0.6, 5, '#6b4a2e', 0.75, 0.32, 1.96, { rz: Math.PI / 2, ry: -0.3 });

    // ---- Chest, rug, shelf, coats ---------------------------------------
    b.add(0.85, 0.5, 0.55, WOOD_DARK, 0.3, 0.25, -2.02);
    b.add(0.88, 0.08, 0.58, WOOD, 0.3, 0.53, -2.02);
    b.add(2.0, 0.025, 1.35, RUG, 1.4, 0.015, -1.5);
    b.add(1.4, 0.07, 0.28, WOOD, 0.3, 1.42, -2.2);
    b.cyl(0.07, 0.08, 0.2, 6, '#9a8a6c', 0.05, 1.55, -2.2);
    b.cyl(0.06, 0.07, 0.16, 6, '#8a7a5c', 0.45, 1.54, -2.2);
    for (let i = 0; i < 3; i++) {
      const x = -1.6 + i * 0.45;
      b.add(0.05, 0.05, 0.16, WOOD_DARK, x, 1.75, 2.28);
      b.add(0.22, 0.5, 0.06, CLOTH[i], x, 1.5, 2.26);
    }

    const mesh = new THREE.Mesh(b.merge(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.shell = mesh;
  }

  buildRoof() {
    const b = new Builder(9203);
    const pitch = 0.317;
    const centreY = 2.78;

    // Two slabs, meeting at a ridge over the middle of the room.
    for (const side of [-1, 1]) {
      b.add(this.w + 0.8, 0.14, 3.16, side > 0 ? ROOF : ROOF_DARK, 0, centreY, side * 1.45, {
        rx: side * pitch,
      });
    }
    b.add(this.w + 0.8, 0.1, 0.3, ROOF_DARK, 0, 3.28, 0);
    b.add(0.6, 2.0, 0.6, STONE, -1.4, 3.0, -1.2);
    b.add(0.78, 0.14, 0.78, STONE_DARK, -1.4, 3.98, -1.2);

    const mesh = new THREE.Mesh(b.merge(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.roof = mesh;
  }

  /** Windows, fire and candle: one unlit mesh, faded by the night factor. */
  buildGlow() {
    const b = new Builder(9311);
    const half = this.half;
    b.add(0.03, 0.64, 0.78, '#ffcf8a', half + 0.055, 1.35, 1.72);
    b.add(0.03, 0.64, 0.78, '#ffcf8a', half + 0.055, 1.35, -1.72);
    b.add(0.86, 0.64, 0.03, '#ffcf8a', 1.1, 1.35, -half - 0.055);
    b.add(1.14, 0.84, 0.03, '#ff9a4d', 0.75, 0.55, 2.0);
    b.add(0.08, 0.18, 0.08, '#ffd9a0', 1.5, 0.87, -1.5);

    this.glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(b.merge(), this.glowMaterial);
    mesh.name = 'bunkhouse-glow';
    this.group.add(mesh);
  }

  buildCollision() {
    const c = this.collision;
    const x = this.data.x;
    const z = this.data.z;
    const t = 0.26;
    const half = this.half;
    const segLen = half - this.doorHalf;

    // Front wall, split around the door.
    for (const side of [-1, 1]) {
      c.addBox(
        x + half - t / 2,
        z + side * (this.doorHalf + segLen / 2),
        t / 2,
        segLen / 2,
        'bunkhouse-wall'
      );
    }
    c.addBox(x - half + t / 2, z, t / 2, half, 'bunkhouse-wall');
    c.addBox(x, z + half - t / 2, half, t / 2, 'bunkhouse-wall');
    c.addBox(x, z - half + t / 2, half, t / 2, 'bunkhouse-wall');

    // Furniture stops the player but not the camera: the lens rides above it.
    for (const oz of this.bedOffsets) {
      c.addBox(x - 1.3, z + oz, 1.0, 0.47, 'bunkhouse-bed', false);
    }
    c.addBox(x + 1.5, z - 1.5, 0.63, 0.43, 'bunkhouse-table', false);
    c.addBox(x + 0.75, z + 2.1, 0.9, 0.25, 'bunkhouse-hearth', false);
    c.addBox(x + 0.3, z - 2.02, 0.44, 0.29, 'bunkhouse-chest', false);
  }

  /* ---- Frame ----------------------------------------------------------- */

  /** Track whether the player is in the room; the roof never changes. */
  update(player) {
    if (!player) return;
    this.inside = this.contains(player.x, player.z);
  }

  /** Headroom at a point. Infinity everywhere outside the house. */
  ceilingAt(x, z) {
    return this.contains(x, z) ? this.floorY + this.ceilingH : Infinity;
  }

  setNight(night) {
    const level = 0.3 + 0.7 * clamp(night, 0, 1);
    if (Math.abs(level - this._glowLevel) < 0.002) return;
    this._glowLevel = level;
    this.glowMaterial.color.setScalar(level);
  }

  /** `margin` widens the test, so the camera profile can start at the doorstep. */
  contains(x, z, margin = 0) {
    return (
      Math.abs(x - this.data.x) < this.half - 0.15 + margin &&
      Math.abs(z - this.data.z) < this.d / 2 - 0.15 + margin
    );
  }

  /* ---- Access points --------------------------------------------------- */

  get doorOutside() {
    return { x: this.data.x + this.half + 1.3, z: this.data.z };
  }

  get doorInside() {
    return { x: this.data.x + this.half - 1.2, z: this.data.z };
  }

  /** Just outside the ring of camp trees, on the walk home. */
  get approach() {
    return this.data.approach ?? { x: this.data.x + 5, z: this.data.z };
  }

  /** The middle of the floor, so a walk in or out has a corner to turn. */
  get roomCenter() {
    return { x: this.data.x + 0.3, z: this.data.z };
  }

  /** Where a hand stands beside his bed, clear of the frame. */
  bedSpot(i) {
    return { x: this.data.x + 0.3, z: this.data.z + this.bedOffsets[i % this.bedOffsets.length] };
  }
}
