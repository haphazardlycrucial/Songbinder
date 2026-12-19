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
// Every camp needs all four resources. The multiplier says how strong that
// camp's need is compared with the base rate; `needWhy` is the reason the
// ledger shows for each one.
CAMP.needs = { ore: 1.0, pelts: 0.9, meat: 1.1, fish: 0.8 };
CAMP.needWhy = {
  ore: 'Axes, wedges and mill fittings need iron',
  pelts: 'Gloves and winter coats for the logging crew',
  meat: 'A full crew of cutters and mill hands',
  fish: 'Smoked fish for the bunkhouse table',
};

// A wild tribe's camp, west of the shrine. These folk owe nothing to the vale's
// camps: nothing here is traded, shared or logged. The terrain levels a shallow
// shelf over the site, Props keeps a clearing round it, and WildCamp builds the
// huts and fires. `memberSpawns` hold the camp's own people, whose positions are
// grown off this centre so moving the tribe is still one edit.
const TRIBE = {
  key: 'thornclaw',
  style: 'thornclaw',
  name: 'Thornclaw Camp',
  raiderName: 'Thornclaw Raider',
  tribesmanName: 'Thornclaw Tribesman',
  soil: '#6d5c42',
  x: -311,
  z: 311,
  radius: 15,
  clearing: 7, // extra clear ground round the huts, for the approach
  spawnRadius: 10.5, // how far out of the middle the camp's people stand
  needs: { ore: 1.2, pelts: 0.8, meat: 1.3, fish: 0.5 },
  needWhy: {
    ore: 'Iron blades and spear tips for raiders',
    pelts: 'Light furs for a life in the wood',
    meat: 'A large raider band needs many meals',
    fish: 'Few waters in the Thornclaw wood',
  },
};

// A ring of huts round the middle fire: angle in degrees, distance, who owns it.
TRIBE.huts = [
  { a: 20, r: 8.6, ry: -0.35, kind: 'sleep' },
  { a: 90, r: 9.2, ry: -0.1, kind: 'watch' },
  { a: 160, r: 8.4, ry: 0.5, kind: 'sleep' },
  { a: 235, r: 9.4, ry: -0.2, kind: 'sleep' },
  { a: 305, r: 8.8, ry: 0.3, kind: 'watch' },
];

// People about the camp: ten raiders to roam the middle, and the camp's own
// folk at their work — the drum-keeper, the cook, a lookout and three at their
// hut doors. Each stands on a ring of spawnRadius at its angle (or its own r),
// so none of them ends up inside a hut.
TRIBE.memberSpawns = [
  { type: 'raider', a: 20 },
  { type: 'raider', a: 75 },
  { type: 'raider', a: 130 },
  { type: 'raider', a: 180 },
  { type: 'raider', a: 225 },
  { type: 'raider', a: 270 },
  { type: 'raider', a: 305 },
  { type: 'raider', a: 340 },
  { type: 'raider', a: 55 },
  { type: 'raider', a: 165 },
  { type: 'tribesman', a: 90, r: 12.4, role: 'drum', title: 'Drumkeeper of the Thornclaw' },
  { type: 'tribesman', a: 195, r: 12.6, role: 'cook', title: 'Thornclaw Firetender' },
  { type: 'tribesman', a: 0, r: 13.0, role: 'lookout', title: 'Thornclaw Lookout' },
  { type: 'tribesman', a: 155, r: 6.4, role: 'hut', title: 'Thornclaw Tribesman' },
  { type: 'tribesman', a: 15, r: 6.6, role: 'hut', title: 'Thornclaw Tribesman' },
  { type: 'tribesman', a: 300, r: 6.5, role: 'hut', title: 'Thornclaw Tribesman' },
];

// Ashfang: a burnt camp in the south-east scrub, built round a pit of coals.
// Everything here is charred — blackened lean-tos, basalt shards, the ribs of
// some great beast arched over the fire. The ground itself is scorched.
const ASHFANG = {
  key: 'ashfang',
  style: 'ember',
  name: 'Ashfang Camp',
  raiderName: 'Ashfang Raider',
  tribesmanName: 'Ashfang Tribesman',
  soil: '#3d3128',
  x: 311,
  z: -311,
  radius: 14,
  clearing: 7,
  spawnRadius: 9.5,
  needs: { ore: 1.4, pelts: 0.5, meat: 1.2, fish: 0.6 },
  needWhy: {
    ore: 'Forge tools and kiln grates for the burnt camp',
    pelts: 'Scorched land has few animals',
    meat: 'Smoked meat keeps the raiders in the field',
    fish: 'Dry scrub has no lakes or streams',
  },
};

ASHFANG.huts = [
  { a: 35, r: 8.0, ry: -0.4, kind: 'sleep' },
  { a: 118, r: 8.4, ry: 0.2, kind: 'watch' },
  { a: 205, r: 7.8, ry: 0.6, kind: 'sleep' },
  { a: 292, r: 8.2, ry: -0.15, kind: 'sleep' },
];

ASHFANG.memberSpawns = [
  { type: 'raider', a: 20 },
  { type: 'raider', a: 70 },
  { type: 'raider', a: 120 },
  { type: 'raider', a: 170 },
  { type: 'raider', a: 220 },
  { type: 'raider', a: 270 },
  { type: 'raider', a: 315 },
  { type: 'raider', a: 345 },
  { type: 'tribesman', a: 95, r: 12.0, role: 'drum', title: 'Ashfang Char-keeper' },
  { type: 'tribesman', a: 185, r: 11.8, role: 'cook', title: 'Ashfang Ember-tender' },
  { type: 'tribesman', a: 300, r: 12.2, role: 'lookout', title: 'Ashfang Cinder-watch' },
  { type: 'tribesman', a: 40, r: 6.2, role: 'hut', title: 'Ashfang Tribesman' },
];

// Tidecall: a camp of driftwood and shell on the north-west flats, built
// around a standing pool. Pale bleached timber, reed weirs, hanging shell
// chimes and a fish rack, with teal paint instead of the others' reds.
const TIDECALL = {
  key: 'tidecall',
  style: 'tide',
  name: 'Tidecall Camp',
  raiderName: 'Tidecall Raider',
  tribesmanName: 'Tidecall Tribesman',
  soil: '#5c6152',
  x: -440,
  z: 0,
  radius: 14,
  clearing: 7,
  spawnRadius: 9.5,
  needs: { ore: 0.5, pelts: 0.6, meat: 0.8, fish: 1.6 },
  needWhy: {
    ore: 'Driftwood and shell tools need little iron',
    pelts: 'Damp air ruins furs quickly',
    meat: 'The nets give more fish than red meat',
    fish: 'Nets and weirs fish the pool and flats',
  },
};

TIDECALL.huts = [
  { a: 30, r: 8.2, ry: -0.3, kind: 'sleep' },
  { a: 100, r: 8.6, ry: 0.15, kind: 'sleep' },
  { a: 175, r: 8.0, ry: 0.55, kind: 'watch' },
  { a: 250, r: 8.4, ry: -0.2, kind: 'sleep' },
  { a: 320, r: 8.2, ry: 0.25, kind: 'sleep' },
];

TIDECALL.memberSpawns = [
  { type: 'raider', a: 25 },
  { type: 'raider', a: 80 },
  { type: 'raider', a: 135 },
  { type: 'raider', a: 190 },
  { type: 'raider', a: 245 },
  { type: 'raider', a: 300 },
  { type: 'raider', a: 340 },
  { type: 'tribesman', a: 60, r: 11.8, role: 'drum', title: 'Tidecall Shell-singer' },
  { type: 'tribesman', a: 150, r: 12.0, role: 'cook', title: 'Tidecall Net-mender' },
  { type: 'tribesman', a: 275, r: 11.6, role: 'lookout', title: 'Tidecall Water-watch' },
  { type: 'tribesman', a: 210, r: 6.4, role: 'hut', title: 'Tidecall Tribesman' },
];

// Bonecairn: a hill camp in the north-east, ringed by standing stones. Fur
// tents, skull-topped cairns, antler arches and bone chimes, on pale ground.
const BONECAIRN = {
  key: 'bonecairn',
  style: 'cairn',
  name: 'Bonecairn Camp',
  raiderName: 'Bonecairn Raider',
  tribesmanName: 'Bonecairn Tribesman',
  soil: '#77776c',
  x: 311,
  z: 311,
  radius: 15,
  clearing: 7,
  spawnRadius: 10,
  needs: { ore: 0.7, pelts: 1.5, meat: 1.5, fish: 0.5 },
  needWhy: {
    ore: 'Stone tools and bone work use little metal',
    pelts: 'Fur tents, capes and bone chimes',
    meat: 'Hunters feed and smoke a big camp',
    fish: 'No water on the windy hill',
  },
};

BONECAIRN.huts = [
  { a: 15, r: 8.6, ry: -0.35, kind: 'sleep' },
  { a: 85, r: 9.0, ry: 0.1, kind: 'watch' },
  { a: 155, r: 8.4, ry: 0.5, kind: 'sleep' },
  { a: 225, r: 9.2, ry: -0.25, kind: 'sleep' },
  { a: 300, r: 8.8, ry: 0.3, kind: 'watch' },
];

BONECAIRN.memberSpawns = [
  { type: 'raider', a: 30 },
  { type: 'raider', a: 85 },
  { type: 'raider', a: 140 },
  { type: 'raider', a: 195 },
  { type: 'raider', a: 250 },
  { type: 'raider', a: 305 },
  { type: 'raider', a: 355 },
  { type: 'tribesman', a: 110, r: 12.4, role: 'drum', title: 'Bonecairn Skull-keeper' },
  { type: 'tribesman', a: 200, r: 12.2, role: 'cook', title: 'Bonecairn Cairn-tender' },
  { type: 'tribesman', a: 330, r: 12.6, role: 'lookout', title: 'Bonecairn Ridge-watch' },
  { type: 'tribesman', a: 145, r: 6.4, role: 'hut', title: 'Bonecairn Tribesman' },
];

// Mirefen: reed huts on stilts over black water, heron totems and hanging
// moss, in the far north of the vale.
const MIREFEN = {
  key: 'mirefen',
  style: 'mire',
  name: 'Mirefen Camp',
  raiderName: 'Mirefen Raider',
  tribesmanName: 'Mirefen Tribesman',
  soil: '#46543e',
  x: 0,
  z: 440,
  radius: 15,
  clearing: 8,
  spawnRadius: 10,
  needs: { ore: 0.6, pelts: 0.7, meat: 0.9, fish: 1.4 },
  needWhy: {
    ore: 'Reed and wood tools need little iron',
    pelts: 'Wet hides rot fast in the marsh',
    meat: 'Black water gives fish more often than game',
    fish: 'Reed weirs and heron traps work the marsh',
  },
};

MIREFEN.huts = [
  { a: 25, r: 8.6, ry: -0.3, kind: 'sleep' },
  { a: 95, r: 9.0, ry: 0.2, kind: 'watch' },
  { a: 165, r: 8.4, ry: 0.45, kind: 'sleep' },
  { a: 235, r: 9.2, ry: -0.2, kind: 'sleep' },
  { a: 305, r: 8.8, ry: 0.3, kind: 'watch' },
];

MIREFEN.memberSpawns = [
  { type: 'raider', a: 20 },
  { type: 'raider', a: 75 },
  { type: 'raider', a: 130 },
  { type: 'raider', a: 180 },
  { type: 'raider', a: 230 },
  { type: 'raider', a: 275 },
  { type: 'raider', a: 320 },
  { type: 'raider', a: 345 },
  { type: 'tribesman', a: 100, r: 12.2, role: 'drum', title: 'Mirefen Reed-singer' },
  { type: 'tribesman', a: 190, r: 12.0, role: 'cook', title: 'Mirefen Bog-tender' },
  { type: 'tribesman', a: 330, r: 12.4, role: 'lookout', title: 'Mirefen Heron-watch' },
  { type: 'tribesman', a: 40, r: 6.4, role: 'hut', title: 'Mirefen Tribesman' },
];

// Sunhollow: straw roofs, sun-bleached canvas, bee skeps and yellow banners,
// on the bright east side of the vale.
const SUNHOLLOW = {
  key: 'sunhollow',
  style: 'sun',
  name: 'Sunhollow Camp',
  raiderName: 'Sunhollow Raider',
  tribesmanName: 'Sunhollow Tribesman',
  soil: '#8a7a45',
  x: 440,
  z: 0,
  radius: 14,
  clearing: 7,
  spawnRadius: 9.5,
  needs: { ore: 0.7, pelts: 1.2, meat: 1.3, fish: 0.6 },
  needWhy: {
    ore: 'Few metal tools are needed in the fields',
    pelts: 'Sun-bleached canvas and tents need hides',
    meat: 'Field crews need smoked meat at harvest',
    fish: 'No river runs through the fields',
  },
};

SUNHOLLOW.huts = [
  { a: 30, r: 8.0, ry: -0.35, kind: 'sleep' },
  { a: 105, r: 8.5, ry: 0.15, kind: 'sleep' },
  { a: 175, r: 8.0, ry: 0.5, kind: 'watch' },
  { a: 250, r: 8.3, ry: -0.2, kind: 'sleep' },
  { a: 320, r: 8.1, ry: 0.25, kind: 'sleep' },
];

SUNHOLLOW.memberSpawns = [
  { type: 'raider', a: 25 },
  { type: 'raider', a: 80 },
  { type: 'raider', a: 135 },
  { type: 'raider', a: 190 },
  { type: 'raider', a: 245 },
  { type: 'raider', a: 300 },
  { type: 'raider', a: 340 },
  { type: 'tribesman', a: 60, r: 11.8, role: 'drum', title: 'Sunhollow Field-singer' },
  { type: 'tribesman', a: 150, r: 12.0, role: 'cook', title: 'Sunhollow Bee-keeper' },
  { type: 'tribesman', a: 275, r: 11.6, role: 'lookout', title: 'Sunhollow Field-watch' },
  { type: 'tribesman', a: 210, r: 6.4, role: 'hut', title: 'Sunhollow Tribesman' },
];

// Mothveil: dark timber, pale moth-wing canopies and hanging lamps, in the
// deep south-west wood.
const MOTHVEIL = {
  key: 'mothveil',
  style: 'moth',
  name: 'Mothveil Camp',
  raiderName: 'Mothveil Raider',
  tribesmanName: 'Mothveil Tribesman',
  soil: '#4b4055',
  x: -311,
  z: -311,
  radius: 15,
  clearing: 7,
  spawnRadius: 10,
  needs: { ore: 1.0, pelts: 1.3, meat: 1.0, fish: 0.7 },
  needWhy: {
    ore: 'Lamp frames and wood tools need iron',
    pelts: 'Deep-wood pelts are the camp craft',
    meat: 'Steady meat for the dark months',
    fish: 'Only small forest pools lie near the camp',
  },
};

MOTHVEIL.huts = [
  { a: 15, r: 8.6, ry: -0.3, kind: 'sleep' },
  { a: 85, r: 9.0, ry: 0.2, kind: 'watch' },
  { a: 155, r: 8.4, ry: 0.45, kind: 'sleep' },
  { a: 225, r: 9.2, ry: -0.2, kind: 'sleep' },
  { a: 300, r: 8.8, ry: 0.3, kind: 'sleep' },
];

MOTHVEIL.memberSpawns = [
  { type: 'raider', a: 30 },
  { type: 'raider', a: 85 },
  { type: 'raider', a: 140 },
  { type: 'raider', a: 195 },
  { type: 'raider', a: 250 },
  { type: 'raider', a: 305 },
  { type: 'raider', a: 355 },
  { type: 'tribesman', a: 110, r: 12.4, role: 'drum', title: 'Mothveil Wing-singer' },
  { type: 'tribesman', a: 200, r: 12.2, role: 'cook', title: 'Mothveil Lampsmith' },
  { type: 'tribesman', a: 330, r: 12.6, role: 'lookout', title: 'Mothveil Moth-watch' },
  { type: 'tribesman', a: 145, r: 6.4, role: 'hut', title: 'Mothveil Tribesman' },
];

// Stonewake: slate huts, chisel marks, blue-grey stone and cold kilns, in the
// south where the vale's rock comes up through the grass.
const STONEWAKE = {
  key: 'stonewake',
  style: 'slate',
  name: 'Stonewake Camp',
  raiderName: 'Stonewake Raider',
  tribesmanName: 'Stonewake Tribesman',
  soil: '#5c6266',
  x: 0,
  z: -440,
  radius: 15,
  clearing: 8,
  spawnRadius: 10,
  needs: { ore: 1.6, pelts: 0.9, meat: 1.1, fish: 0.7 },
  needWhy: {
    ore: 'Kilns, chisels and slate tools wear out fast',
    pelts: 'Cold stone nights need furs',
    meat: 'Meat to feed the kiln crews',
    fish: 'No lake in the slate hills',
  },
};

STONEWAKE.huts = [
  { a: 20, r: 8.8, ry: -0.35, kind: 'sleep' },
  { a: 95, r: 9.2, ry: 0.15, kind: 'sleep' },
  { a: 165, r: 8.6, ry: 0.5, kind: 'watch' },
  { a: 235, r: 9.0, ry: -0.2, kind: 'sleep' },
  { a: 310, r: 8.7, ry: 0.3, kind: 'watch' },
];

STONEWAKE.memberSpawns = [
  { type: 'raider', a: 25 },
  { type: 'raider', a: 80 },
  { type: 'raider', a: 135 },
  { type: 'raider', a: 190 },
  { type: 'raider', a: 245 },
  { type: 'raider', a: 300 },
  { type: 'raider', a: 350 },
  { type: 'tribesman', a: 105, r: 12.3, role: 'drum', title: 'Stonewake Chisel-singer' },
  { type: 'tribesman', a: 195, r: 12.1, role: 'cook', title: 'Stonewake Kiln-tender' },
  { type: 'tribesman', a: 325, r: 12.5, role: 'lookout', title: 'Stonewake Crag-watch' },
  { type: 'tribesman', a: 30, r: 6.5, role: 'hut', title: 'Stonewake Tribesman' },
];

// Every wild camp in the vale, in build order. Adding one is a data edit:
// the terrain levels its shelf, Props keeps it clear, WildCamp builds it and
// the compass names it.
const TRIBES = [TRIBE, ASHFANG, TIDECALL, BONECAIRN, MIREFEN, SUNHOLLOW, MOTHVEIL, STONEWAKE];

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

// The kingdom of Crownmere. It stands on a broad levelled shelf just north of
// the vale's middle, clear of the cave, camp and remaining villages. The rings
// rise like steps to the castle: Lower (poor), Middle (trades), Upper (nobles)
// and the castle plateau. Heights are absolute world Y values.
const KINGDOM = {
  key: 'kingdom',
  name: 'Crownmere',
  castleName: 'Crownmere Castle',
  size: 'gigantic',
  population: 168,
  x: -6,
  z: -220,
  radius: 106,
  flatRadius: 118,
  blendRadius: 138,
  baseY: 2.9,
  soil: '#7b6a54',
  needs: { ore: 1.8, pelts: 1.3, meat: 1.7, fish: 1.6 },
  needWhy: {
    ore: 'Castle ironwork, gates and the smiths of three rings',
    pelts: 'Fine furs for the court and warm cloaks for the vale',
    meat: 'A castle kitchen, feast tables and crowded wards',
    fish: 'Salt fish for the market, barracks and kitchen',
  },
};

// The road from the old trail to the kingdom's south gate, west of the cave.
KINGDOM.road = [
  { x: -2, z: 10 },
  { x: -9, z: -18 },
  { x: -11, z: -48 },
  { x: -10, z: -78 },
  { x: -9, z: -98 },
  { x: -6, z: -116 },
];

export const WORLD_DATA = {
  seed: 20261202,
  name: 'Vale of the First Song',
  // Name of the open zone; the HUD title is the zone or the place you are in.
  zone: 'Grasslands',
  // Four times the old reach: the same ground detail (3.56 m facets) over a
  // 1,680 m square. The old edge sat at 178 m; the named places now spread out
  // to the far ring, and the central shrine and camps stay put.
  radius: 680,
  meshSize: 1680,
  segments: 472,

  spawn: { x: -30, z: 62 },
  respawn: { x: -22, z: 50 },
  // The traveller's ground. One person walks the whole vale, so its roam
  // centre is the middle of the map and the radius lives in CONFIG.herald.
  herald: { roam: { x: 0, z: 6 } },
  training: TRAINING,
  // A quiet reserve round the shrine, the spawn and the measuring ring. The
  // wild camps' wayfarers neither wander into it nor hunt a bard inside it, so
  // a new player can learn her songs at the scarecrow in peace.
  peaceGround: { x: -34, z: 78, radius: 50 },
  // The plinth is a step you can stand on; its top is flat and walkable.
  shrine: { x: -30, z: 62, radius: 8, plinthRadius: 1.5, plinthTop: 0.6 },
  camp: CAMP,
  tribe: TRIBE,
  tribes: TRIBES,
  kingdom: KINGDOM,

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
    { id: 'vale:dummy', type: 'dummy', x: TRAINING.x, z: TRAINING.z, facing: 2.85 },
    { id: 'vale:grubber', type: 'grubber', x: 71.4, z: -64.3, facing: 3.6 },
    { id: 'vale:skitterling', type: 'skitterling', x: 28.0, z: -88.7, facing: 1.0 },
    { id: 'vale:brute', type: 'brute', x: 59.0, z: -92.5, facing: 4.4 },

    // The traveller. One person on the trail, no camp and no post. Where it
    // is first seen only decides where it starts walking.
    { id: 'vale:herald', type: 'herald', x: -6, z: 22, facing: 0.4 },

    // The wild camps. The raiders roam their camp in loose packs (`pack` names
    // the camp so EnemyManager groups each tribe's own); the tribesmen belong
    // to their posts and keep the fires and the drums going.
    // Every camp's people, doubled: each member gets a second at a step round
    // the ring, clear of the huts by the body resolve. The camps read busier
    // without changing the layout.
    ...TRIBES.flatMap((tribe) =>
      tribe.memberSpawns.flatMap((m, mi) =>
        [0, 1].map((k) => {
          const a = (m.a * Math.PI) / 180 + (k ? 0.14 : 0);
          const r = (m.r ?? tribe.spawnRadius) + (k ? 1.3 : 0);
          return {
            id: `${tribe.key}:m${mi}:${k}`,
            type: m.type,
            x: +(tribe.x + Math.sin(a) * r).toFixed(2),
            z: +(tribe.z + Math.cos(a) * r).toFixed(2),
            facing: m.face != null ? (m.face * Math.PI) / 180 : a + Math.PI,
            tribe: tribe.key,
            ...(m.type === 'raider' ? { pack: tribe.key } : { pack: null }),
            ...(m.role ? { role: m.role } : {}),
            title: m.title ?? (m.type === 'raider' ? tribe.raiderName : tribe.tribesmanName),
          };
        })
      )
    ),
    // Two wayfarers per camp leave the fires and walk the whole vale. They
    // keep no pack and no leash; their data lives with their camp.
    ...TRIBES.flatMap((tribe) =>
      [0, 1].map((k) => ({
        id: `${tribe.key}:w${k}`,
        type: 'raider',
        x: +(tribe.x + (k ? 5 : -5)).toFixed(2),
        z: +(tribe.z + (k ? 3 : -3)).toFixed(2),
        facing: k ? Math.PI : 0,
        roam: 'world',
        tribe: tribe.key,
        pack: null,
        title: `${tribe.raiderName} Wayfarer`,
      }))
    ),
  ],

  // Ten rune-carved boulders: one landmark, three large, three medium and
  // three small. `mode` says how the marks behave — pulse, drift, static or
  // dark (carved marks with no light). Positions spread across the whole vale,
  // well clear of the camps, the cave, the shrine and the measuring ring.
  glyphRocks: [
    { x: 140, z: 235, size: 'huge', mode: 'pulse', color: '#a9f0c8' },
    { x: -220, z: 140, size: 'large', mode: 'drift', color: '#9fd8ff' },
    { x: 250, z: -180, size: 'large', mode: 'static', color: '#b8a6ff' },
    { x: 60, z: -320, size: 'large', mode: 'pulse', color: '#f0c879' },
    { x: -150, z: -230, size: 'medium', mode: 'drift', color: '#9fd8ff' },
    { x: 350, z: 90, size: 'medium', mode: 'static', color: '#7fe6c8' },
    { x: -90, z: 360, size: 'medium', mode: 'dark' },
    { x: 35, z: 150, size: 'small', mode: 'pulse', color: '#9fd8ff' },
    { x: -330, z: -60, size: 'small', mode: 'drift', color: '#d8a6ff' },
    { x: 190, z: 330, size: 'small', mode: 'dark' },
  ],

  // Working farms. Each entry builds one farmstead with its own farmer, wife,
  // animals and field; every production number below overrides CONFIG.farm.
  // Adding a farm is another object in this list, on its own clear ground.
  farms: [
    {
      id: 'greenrow',
      name: 'Greenrow Farm',
      x: 100,
      z: 95,
      seed: 6301,
      crop: 'wheat',
      cropColor: '#d9bd63',
      milkEvery: 16,
      eggEvery: 10,
      laundryEvery: 24,
      animals: { cows: 2, pigs: 3, sheep: 4, chickens: 6, ducks: 3, horses: 2 },
      field: { sprout: 16, grow: 24, stubble: 12, yield: 28 },
    },
  ],

  // A few shallow lakes. Terrain carves the basin and bank, Lakes builds the
  // water, reeds and fish school. Fish stock recovers slowly; a fish house
  // takes fish from its linked lake.
  lakes: [
    { id: 'heron', name: 'Heron Lake', x: -130, z: 235, r: 26, depth: 1.05, fishMax: 48, fishRegen: 0.14, seed: 9501 },
    { id: 'stillwater', name: 'Stillwater', x: 260, z: -40, r: 24, depth: 0.95, fishMax: 36, fishRegen: 0.12, seed: 9502 },
    { id: 'mirrorfen', name: 'Mirrorfen', x: -250, z: 40, r: 22, depth: 0.85, fishMax: 32, fishRegen: 0.1, seed: 9503 },
  ],

  // Resource sites. Each levels its own shelf (`clear`), builds a themed
  // workplace and produces one resource on the day shift. `camp` names the
  // tribe that runs the work and sends its output to the vale store. The fish
  // house sits on the north shore of Heron Lake and builds a dock over water.
  resourceSites: [
    {
      id: 'ironvein',
      kind: 'mine',
      name: 'Ironvein Mining Camp',
      camp: 'stonewake',
      workerName: 'Ironvein Miner',
      soil: '#6b6559',
      x: -120,
      z: -155,
      seed: 7101,
    },
    {
      id: 'briarhook',
      kind: 'trapper',
      name: 'Briarhook Trapping Camp',
      camp: 'bonecairn',
      workerName: 'Briarhook Trapper',
      soil: '#6d5a42',
      x: 165,
      z: -135,
      seed: 7102,
    },
    {
      id: 'tallow',
      kind: 'smokehouse',
      name: 'Tallow Smokehouse',
      camp: 'ashfang',
      workerName: 'Tallow Smoker',
      soil: '#62564a',
      x: 170,
      z: 260,
      seed: 7103,
    },
    {
      id: 'heronfish',
      kind: 'fishhouse',
      name: 'Heron Fish House',
      camp: 'tidecall',
      workerName: 'Heron Fisher',
      soil: '#5f5847',
      x: -130,
      z: 187,
      lake: 'heron',
      seed: 7104,
    },
  ],

  // Human villages: one small, one medium, one large, one gigantic. Each has
  // its own levelled shelf (`core` flat, `clear` keeps trees out), procedural
  // buildings and people, and needs all four resources with written reasons.
  villages: [
    {
      key: 'millbrook',
      name: 'Millbrook',
      size: 'small',
      population: 16,
      core: 19,
      clear: 28,
      x: -100,
      z: 145,
      seed: 8101,
      soil: '#6d6048',
      accent: '#b98545',
      needs: { ore: 0.35, pelts: 0.35, meat: 0.45, fish: 0.55 },
      needWhy: {
        ore: 'A few ploughs, nails and cart irons',
        pelts: 'A handful of cloaks for a small hamlet',
        meat: 'Small tables and one shared oven',
        fish: 'Heron Lake is close and nets are easy to set',
      },
    },
    {
      key: 'aldergate',
      name: 'Aldergate',
      size: 'medium',
      population: 36,
      core: 30,
      clear: 40,
      x: -300,
      z: 195,
      seed: 8102,
      soil: '#6f6149',
      accent: '#7f8f4f',
      needs: { ore: 0.6, pelts: 0.55, meat: 0.75, fish: 0.7 },
      needWhy: {
        ore: 'Ploughs, cart irons and a busy forge',
        pelts: 'Winter cloaks for tradesfolk and drivers',
        meat: 'Many households and a market to feed',
        fish: 'The market sells fresh and salted fish',
      },
    },
    {
      key: 'kingsbridge',
      name: 'Kingsbridge',
      size: 'large',
      population: 72,
      core: 43,
      clear: 55,
      x: 335,
      z: 165,
      seed: 8103,
      soil: '#6b5e4a',
      accent: '#9a4b3c',
      needs: { ore: 1.05, pelts: 0.8, meat: 1.1, fish: 1.0 },
      needWhy: {
        ore: 'Walls, tools and workshops need iron',
        pelts: 'Cloaks, bedding and leather for a market town',
        meat: 'Town tables, taverns and bakeries',
        fish: 'Salted fish goes to town tables and shops',
      },
    },
  ],

  // Counts grow with the ground (14.6x the old area), so the forest keeps the
  // same density. All of it still merges into three meshes.
  props: {
    pines: 2400,
    broadleaf: 1760,
    deadTrees: 416,
    boulders: 1024,
    bushes: 1920,
    ferns: 4160,
    tufts: 8320,
  },
};
