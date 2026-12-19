/**
 * KingdomData.js — the plan of Crownmere: levels, rooms, ramps and the street
 * layout of its three rings. One set of numbers drives geometry, walkable
 * floors, collision and the residents' routes.
 *
 * Local coordinates are metres from the kingdom centre. +Z is south (the main
 * gate and the road from the vale), -Z is north, +X is east.
 */

export const KINGDOM = {
  key: 'kingdom',
  name: 'Crownmere',
  castleName: 'Crownmere Castle',
  x: -6,
  z: -220,
  radius: 106, // outer wall centreline
  flatRadius: 118,
  blendRadius: 138,
  // Terraces climb like steps. Each ring is 3.4 m above the one outside it.
  B: 2.9, // vale shelf
  L: 4.3, // lower ring (poor)
  M: 7.7, // middle ring (trades)
  U: 11.1, // upper ring (nobles)
  C: 14.5, // castle plateau
  // Inside the keep.
  G: 14.8, // ground floor
  F2: 20.4, // first upper floor (G + 5.6)
  D: 10.0, // dungeon (G - 4.8)
  // Ring radii.
  lowerIn: 76,
  midIn: 55,
  upperIn: 34,
  // Keep footprint: outer half extents and the clear interior half extents.
  halfW: 20,
  halfD: 25,
  wallT: 1.2,
  inW: 18.8,
  inD: 23.8,
  upperSouth: 12.0, // the upper floor stops here; south of it is roof space
  // Stair well in the keep: bottom at z=6, top at z=-5.
  stairHalf: 2.6,
  stairNorth: -5.0,
  stairSouth: 6.0,
  // Dungeon shaft and cell block.
  dunW: 16,
  dunSouth: -5.5,
  dunNorth: -24,
  dunStairX0: 6.35,
  dunStairX1: 9.05,
  dunStairNorth: -22,
  dunStairSouth: -11,
  dunCeil: 3.05,
  // Exterior heights.
  roofEave: 25.75,
  roofRidge: 31.2,
  towerTop: 33.4,
  towerPeak: 38.4,
  ceilG: 20.1, // underside of the upper floor
  ceilF2: 25.4, // ceiling of the upper rooms
  // Gates are directions in the polar convention below (0 = south, +90 = east).
  gateAngles: [0, Math.PI / 2, Math.PI, -Math.PI / 2],
};

/** Polar helper: angle 0 is south (+Z), +PI/2 is east (+X). */
export function polar(radius, angle) {
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
}

export const DEG = Math.PI / 180;

/** Throne dais and seats (local coordinates). Both thrones face south (+Z). */
export const THRONES = {
  dais: { x0: 7.2, x1: 14.8, z0: -4.8, z1: 1.0, y: KINGDOM.G + 0.5 },
  king: { x: 9.9, z: -2.7 },
  queen: { x: 12.1, z: -2.7 },
};

/** Dungeon cells: rectangles, barred-front door centres and which stand open. */
export const DUNGEON_CELLS = [
  { id: 'n1', rect: { x0: -15.6, x1: -6.3, z0: -23.6, z1: -16.1 }, door: { x: -11.1, z: -15.8, w: 1.6 }, open: false },
  { id: 'n2', rect: { x0: -5.0, x1: 4.0, z0: -23.6, z1: -16.1 }, door: { x: -0.4, z: -15.8, w: 1.6 }, open: false },
  { id: 'n3', rect: { x0: 11.4, x1: 15.6, z0: -23.6, z1: -16.1 }, door: { x: 13.6, z: -15.8, w: 1.4 }, open: false },
  { id: 's1', rect: { x0: -15.6, x1: -10.3, z0: -10.2, z1: -6.2 }, door: { x: -13.1, z: -10.4, w: 1.5 }, open: false },
  { id: 's2', rect: { x0: -9.3, x1: -3.9, z0: -10.2, z1: -6.2 }, door: { x: -6.6, z: -10.4, w: 1.5 }, open: true },
  { id: 's3', rect: { x0: -2.9, x1: 2.5, z0: -10.2, z1: -6.2 }, door: { x: -0.2, z: -10.4, w: 1.4 }, open: false },
  { id: 's4', rect: { x0: 3.5, x1: 8.9, z0: -10.2, z1: -6.2 }, door: { x: 4.6, z: -10.4, w: 1.5 }, open: true },
  { id: 's5', rect: { x0: 9.9, x1: 15.6, z0: -10.2, z1: -6.2 }, door: { x: 12.9, z: -10.4, w: 1.4 }, open: false },
];

/** Courtyard / forecourt points people and routes refer to. */
export const CASTLE_SPOTS = {
  forecourt: { x: 0, z: 29.5 },
  courtyard: { x: 0, z: 36.0 },
  entranceOutside: { x: 0, z: 26.6 },
  entranceInside: { x: 0, z: 22.2 },
};

/**
 * Ramps climb across every terrace wall on all four axes.
 * `outer` is the low end (radius, height), `inner` the high end.
 */
export const RAMPS = {
  gate: { outer: [116, KINGDOM.B], inner: [103, KINGDOM.L], halfWidth: 3.1, steps: 12 },
  lowerMid: { outer: [79, KINGDOM.L], inner: [71, KINGDOM.M], halfWidth: 2.8, steps: 12 },
  midUpper: { outer: [58, KINGDOM.M], inner: [50, KINGDOM.U], halfWidth: 2.8, steps: 12 },
  upperPlateau: { outer: [37.5, KINGDOM.U], inner: [29.5, KINGDOM.C], halfWidth: 2.8, steps: 12 },
};
export const RAMP_AXES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** Interior room rectangles for the HUD place name, checked in this order. */
export const ROOMS = [
  // Ground floor.
  { id: 'kitchen', name: 'Castle Kitchen', level: 'G', x0: 11.2, x1: 18.8, z0: 15.3, z1: 23.8 },
  { id: 'ballroom', name: 'Grand Ballroom', level: 'G', x0: -18.8, x1: -3.4, z0: -5.0, z1: 15.3 },
  { id: 'throne', name: 'Throne Room', level: 'G', x0: 3.4, x1: 18.8, z0: -5.0, z1: 15.3 },
  { id: 'treasury', name: 'The Treasure Vault', level: 'G', x0: -18.8, x1: -9.8, z0: -23.8, z1: -5.0 },
  { id: 'guardroom', name: 'Castle Guard Room', level: 'G', x0: 9.8, x1: 18.8, z0: -23.8, z1: -5.0 },
  { id: 'northhall', name: 'Castle North Hall', level: 'G', x0: -9.8, x1: 9.8, z0: -23.8, z1: -5.0 },
  { id: 'stairhall', name: 'Grand Stair Hall', level: 'G', x0: -3.4, x1: 3.4, z0: -5.0, z1: 15.3 },
  { id: 'foyer', name: 'Grand Foyer', level: 'G', x0: -11.2, x1: 11.2, z0: 15.3, z1: 23.8 },
  // Upper floor.
  { id: 'bedchamber', name: 'Royal Bedchamber', level: 'F2', x0: -18.8, x1: -3.2, z0: -23.8, z1: -8.6 },
  { id: 'council', name: 'Council Chamber', level: 'F2', x0: 3.2, x1: 18.8, z0: -23.8, z1: -8.6 },
  { id: 'uppercorridor', name: 'Upper Gallery', level: 'F2', x0: -3.2, x1: 3.2, z0: -23.8, z1: -8.6 },
  { id: 'library', name: 'Royal Library', level: 'F2', x0: -18.8, x1: -3.0, z0: -5.0, z1: 12.0 },
  { id: 'solar', name: 'Royal Solar', level: 'F2', x0: 3.0, x1: 18.8, z0: -5.0, z1: 12.0 },
  { id: 'landing', name: 'Upper Landing', level: 'F2', x0: -18.8, x1: 18.8, z0: -8.6, z1: -5.0 },
];

/** Street angles (degrees, polar convention) and radii for each ring. */
export const CITY_PLAN = {
  // Free sector centres between the four cardinal gates.
  sectors: [45, 135, 225, 315],
  // Lower ring: 5 shacks against the inner wall and 6 against the outer wall
  // per sector, for 44 cramped buildings in all.
  poorInner: { radius: 82.0, offsets: [-30, -15, 0, 15, 30] },
  poorOuter: { radius: 98.2, offsets: [-29.5, -17.7, -5.9, 5.9, 17.7, 29.5] },
  // Middle ring: two rows of four townhouses per sector (32 buildings).
  midInner: { radius: 61.3, offsets: [-22, -7.3, 7.3, 22] },
  midOuter: { radius: 69.7, offsets: [-22, -7.3, 7.3, 22] },
  // Upper ring: six manors, leaving the north-west sector to the royal stables.
  manors: [
    { angle: 32, radius: 47.9, style: 0 },
    { angle: 58, radius: 47.9, style: 1 },
    { angle: 122, radius: 47.9, style: 2 },
    { angle: 148, radius: 47.9, style: 3 },
    { angle: 302, radius: 47.9, style: 4 },
    { angle: 328, radius: 47.9, style: 5 },
  ],
  stable: { angle: 225, radius: 49.2, paddockInner: 36.4, paddockOuter: 45.2, halfSpan: 13.5 },
};
