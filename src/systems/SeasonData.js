/**
 * SeasonData — the look, wildlife and weather tables for the four seasons.
 *
 * Timing lives in CONFIG.seasons and DayCycle. This file holds only what the
 * player sees. Every table has one row per season, so a season can be retuned
 * in one place. DayCycle hands out a blend of weights (for example 0.6 spring
 * and 0.4 winter during the two-week overlap); the helpers below mix any row
 * by those weights, so every visual changes together and smoothly.
 *
 * The look is based on the American Midwest: fresh green springs with
 * redbud and dogwood blossom, warm deep-green summers with golden wheat,
 * amber and red falls with drifting leaves, and cold grey winters with bare
 * broadleaf trees, frosted pines, snow cover and snowfall.
 */
import { Color } from 'three';

export const SEASON_ORDER = ['spring', 'summer', 'fall', 'winter'];

export const SEASONS = {
  spring: {
    id: 'spring',
    name: 'Spring',
    months: ['March', 'April', 'May'],
    blurb: 'Thaw, fresh green and blossom.',
  },
  summer: {
    id: 'summer',
    name: 'Summer',
    months: ['June', 'July', 'August'],
    blurb: 'Deep shade, long warm days and golden fields.',
  },
  fall: {
    id: 'fall',
    name: 'Fall',
    months: ['September', 'October', 'November'],
    blurb: 'Red and gold leaves, cool wind and harvest.',
  },
  winter: {
    id: 'winter',
    name: 'Winter',
    months: ['December', 'January', 'February'],
    blurb: 'Bare trees, frost, snow and short grey days.',
  },
};

// March first, so Spring owns the first three months of the year.
export const MONTH_NAMES = [
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
];

// Colour grades multiply the time-of-day sky from DayData.js. Tints stay close
// to white so night stays dark and dawn still glows. Intensities scale the sun
// and sky fill. fogNear/fogFar scale CONFIG.world fog distances (lower = hazier).
export const SKY_GRADE = {
  spring: {
    top: '#e3efe3',
    bottom: '#eff5e3',
    fog: '#eaf3e4',
    sun: '#fff7e6',
    hemiSky: '#e6f2e7',
    hemiGround: '#e6f0da',
    sunScale: 1.0,
    hemiScale: 1.0,
    fogNear: 1.0,
    fogFar: 1.0,
  },
  summer: {
    top: '#eef5e8',
    bottom: '#fbf5df',
    fog: '#f6f2df',
    sun: '#fff9e5',
    hemiSky: '#eef5ec',
    hemiGround: '#ebf2e0',
    sunScale: 1.12,
    hemiScale: 1.05,
    fogNear: 1.04,
    fogFar: 1.06,
  },
  fall: {
    top: '#f1e6d4',
    bottom: '#ffe3ba',
    fog: '#f4ddbe',
    sun: '#ffe0af',
    hemiSky: '#f2e7d8',
    hemiGround: '#f3e1c2',
    sunScale: 0.98,
    hemiScale: 0.97,
    fogNear: 0.95,
    fogFar: 0.96,
  },
  winter: {
    top: '#c7d4e5',
    bottom: '#d3dee9',
    fog: '#c8d4e0',
    sun: '#e4edff',
    hemiSky: '#dfe8f3',
    hemiGround: '#dde6ef',
    sunScale: 0.72,
    hemiScale: 0.86,
    fogNear: 0.76,
    fogFar: 0.72,
  },
};

// Weather and ambient wildlife weights. Values are 0..1 (rain, snow etc. are
// then scaled by a slow passing front in SeasonFX). A blend of neighbouring
// seasons mixes these, so late fall can show leaves and first snow together.
export const WEATHER = {
  spring: {
    cloudCover: 0.58,
    cloudDark: 0.24,
    rain: 0.55,
    snow: 0.0,
    leafFall: 0.0,
    petals: 0.7,
    fireflies: 0.0,
    butterflies: 0.65,
  },
  summer: {
    cloudCover: 0.36,
    cloudDark: 0.08,
    rain: 0.16,
    snow: 0.0,
    leafFall: 0.0,
    petals: 0.08,
    fireflies: 0.9,
    butterflies: 0.85,
  },
  fall: {
    cloudCover: 0.62,
    cloudDark: 0.3,
    rain: 0.48,
    snow: 0.05,
    leafFall: 0.95,
    petals: 0.0,
    fireflies: 0.08,
    butterflies: 0.15,
  },
  winter: {
    cloudCover: 0.82,
    cloudDark: 0.46,
    rain: 0.04,
    snow: 0.95,
    leafFall: 0.0,
    petals: 0.0,
    fireflies: 0.0,
    butterflies: 0.0,
  },
};

// Ground: a colour grade on the terrain and how much snow lies on it.
export const GROUND = {
  spring: { tint: '#edf5e1', snowCover: 0.08 },
  summer: { tint: '#f7f4de', snowCover: 0.0 },
  fall: { tint: '#ffe3b9', snowCover: 0.02 },
  winter: { tint: '#dbe3ec', snowCover: 0.96 },
};

// Seasonal foliage palette slots. The shader palette index is slot + 1;
// index 0 is white and unused. Pines keep their needles all year (frosted in
// winter). Broadleaf canopies fade their colour and shrink to bare branches as
// winter rises. Redbud / dogwood opens pink in spring.
export const FOLIAGE_SLOTS = ['pine', 'maple', 'oak', 'birch', 'redbud', 'bush', 'fern', 'tuft'];
export const FOLIAGE_INDEX = Object.fromEntries(FOLIAGE_SLOTS.map((slot, i) => [slot, i + 1]));

export const FOLIAGE_PALETTE = {
  spring: ['#4b7048', '#7fae4b', '#89ad4d', '#a3bf58', '#e39ab0', '#739a4c', '#5f8542', '#7ea049'],
  summer: ['#31553a', '#3c6a31', '#497238', '#608442', '#557c41', '#456d36', '#406531', '#5b7f3d'],
  fall: ['#3a5940', '#c4452a', '#c67a2e', '#e2b43a', '#b56a3c', '#a15330', '#a38640', '#b39a58'],
  winter: ['#6e877e', '#6a5849', '#6c5b4c', '#786a58', '#725b52', '#73675c', '#756a5b', '#9a8a6c'],
};

// Wildlife activity by season. 1 is normal; 0 hides the animal. Bears den all
// winter and wake in spring; squirrels and deer slow down; wolves roam more.
export const CRITTER_ACTIVITY = {
  spring: { squirrel: 1.0, rabbit: 1.05, fox: 1.0, deer: 1.0, wolf: 0.86, bear: 1.0 },
  summer: { squirrel: 1.0, rabbit: 1.0, fox: 1.0, deer: 1.0, wolf: 0.82, bear: 1.0 },
  fall: { squirrel: 1.15, rabbit: 1.0, fox: 1.05, deer: 1.1, wolf: 1.0, bear: 1.1 },
  winter: { squirrel: 0.75, rabbit: 0.85, fox: 1.0, deer: 0.75, wolf: 1.15, bear: 0.0 },
};

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const hexCache = new Map();

function colorOf(hex) {
  let color = hexCache.get(hex);
  if (!color) {
    color = new Color(hex);
    hexCache.set(hex, color);
  }
  return color;
}

/** Mix one numeric field from a per-season table by the season weights. */
export function blendNumber(weights, table, field) {
  let sum = 0;
  for (const id of SEASON_ORDER) {
    const w = weights?.[id] ?? 0;
    if (w <= 0) continue;
    sum += w * (table[id]?.[field] ?? 0);
  }
  return sum;
}

/** Mix one hex colour field from a per-season table into `out` (a Color). */
export function blendColor(weights, table, field, out) {
  let r = 0;
  let g = 0;
  let b = 0;
  for (const id of SEASON_ORDER) {
    const w = weights?.[id] ?? 0;
    if (w <= 0) continue;
    const color = colorOf(table[id][field]);
    r += color.r * w;
    g += color.g * w;
    b += color.b * w;
  }
  out.setRGB(clamp01(r), clamp01(g), clamp01(b));
  return out;
}

/** Mix the whole weather row by season weights. */
export function blendWeather(weights) {
  const out = {};
  for (const key of Object.keys(WEATHER.spring)) {
    out[key] = blendNumber(weights, WEATHER, key);
  }
  return out;
}

export function snowCoverFor(weights) {
  return blendNumber(weights, GROUND, 'snowCover');
}

export function groundTintFor(weights, out) {
  return blendColor(weights, GROUND, 'tint', out);
}

export function critterActivityFor(weights, type) {
  let sum = 0;
  for (const id of SEASON_ORDER) {
    const w = weights?.[id] ?? 0;
    if (w <= 0) continue;
    sum += w * (CRITTER_ACTIVITY[id]?.[type] ?? 1);
  }
  return sum;
}

/**
 * Fill a flat Float32Array palette for the foliage shader.
 * Layout: slot 0 = white, slots 1..8 = FOLIAGE_SLOTS order. Each slot is rgb.
 */
export function blendFoliagePalette(weights, out) {
  out[0] = 1;
  out[1] = 1;
  out[2] = 1;
  for (let slot = 0; slot < FOLIAGE_SLOTS.length; slot++) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const id of SEASON_ORDER) {
      const w = weights?.[id] ?? 0;
      if (w <= 0) continue;
      const color = colorOf(FOLIAGE_PALETTE[id][slot]);
      r += color.r * w;
      g += color.g * w;
      b += color.b * w;
    }
    const o = (slot + 1) * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
  return out;
}

export function dominantSeason(weights) {
  let best = SEASON_ORDER[0];
  let bestWeight = -1;
  for (const id of SEASON_ORDER) {
    const w = weights?.[id] ?? 0;
    if (w > bestWeight) {
      best = id;
      bestWeight = w;
    }
  }
  return best;
}
