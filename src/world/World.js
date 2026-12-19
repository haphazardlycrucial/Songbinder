/**
 * World — assembles the map and answers questions about it.
 * Terrain owns height; Collision owns solids; Cave and Props are builders.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { Terrain } from './Terrain.js';
import { Collision } from './Collision.js';
import { buildCave } from './Cave.js';
import { buildProps } from './Props.js';
import { GlyphRocks } from './GlyphRocks.js';
import { Farm } from './Farm.js';
import { Lakes } from './Lakes.js';
import { ResourceSite } from './ResourceSite.js';
import { buildTrainingGround } from './TrainingGround.js';
import { Bunkhouse } from './Bunkhouse.js';
import { WildCamp } from './WildCamp.js';
import { Village } from './Village.js';
import { Villagers } from '../systems/Villagers.js';
import { SeasonFX } from '../render/SeasonFX.js';
import { groundTintFor, snowCoverFor, blendFoliagePalette } from '../systems/SeasonData.js';
import { WORLD_DATA } from './WorldData.js';
import { KINGDOM } from './KingdomData.js';
import { Kingdom } from './Kingdom.js';
import { KingdomPeople } from '../systems/KingdomPeople.js';

export class World {
  constructor(scene, lighting, resources = null) {
    this.data = WORLD_DATA;
    this.resources = resources;
    this.dockOverrides = [];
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

    this.glyphRocks = new GlyphRocks(WORLD_DATA, this.terrain, this.collision);
    this.group.add(this.glyphRocks.group);

    // Working farms. One entry builds one farmstead; the list is the only
    // place a new one is added.
    this.farms = (WORLD_DATA.farms ?? []).map((farm) => new Farm(farm, this, this.group));
    // Lakes need their water built before the fish house can raise a dock.
    this.lakes = new Lakes(WORLD_DATA.lakes ?? [], this, this.group);
    this.resourceSites = (WORLD_DATA.resourceSites ?? []).map(
      (site) => new ResourceSite(site, this, this.group, resources, this.lakes)
    );
    // Human villages: small, medium, large and gigantic. Each one bakes its
    // buildings, walls, fields and collision boxes and records its walk lanes.
    this.villages = (WORLD_DATA.villages ?? []).map((def) => new Village(def, this, this.group));
    this.villagers = new Villagers(this.villages, this.group);
    // The walled kingdom of Crownmere and its great castle.
    this.kingdom = new Kingdom(this.group, this.collision);
    this.kingdomPeople = new KingdomPeople(this.group, this.kingdom);
    this.kingdom.people = this.kingdomPeople;
    // Hollow trees are also squirrel homes; Critters reads these spots.
    this.treeSpots = this.props.treeSpots ?? [];

    // The distance bands are painted after the props so the ground they sit on
    // is the cleared ground they were meant for.
    this.group.add(buildTrainingGround(WORLD_DATA, this.terrain));

    this.bunkhouse = new Bunkhouse(
      this.group,
      WORLD_DATA.camp.bunkhouse,
      this.terrain,
      this.collision
    );

    // The wild tribes' camps, each in its own country where nothing of the
    // vale's reaches it. One builder, four looks, driven by WorldData.
    this.wildCamps = WORLD_DATA.tribes.map((tribe) => {
      const camp = new WildCamp(scene, this, tribe);
      camp.build(lighting);
      return camp;
    });

    // Seasonal weather and ambient life: clouds, snow, rain, leaves, petals,
    // fireflies and butterflies in a camera-following batch. It asks the world
    // for cave checks and ground heights while it updates.
    this.seasonFX = new SeasonFX(scene, this);
    this._seasonTint = new THREE.Color(1, 1, 1);
    this.seasonState = null;

    this.playerInsideCave = false;
    this.name = WORLD_DATA.name;
    this._ray = new THREE.Raycaster();
    this._rayDir = new THREE.Vector3();
  }

  heightAt(x, z, refY = null) {
    let h = this.terrain.heightAt(x, z);
    if (this.kingdom) {
      const dx = x - KINGDOM.x;
      const dz = z - KINGDOM.z;
      if (dx * dx + dz * dz <= (KINGDOM.flatRadius + 1) * (KINGDOM.flatRadius + 1)) {
        const ky = this.kingdom.heightAtWorld(x, z, refY);
        if (ky != null) return Math.max(h, ky);
      }
    }
    // The shrine plinth is a step, not scenery: stand on its flat top.
    const s = this.data.shrine;
    if (Math.hypot(x - s.x, z - s.z) <= s.plinthRadius) {
      return Math.max(h, this.terrain.heightAt(s.x, s.z) + s.plinthTop);
    }
    // Fish-house docks are walkable planks above the water.
    for (const d of this.dockOverrides) {
      if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return Math.max(h, d.y);
    }
    return h;
  }

  resolveBody(pos, radius, feetY = null) {
    return this.collision.resolve(pos, radius, feetY);
  }

  /**
   * Farm gates eat a click before targeting does. Each farm gets a chance to
   * pick one; whatever is left goes on to targeting.
   */
  handleClicks(clicks, camera) {
    let rest = clicks;
    for (const farm of this.farms) rest = farm.handleClicks(rest, camera);
    return rest;
  }

  isBlocked(x, z, radius = 0.2, y = null) {
    return this.collision.blocked(x, z, radius, y);
  }

  /** True when the point is under a roof (castle or dungeon) for weather FX. */
  isRoofed(x, z, y = 0) {
    return this.kingdom ? this.kingdom.isRoofed(x, z, y) : false;
  }

  /** Headroom at a point: the bunkhouse or the castle's floors and ceilings. */
  ceilingAt(x, z, refY = null) {
    const house = this.bunkhouse.ceilingAt(x, z);
    const keep = this.kingdom ? this.kingdom.ceilingAtWorld(x, z, refY) : Infinity;
    return Math.min(house, keep);
  }

  /** Indoor flag and camera profile for a player position. */
  cameraProfile(pos) {
    const k = this.kingdom ? this.kingdom.cameraProfile(pos) : null;
    if (k?.indoor) return k;
    if (this.bunkhouse.contains(pos.x, pos.z, 3)) return { indoor: true, profile: null };
    return { indoor: false, profile: k?.profile ?? null };
  }

  /** Exact wall hit along a camera ray, as a fraction of the segment. */
  boxHit(x0, z0, x1, z1, radius = 0.2, y0 = null, y1 = null) {
    return this.collision.boxHit(x0, z0, x1, z1, radius, y0, y1);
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

  /** True inside the quiet reserve round the shrine and the measuring ring. */
  inPeaceGround(x, z) {
    const s = this.data.peaceGround;
    return !!s && Math.hypot(x - s.x, z - s.z) <= s.radius;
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
  locationName(x, z, y = null) {
    const kingdom = this.kingdom ? this.kingdom.locationNameWorld(x, z, y) : null;
    if (kingdom) return kingdom;
    if (this.insideCave(x, z, -2)) return this.data.cave.name;
    if (this.bunkhouse.contains(x, z)) return this.bunkhouse.data.name;
    const camp = this.data.camp;
    if (Math.hypot(x - camp.x, z - camp.z) < camp.radius) return camp.name;
    for (const tribe of this.data.tribes ?? [this.data.tribe]) {
      if (Math.hypot(x - tribe.x, z - tribe.z) < tribe.radius + tribe.clearing) return tribe.name;
    }
    for (const village of this.data.villages ?? []) {
      if (Math.hypot(x - village.x, z - village.z) < (village.clear ?? 30)) return village.name;
    }
    for (const farm of this.data.farms ?? []) {
      if (Math.hypot(x - farm.x, z - farm.z) < (farm.clear ?? CONFIG.farm.clear)) return farm.name;
    }
    for (const site of this.data.resourceSites ?? []) {
      const clear = site.clear ?? CONFIG.resourceSite.kinds[site.kind]?.clear ?? 16;
      if (Math.hypot(x - site.x, z - site.z) < clear) return site.name;
    }
    for (const lake of this.data.lakes ?? []) {
      if (Math.hypot(x - lake.x, z - lake.z) < lake.r + 3) return lake.name;
    }
    return this.data.zone;
  }

  /** Named places the compass can point at. Add an entry and it appears. */
  landmarks() {
    const cave = this.data.cave;
    const camp = this.data.camp;
    return [
      {
        id: 'kingdom',
        kind: 'camp',
        name: KINGDOM.castleName,
        x: KINGDOM.x,
        z: KINGDOM.z,
      },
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
      ...(this.data.tribes ?? [this.data.tribe]).map((tribe) => ({
        id: `tribe-${tribe.key}`,
        kind: 'camp',
        name: tribe.name,
        x: tribe.x,
        z: tribe.z,
      })),
      ...(this.data.villages ?? []).map((village) => ({
        id: `village-${village.key}`,
        kind: 'camp',
        name: village.name,
        x: village.x,
        z: village.z,
      })),
      ...(this.data.farms ?? []).map((farm) => ({
        id: `farm-${farm.id}`,
        kind: 'camp',
        name: farm.name,
        x: farm.x,
        z: farm.z,
      })),
      ...(this.data.resourceSites ?? []).map((site) => ({
        id: `site-${site.id}`,
        kind: 'camp',
        name: site.name,
        x: site.x,
        z: site.z,
      })),
      ...(this.data.lakes ?? []).map((lake) => ({
        id: `lake-${lake.id}`,
        kind: 'camp',
        name: lake.name,
        x: lake.x,
        z: lake.z,
      })),
    ];
  }

  /**
   * Apply a blended season snapshot from DayCycle to every visual system:
   * ground snow/tint, foliage palette and winter shrivel, lake ice, farm snow,
   * villager winter clothing and weather FX. Cheap enough to call every frame;
   * Game calls it when the season weights change.
   */
  applySeason(season) {
    if (!season?.weights) return null;
    const w = season.weights;
    const winter = w.winter ?? 0;
    const snowCover = snowCoverFor(w);
    groundTintFor(w, this._seasonTint);

    this.terrain.applySeason(snowCover, this._seasonTint);

    const foliage = this.props.foliage;
    blendFoliagePalette(w, foliage.uniforms.palette.value);
    foliage.uniforms.dormant.value = winter;
    foliage.uniforms.snow.value = snowCover;

    this.lakes.applySeason(snowCover);
    for (const farm of this.farms) farm.applySeason({ snowCover, weights: w });
    this.villagers.applySeason(winter);
    this.kingdom?.applySeason(w);
    this.seasonFX.applySeason(season, snowCover);

    this.seasonState = {
      id: season.id,
      name: season.name,
      weights: { ...w },
      snowCover: +snowCover.toFixed(3),
      foliageDormant: +foliage.uniforms.dormant.value.toFixed(3),
      foliageSnow: +foliage.uniforms.snow.value.toFixed(3),
      villagerWinter: +this.villagers.winterAmount.toFixed(3),
      lakeIce: +this.lakes._ice.toFixed(3),
    };
    return this.seasonState;
  }

  update(dt, playerPos, night = 0, camera = null, hours = null) {
    this.glyphRocks.update(dt, camera ? camera.position : null);
    this.seasonFX.update(dt, camera, night);
    for (const farm of this.farms) farm.update(dt, playerPos, hours, night);
    this.lakes.update(dt);
    for (const site of this.resourceSites) site.update(dt, playerPos, hours, night);
    this.villagers.update(dt, playerPos, hours);
    if (this.kingdom) {
      this.kingdom.update(dt, playerPos, hours);
      this.kingdom.setNight(night);
    }
    if (playerPos) {
      const inside = this.insideCave(playerPos.x, playerPos.z, 0);
      if (inside !== this.playerInsideCave) {
        this.playerInsideCave = inside;
      }
      this.bunkhouse.update(playerPos);
    }
    this.bunkhouse.setNight(night);
    for (const camp of this.wildCamps) camp.setNight(night);
  }
}
