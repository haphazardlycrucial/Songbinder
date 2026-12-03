/**
 * LanternData — every lantern type in one table.
 *
 * A lantern is a look (colour, size), a radius stat and, optionally, the
 * stats it grants while carried. `resolveLantern` folds the radius into the
 * point-light numbers, so nothing else knows the formula:
 *
 *   distance  = base distance × radius        (how far the pool reaches)
 *   intensity = base intensity × radius²      (inverse-square light, so the
 *                                              edge of a bigger pool stays as
 *                                              bright as a small one's)
 *
 * Adding a lantern is one row here. The carried light is the only real light
 * in the game; placed lanterns are fakes (see render/LanternField.js).
 */
import { CONFIG } from '../core/Config.js';

export const LANTERNS = [
  {
    id: 'handlamp',
    name: 'Copper Handlamp',
    color: '#ffc073',
    glass: '#ffdca4',
    glassDim: '#8c7a58',
    radius: 1,
    scale: 1,
    stats: {},
    hint: 'The lamp she set out with. A pace of warm light and nothing more.',
  },
  {
    id: 'waylamp',
    name: 'Brass Waylamp',
    color: '#ffd08a',
    glass: '#ffe7bd',
    glassDim: '#8f7c52',
    radius: 1.4,
    scale: 1.12,
    // A broader flame: the wick is shielded and the brass holds the heat.
    stats: { warding: 8 },
    hint: 'A broad, steady flame — two-fifths more lit ground, and a little warding against the dark.',
  },
  {
    id: 'moonlamp',
    name: 'Moonstone Lamp',
    color: '#bcd4ff',
    glass: '#e8f1ff',
    glassDim: '#6f7a8c',
    radius: 0.85,
    scale: 0.94,
    // A tight, cold light, but the stone itself turns hostile magic aside.
    stats: { warding: 18, critChance: 0.03 },
    hint: 'A cold blue stone in an iron cage: a tighter pool, but strong warding and a sharper eye.',
  },
];

export const LANTERN_BY_ID = new Map(LANTERNS.map((lantern) => [lantern.id, lantern]));

export const DEFAULT_LANTERN_ID = 'handlamp';

/** Look a type up by id, falling back to the starting lamp. */
export function lanternById(id) {
  return LANTERN_BY_ID.get(id) ?? LANTERN_BY_ID.get(DEFAULT_LANTERN_ID);
}

/** Fold a type's radius stat into the numbers the point light actually uses. */
export function resolveLantern(def) {
  const radius = def.radius ?? 1;
  return {
    ...def,
    radius,
    distance: CONFIG.lantern.distance * radius,
    intensity: CONFIG.lantern.intensity * radius * radius,
  };
}
