/**
 * World — assembles the map and answers questions about it.
 * Terrain owns height; Collision owns solids; Cave and Props are builders.
 */
import * as THREE from 'three';
import { Terrain } from './Terrain.js';
import { Collision } from './Collision.js';
import { buildCave } from './Cave.js';
import { buildProps } from './Props.js';
import { buildTrainingGround } from './TrainingGround.js';
import { Bunkhouse } from './Bunkhouse.js';
import { WORLD_DATA } from './WorldData.js';

export class World {
  constructor(scene, lighting) {
    this.data = WORLD_DATA;
    this.terrain = new Terrain(WORLD_DATA);
    this.collision = new Collision(WORLD_DATA.radius);

    this.group = new THREE.Group();
    this.group.name = 'world';
    scene.add(this.group);

    this.terrainMesh = this.terrain.buildMesh();
    this.group.add(this.terrainMesh);

    this.cave = buildCave(WORLD_DATA, this.terrain, this.collision, lighting);
    this.group.add(this.cave.group);

    this.props = buildProps(WORLD_DATA, this.terrain, this.collision, lighting);
    this.group.add(this.props.group);

    // The distance bands are painted after the props so the ground they sit on
    // is the cleared ground they were meant for.
    this.group.add(buildTrainingGround(WORLD_DATA, this.terrain));

    this.bunkhouse = new Bunkhouse(
      this.group,
      WORLD_DATA.camp.bunkhouse,
      this.terrain,
      this.collision
    );

    this.playerInsideCave = false;
    this.name = WORLD_DATA.name;
    this._ray = new THREE.Raycaster();
    this._rayDir = new THREE.Vector3();
  }

  heightAt(x, z) {
    const h = this.terrain.heightAt(x, z);
    // The shrine plinth is a step, not scenery: stand on its flat top.
    const s = this.data.shrine;
    if (Math.hypot(x - s.x, z - s.z) <= s.plinthRadius) {
      return Math.max(h, this.terrain.heightAt(s.x, s.z) + s.plinthTop);
    }
    return h;
  }

  resolveBody(pos, radius) {
    return this.collision.resolve(pos, radius);
  }

  isBlocked(x, z, radius = 0.2) {
    return this.collision.blocked(x, z, radius);
  }

  /** Headroom at a point; only the bunkhouse has a ceiling. */
  ceilingAt(x, z) {
    return this.bunkhouse.ceilingAt(x, z);
  }

  /** Exact wall hit along a camera ray, as a fraction of the segment. */
  boxHit(x0, z0, x1, z1, radius = 0.2) {
    return this.collision.boxHit(x0, z0, x1, z1, radius);
  }

  /**
   * True when the cave shell hides a world point from the camera. Used for
   * nameplates, which are DOM and would otherwise draw through the hill.
   */
  isOccluded(camera, x, y, z) {
    this._rayDir.set(x - camera.position.x, y - camera.position.y, z - camera.position.z);
    const dist = this._rayDir.length();
    if (dist < 0.01) return false;
    this._rayDir.divideScalar(dist);
    this._ray.set(camera.position, this._rayDir);
    this._ray.near = 0.1;
    this._ray.far = Math.max(0.2, dist - 0.2);
    return this._ray.intersectObjects(this.cave.occluders, false).length > 0;
  }

  insideCave(x, z, margin = -1) {
    return this.terrain.insideCave(x, z, margin);
  }

  /** A point on the cave-mouth axis: positive offsets are outside the hill. */
  doorPoint(offset = 0) {
    const cave = this.data.cave;
    const radius = cave.radius + offset;
    return {
      x: cave.x + Math.cos(cave.doorAngle) * radius,
      z: cave.z + Math.sin(cave.doorAngle) * radius,
    };
  }

  /** Human-readable place name for the HUD. */
  locationName(x, z) {
    if (this.insideCave(x, z, -2)) return this.data.cave.name;
    if (this.bunkhouse.contains(x, z)) return this.bunkhouse.data.name;
    const camp = this.data.camp;
    if (Math.hypot(x - camp.x, z - camp.z) < camp.radius) return camp.name;
    return this.data.zone;
  }

  /** Named places the compass can point at. Add an entry and it appears. */
  landmarks() {
    const cave = this.data.cave;
    const camp = this.data.camp;
    return [
      {
        id: 'cave',
        kind: 'cave',
        name: cave.name,
        x: this.data.door.x,
        z: this.data.door.z,
      },
      {
        id: 'camp',
        kind: 'camp',
        name: camp.name,
        x: camp.x,
        z: camp.z,
      },
    ];
  }

  update(dt, playerPos, night = 0) {
    if (playerPos) {
      const inside = this.insideCave(playerPos.x, playerPos.z, 0);
      if (inside !== this.playerInsideCave) {
        this.playerInsideCave = inside;
      }
      this.bunkhouse.update(playerPos);
    }
    this.bunkhouse.setNight(night);
  }
}
