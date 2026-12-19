/**
 * SongData — the single source of truth for what songs exist and do.
 *
 * Effects are declared as data. `resolveSong` folds in the bard's stats
 * (instruments, level, gear later) so no system needs to know the formulas.
 */
import { CONFIG } from '../core/Config.js';

export const SONGS = [
  {
    id: 'quickstep',
    name: 'Quickstep of the Vale',
    role: 'speed',
    color: '#8ad9a6',
    castTime: CONFIG.songs.castTime,
    duration: CONFIG.songs.duration,
    radius: 0,
    provokes: false,
    effects: { moveSpeedMult: 1.35 },
    hint: 'A bright travelling tune. You move 35% faster while it plays, and leave a thin trail of wisps at your heels.',
  },
  {
    id: 'languor',
    name: 'Languor of the Deep',
    role: 'slow',
    color: '#82b8ea',
    castTime: CONFIG.songs.castTime,
    duration: CONFIG.songs.duration,
    radius: 22,
    provokes: true,
    effects: { enemySpeedMult: 0.6 },
    hint: 'A dragging dirge. Foes within 22 paces move 40% slower — and notice you.',
  },
  {
    id: 'stillheart',
    name: 'Stillheart Lullaby',
    role: 'pacify',
    color: '#c7a6e8',
    castTime: CONFIG.songs.castTime,
    duration: CONFIG.songs.duration,
    radius: 20,
    provokes: false,
    effects: { pacify: { aggroMult: 0.12, speedMult: 0.5 } },
    hint: 'A calming lull. Foes within 20 paces forget their anger and amble. It cannot calm a foe already hunting you.',
  },
  {
    id: 'threnody',
    name: 'Threnody of Thorns',
    role: 'damage',
    color: '#dd9078',
    castTime: CONFIG.songs.castTime,
    duration: CONFIG.songs.duration,
    radius: 0,
    range: 30,
    targeted: true,
    provokes: true,
    effects: { dot: { base: 14, interval: 3, ticks: 5, type: 'arcane' } },
    hint: 'A single thorned verse. One foe within 30 paces takes 14 arcane a tick, five ticks — and it will come for you.',
  },
  {
    id: 'silverbough',
    name: 'Song of the Silver Bow',
    role: 'ranged',
    color: '#a9c9e8',
    castTime: CONFIG.songs.castTime,
    duration: CONFIG.songs.duration,
    radius: 0,
    range: 30,
    targeted: true,
    provokes: true,
    effects: { bow: { base: 10, interval: 2, type: 'arcane' } },
    hint: 'A spectral bow draws in the air. While the song lasts, it looses an arrow at your target every two seconds — arcane damage at thirty paces.',
  },
  {
    id: 'thorns',
    name: 'Song of Thorns',
    role: 'thorns',
    color: '#84a56e',
    castTime: CONFIG.songs.castTime,
    duration: CONFIG.songs.duration,
    radius: 0,
    // Retaliation: every blow that lands on the bard answers the attacker.
    // 12 base arcane sits between the bow's 10 an arrow and the threnody's 14 a tick.
    effects: { thorns: { base: 12, type: 'arcane' } },
    hint: 'A briar wreath coils around you. Every blow that lands on you takes 12 arcane damage in return.',
  },
];

// Keys belong to bar slots, not songs: systems/Loadout.js binds 1–9 and 0 to
// slots, so the numpad stays a pure movement pad and the bar can be rearranged.
export const SONG_BY_ID = new Map(SONGS.map((s) => [s.id, s]));

/** Fold bard stats into a song, producing the numbers this cast actually uses. */
export function resolveSong(def, stats = {}) {
  const p = stats.potencyMult ?? 1;
  const resolved = {
    id: def.id,
    castTime: (def.castTime ?? CONFIG.songs.castTime) * (stats.castTimeMult ?? 1),
    duration: (def.duration ?? CONFIG.songs.duration) * (stats.durationMult ?? 1),
    radius: (def.radius ?? 0) * (stats.radiusMult ?? 1),
    moveSpeedMult: 1,
    enemySpeedMult: 1,
    pacify: null,
    bow: null,
    thorns: null,
  };

  if (def.effects.moveSpeedMult) {
    resolved.moveSpeedMult = 1 + (def.effects.moveSpeedMult - 1) * p;
  }
  if (def.effects.enemySpeedMult) {
    resolved.enemySpeedMult = 1 - (1 - def.effects.enemySpeedMult) * p;
  }
  if (def.effects.pacify) {
    // Presence strengthens the calm; power still scales the rest of the song.
    const calm = stats.pacifyMult ?? p;
    resolved.pacify = {
      aggroMult: Math.max(0, 1 - (1 - def.effects.pacify.aggroMult) * calm),
      speedMult: Math.max(0, 1 - (1 - def.effects.pacify.speedMult) * calm),
    };
  }
  if (def.effects.dot) {
    resolved.dot = { ...def.effects.dot, base: def.effects.dot.base * p };
  }
  if (def.effects.bow) {
    resolved.bow = { ...def.effects.bow, base: def.effects.bow.base * p };
  }
  if (def.effects.thorns) {
    resolved.thorns = { ...def.effects.thorns, base: def.effects.thorns.base * p };
  }
  return resolved;
}
