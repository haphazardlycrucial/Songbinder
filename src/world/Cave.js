/**
 * Cave — the hollow hill the three mobs live in.
 *
 * Built from two dome shells (mossy outside, near-black inside) with a
 * doorway cut at the mouth, a ring of chunky wall pillars, a flat rock floor,
 * stalagmite kiting pillars and a few crystals to read depth in the dark.
 */
import * as THREE from 'three';
import { domeGeometry, flatten, merge, paint, place, boulderGeometry } from '../render/GeoUtils.js';
import { makeRng, rngRange, angleDelta, TAU } from '../core/MathUtils.js';

const ROCK_DARK = new THREE.Color('#332e26');
const ROCK_MID = new THREE.Color('#524b40');
const ROCK_MOSS = new THREE.Color('#5c6449');
const FLOOR_COL = new THREE.Color('#3d3931');

/** Per-face colour from a callback — used for the big shells and floor. */
function paintBy(geo, colorFn, rng, jitter = 0.1) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    c.copy(colorFn(cx, cy, cz));
    c.multiplyScalar(1 + (rng() - 0.5) * 2 * jitter);
    for (let k = 0; k < 3; k++) {
      const o = (i + k) * 3;
      colors[o] = c.r;
      colors[o + 1] = c.g;
      colors[o + 2] = c.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function buildCave(data, terrain, collision, lighting) {
  const rng = makeRng(data.seed + 7717);
  const cave = data.cave;
  const R = cave.radius;
  const floorY = cave.floorY;
  const group = new THREE.Group();
  group.name = 'cave';
  const doorDir = { x: Math.cos(cave.doorAngle), z: Math.sin(cave.doorAngle) };

  const geoList = [];

  // ---- Floor -------------------------------------------------------------
  const floorGeo = flatten(new THREE.CircleGeometry(R - 0.8, 34));
  place(floorGeo, { x: cave.x, y: floorY, z: cave.z, rx: -Math.PI / 2 });
  paintBy(
    floorGeo,
    (x, y, z) => {
      const d = Math.hypot(x - cave.x, z - cave.z) / R;
      return FLOOR_COL.clone().lerp(ROCK_MID, Math.pow(d, 3) * 0.7);
    },
    rng,
    0.14
  );
  geoList.push(floorGeo);

  // ---- Outer shell (mossy hill) -----------------------------------------
  const outer = domeGeometry({
    radius: R + 2.6,
    height: (R + 2.6) * 0.62,
    rings: 9,
    segments: 34,
    doorAngle: cave.doorAngle,
    doorHalfWidth: cave.doorHalfWidth * 1.08,
    doorTop: cave.doorTop,
    jitter: 0.06,
    rng,
  });
  paintBy(
    outer,
    (x, y, z) => {
      const moss = (Math.sin(x * 0.31) + Math.sin(z * 0.27) + 2) / 4;
      const base = ROCK_MID.clone().lerp(ROCK_MOSS, moss * 0.75);
      return base.multiplyScalar(0.92 + Math.min(y / 40, 0.16));
    },
    rng,
    0.12
  );
  const outerMesh = new THREE.Mesh(outer, new THREE.MeshLambertMaterial({ vertexColors: true }));
  outerMesh.position.set(cave.x, floorY, cave.z);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  group.add(outerMesh);

  // ---- Inner shell (the dark ceiling you see from inside) ----------------
  const inner = domeGeometry({
    radius: R - 0.4,
    height: (R - 0.4) * 0.6,
    rings: 8,
    segments: 30,
    doorAngle: cave.doorAngle,
    doorHalfWidth: cave.doorHalfWidth,
    doorTop: cave.doorTop - 0.6,
    jitter: 0.09,
    rng,
  });
  paintBy(inner, () => ROCK_DARK, rng, 0.16);
  const innerMesh = new THREE.Mesh(
    inner,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.BackSide })
  );
  innerMesh.position.set(cave.x, floorY, cave.z);
  innerMesh.receiveShadow = true;
  group.add(innerMesh);
  // Shell meshes used to hide nameplates that would otherwise show through
  // the hill; the door gap is real geometry, so rays through it pass.
  const occluders = [outerMesh, innerMesh];

  // ---- Wall pillars ------------------------------------------------------
  const pillarCount = 22;
  for (let i = 0; i < pillarCount; i++) {
    const a = (i / pillarCount) * TAU;
    if (Math.abs(angleDelta(a, cave.doorAngle)) < cave.doorHalfWidth * 1.25) continue;
    const r = R + 0.6 + rngRange(rng, -0.7, 0.7);
    const h = rngRange(rng, 13, 19);
    const rad = rngRange(rng, 2.3, 3.4);
    const geo = flatten(new THREE.CylinderGeometry(rad * 0.72, rad, h, 6, 1));
    place(geo, {
      x: cave.x + Math.cos(a) * r,
      y: floorY + h * 0.5 - 0.6,
      z: cave.z + Math.sin(a) * r,
      ry: rng() * TAU,
      sx: rngRange(rng, 0.85, 1.15),
      sz: rngRange(rng, 0.85, 1.15),
    });
    paint(geo, ROCK_DARK.clone().lerp(ROCK_MID, rngRange(rng, 0.25, 0.75)), rng, 0.12);
    geoList.push(geo);
  }

  // ---- Doorway tunnel and frame -----------------------------------------
  const doorX = cave.x + doorDir.x * R;
  const doorZ = cave.z + doorDir.z * R;
  const doorWidth = R * Math.sin(cave.doorHalfWidth) * 2;
  const tunnelLen = 12;
  for (const side of [-1, 1]) {
    const geo = flatten(new THREE.BoxGeometry(3, cave.doorTop + 3, tunnelLen, 1, 1, 1));
    place(geo, {
      x: doorX + -doorDir.z * side * (doorWidth / 2 + 1.4),
      y: floorY + (cave.doorTop + 3) / 2 - 1,
      z: doorZ + doorDir.x * side * (doorWidth / 2 + 1.4),
      ry: -cave.doorAngle + Math.PI / 2,
      rz: rngRange(rng, -0.03, 0.03),
    });
    paint(geo, ROCK_MID, rng, 0.16);
    geoList.push(geo);
  }
  const lintel = flatten(new THREE.BoxGeometry(doorWidth + 9, 4.5, 9));
  place(lintel, {
    x: doorX + doorDir.x * 1.5,
    y: floorY + cave.doorTop + 1.6,
    z: doorZ + doorDir.z * 1.5,
    ry: -cave.doorAngle - Math.PI / 2,
  });
  paint(lintel, ROCK_DARK.clone().lerp(ROCK_MID, 0.5), rng, 0.14);
  geoList.push(lintel);

  // Entrance boulders flanking the mouth.
  for (const side of [-1, 1]) {
    const rad = rngRange(rng, 2.4, 3.6);
    const geo = flatten(boulderGeometry(rad, 0, rng, 0.4));
    const bx = doorX - doorDir.z * side * (doorWidth / 2 + 4.4) + doorDir.x * rngRange(rng, -2, 4);
    const bz = doorZ + doorDir.x * side * (doorWidth / 2 + 4.4) + doorDir.z * rngRange(rng, -2, 4);
    place(geo, { x: bx, y: floorY + rad * 0.45, z: bz, ry: rng() * TAU });
    paint(geo, ROCK_MID.clone().lerp(ROCK_MOSS, 0.35), rng, 0.15);
    geoList.push(geo);
    collision.addCircle(bx, bz, rad * 0.9, 'cave-rock');
  }

  // ---- Kiting pillars ----------------------------------------------------
  const solidify = [];
  for (const p of data.pillars) {
    const h = p.height;
    const geo = flatten(new THREE.CylinderGeometry(p.radius * 0.55, p.radius, h, 7, 2));
    place(geo, { x: p.x, y: floorY + h * 0.5 - 0.3, z: p.z, ry: rng() * TAU });
    paint(geo, ROCK_DARK.clone().lerp(ROCK_MID, 0.55), rng, 0.14);
    geoList.push(geo);
    solidify.push({ x: p.x, z: p.z, r: p.radius * 0.95 });

    // Stalagmite skirt so the base blends into the floor.
    const skirt = flatten(new THREE.ConeGeometry(p.radius * 1.5, 1.6, 7));
    place(skirt, { x: p.x, y: floorY + 0.7, z: p.z, ry: rng() * TAU });
    paint(skirt, ROCK_MID, rng, 0.16);
    geoList.push(skirt);
  }

  // ---- Loose rubble ------------------------------------------------------
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU;
    const r = rngRange(rng, 3, R - 5);
    const rad = rngRange(rng, 0.3, 1.1);
    const geo = flatten(boulderGeometry(rad, 0, rng, 0.45));
    place(geo, {
      x: cave.x + Math.cos(a) * r,
      y: floorY + rad * 0.4,
      z: cave.z + Math.sin(a) * r,
      ry: rng() * TAU,
    });
    paint(geo, ROCK_DARK.clone().lerp(ROCK_MID, rng()), rng, 0.18);
    geoList.push(geo);
  }

  const merged = merge(geoList);
  if (merged) {
    const mesh = new THREE.Mesh(
      merged,
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        // The floor disc sits at the same height as the flattened terrain.
        // Pull the shell forward in depth so the grass cannot z-fight through
        // the rock; the door and pillars share the offset harmlessly.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    mesh.position.set(0, 0, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'cave-shell';
    group.add(mesh);
    occluders.push(mesh);
  }

  // ---- Wall collider ring ------------------------------------------------
  collision.addRing({
    x: cave.x,
    z: cave.z,
    inner: R - 1.7,
    outer: R + 2.2,
    doorAngle: cave.doorAngle,
    doorHalfWidth: cave.doorHalfWidth,
  });
  for (const s of solidify) {
    collision.addCircle(s.x, s.z, s.r, 'pillar');
    s.solid = true;
  }

  // ---- Crystals and torches ---------------------------------------------
  const torches = [];
  const crystalSpots = [
    { a: cave.doorAngle + 0.75, r: R - 7 },
    { a: cave.doorAngle - 0.85, r: R - 8 },
    { a: cave.doorAngle + Math.PI - 0.4, r: R - 9 },
  ];
  for (let i = 0; i < crystalSpots.length; i++) {
    const spot = crystalSpots[i];
    const x = cave.x + Math.cos(spot.a) * spot.r;
    const z = cave.z + Math.sin(spot.a) * spot.r;
    const y = floorY + 2.2;

    const crystal = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({
        color: '#7fd6c2',
        emissive: '#4ec9ae',
        emissiveIntensity: 1.1,
        flatShading: true,
        roughness: 0.4,
      })
    );
    crystal.position.set(x, y, z);
    crystal.scale.set(0.8, 1.7, 0.8);
    group.add(crystal);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.62, 1.9, 5),
      new THREE.MeshLambertMaterial({ color: '#3a342c', flatShading: true })
    );
    base.position.set(x, y - 1.05, z);
    base.castShadow = true;
    group.add(base);

    const torch = lighting.addTorch({
      x,
      y: y + 0.5,
      z,
      color: '#7fe0c8',
      intensity: 17,
      distance: 22,
    });
    torch.mesh = crystal;
    torches.push(torch);
  }

  return { group, torches, center: { x: cave.x, z: cave.z }, radius: R, occluders };
}
