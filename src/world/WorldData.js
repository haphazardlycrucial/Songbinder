/**
 * WorldData.js — the single source of truth for the map layout.
 *
 * Adding a biome, a cave, a prop cluster or a spawn is a data edit here;
 * the builders (Terrain, Cave, Props, EnemyManager) read this and do the work.
 * Coordinates are metres on the XZ plane, Y is up.
 */

const CAVE = {
  name: 'The Sunken Hollow',
  x: 46,
  z: -70,
  radius: 42,
  floorY: 2.5,
  // The door faces the spawn clearing, slightly south-west of the cave centre.
  doorAngle: 2.09,
  doorHalfWidth: 0.11,
  doorTop: 6.5,
};

/**
 * The logging camp. Offsets are absolute so builders and workers read one set
 * of numbers; the ring of trees is the only wood the crew is allowed to cut.
 */
const CAMP = {
  name: 'Hollowbark Camp',
  x: -24,
  z: 16,
  radius: 10.5,
  respawn: 22,
  logCap: 12,
  plankCap: 12,
  millTime: 2.6,
};

CAMP.mill = { x: CAMP.x - 0.6, z: CAMP.z - 5.4 };
CAMP.logPile = { x: CAMP.x - 5.4, z: CAMP.z - 3.8 };
CAMP.plankPile = { x: CAMP.x + 5.2, z: CAMP.z - 4.4 };
// The handcart at the trail mouth: finished planks leave the camp on it.
CAMP.cart = { x: CAMP.x - 1.6, z: CAMP.z + 11.4 };
CAMP.tents = [
  { x: CAMP.x - 7.8, z: CAMP.z + 2.6, ry: 0.35 },
  { x: CAMP.x + 7.6, z: CAMP.z + 3.2, ry: -0.45 },
];
CAMP.banner = { x: CAMP.x + 1.6, z: CAMP.z + 5.0 };

// The crew's home, just west of the ring of camp trees. The door faces east
// (the camp); `approach` is the gap in the ring the walk home threads through,
// and `clear` keeps the forest props off the building. The builder owns the
// walls and furniture; this is only where the place stands.
CAMP.bunkhouse = {
  name: 'Hollowbark Bunkhouse',
  x: -40.4,
  z: 20.4,
  approach: { x: -36.0, z: 16.2 },
  clear: 8.5,
};
// Camp lamps. These are drawn as glow decals, not lights (render/LanternField),
// so adding a row here costs nothing but a couple of triangles. Click one to
// light or douse it. The third stands at the trail mouth to guide you in.
CAMP.lanterns = [
  { x: CAMP.x - 6.6, z: CAMP.z + 5.6 },
  { x: CAMP.x + 7.0, z: CAMP.z + 6.2 },
  { x: CAMP.x - 4.4, z: CAMP.z + 14.2 },
];

// The measuring ring: a scarecrow on a clear patch north-west of the shrine,
// ringed by bands every step metres out to a song's reach. No props grow
// inside it, so a cast is never broken up by a tree you forgot was there.
//
// It sits 41.8 m out, a little off the line the spawn camera already faces so
// the shrine crystal does not stand in front of the scarecrow. That is close to
// the least it can be moved and still leave the whole 30 m sweep clear: the
// shrine stones stand 7.5 m from the spawn, so any closer and the outer band
// would run through them.
const TRAINING = {
  name: 'The Measuring Ring',
  x: -42,
  z: 102,
  radius: 32,
  reach: 30,
  step: 5,
};

// A ring of standing timber, with a gap toward the trail for the way in.
CAMP.trees = [88, 118, 152, 186, 220, 254, 288, 322, 340, 22].map((deg, i) => {
  const a = (deg * Math.PI) / 180;
  const r = 9.4 + (i % 3) * 0.4;
  return { x: +(CAMP.x + Math.sin(a) * r).toFixed(2), z: +(CAMP.z + Math.cos(a) * r).toFixed(2) };
});

export const WORLD_DATA = {
  seed: 20261202,
  name: 'Vale of the First Song',
  // Name of the open zone; the HUD title is the zone or the place you are in.
  zone: 'Grasslands',
  radius: 178,
  meshSize: 420,
  segments: 118,

  spawn: { x: -30, z: 62 },
  respawn: { x: -22, z: 50 },
  training: TRAINING,
  // The plinth is a step you can stand on; its top is flat and walkable.
  shrine: { x: -30, z: 62, radius: 8, plinthRadius: 1.5, plinthTop: 0.6 },
  camp: CAMP,

  cave: CAVE,

  // Doorway mouth, wired off the cave data so the path always meets it.
  door: {
    x: CAVE.x + Math.cos(CAVE.doorAngle) * CAVE.radius,
    z: CAVE.z + Math.sin(CAVE.doorAngle) * CAVE.radius,
  },

  // Worn trail from the shrine to the cave mouth. The terrain paints itself
  // along this polyline, so the pull line is readable from a distance.
  path: [
    { x: -30, z: 56 },
    { x: -16, z: 34 },
    { x: -2, z: 10 },
    { x: 10, z: -14 },
    { x: 20, z: -28 },
    { x: 25.1, z: -33.6 },
  ],

  // Kiting pillars inside the chamber. Deliberately clear of every spawn.
  pillars: [
    { x: 44, z: -58, radius: 2.6, height: 9 },
    { x: 36, z: -78, radius: 2.2, height: 7.5 },
    { x: 52, z: -78, radius: 2.9, height: 10 },
    { x: 48, z: -74, radius: 1.8, height: 6 },
  ],

  spawns: [
    // The scarecrow stands at the centre of the measuring ring, facing the
    // shrine so you walk up to its front.
    { type: 'dummy', x: TRAINING.x, z: TRAINING.z, facing: 2.85 },
    { type: 'grubber', x: 71.4, z: -64.3, facing: 3.6 },
    { type: 'skitterling', x: 28.0, z: -88.7, facing: 1.0 },
    { type: 'brute', x: 59.0, z: -92.5, facing: 4.4 },
  ],

  props: {
    pines: 150,
    broadleaf: 110,
    deadTrees: 26,
    boulders: 64,
    bushes: 120,
    ferns: 260,
    tufts: 520,
  },
};
