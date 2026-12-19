/**
 * StatData — the bard's six attributes, the numbers they derive and the copy
 * the character sheet shows.
 *
 * One file owns the formulas: Player applies them, Damage and SongSystem read
 * the results, CharacterSheet only displays them. Adding a stat means adding
 * an entry here and one consumer, not teaching every screen a new number.
 */
import { CONFIG } from '../core/Config.js';

export const BASE_STAT = 10;
export const FREE_POINTS = 10;

export const PRIMARIES = [
  {
    id: 'might',
    name: 'Might',
    summary: 'Armor and poise.',
    detail:
      'Your frame and your nerve. Armor blunts physical damage; poise decides how much damage a hit must deal to break a song you are singing.',
    effect: (d) =>
      `Armor ${d.armor.toFixed(0)} · break threshold ${d.breakThreshold.toFixed(1)} (8 + ${d.poise.toFixed(1)} poise).`,
  },
  {
    id: 'vitality',
    name: 'Vitality',
    summary: 'Health and regeneration.',
    detail:
      'How much punishment you can take and how quickly you recover once you are out of combat.',
    effect: (d) =>
      `Max vitality ${Math.round(d.maxVitality)} · regeneration ${d.regen.toFixed(1)}/s.`,
  },
  {
    id: 'agility',
    name: 'Agility',
    summary: 'Movement, dodge and crit.',
    detail:
      'Quickness of body. Raises your ground speed, your chance to slip a physical hit, and your critical chance.',
    effect: (d) =>
      `Movement ${(CONFIG.player.speed * d.moveMult).toFixed(1)} m/s · dodge ${(d.dodgeChance * 100).toFixed(1)}% · crit ${(d.critChance * 100).toFixed(1)}%.`,
  },
  {
    id: 'intellect',
    name: 'Intellect',
    summary: 'Song power and cast speed.',
    detail:
      'Craft and execution. Strengthens every song and shortens the time it takes to sing one, up to a cap that keeps five songs the ceiling.',
    effect: (d) =>
      `Song power ×${d.songPower.toFixed(2)} · cast time ${(CONFIG.songs.castTime * d.castTimeMult).toFixed(2)} s.`,
  },
  {
    id: 'spirit',
    name: 'Spirit',
    summary: 'Focus and warding.',
    detail:
      'Concentration. Reduces fizzles and cast pushback, and blunts arcane damage.',
    effect: (d) =>
      `Focus ${d.focus.toFixed(1)} · fizzle ${(d.fizzleChance * 100).toFixed(1)}% · warding ${d.warding.toFixed(0)}.`,
  },
  {
    id: 'presence',
    name: 'Presence',
    summary: 'Song radius and pacify.',
    detail:
      'Force of personality. Widens your songs and makes the lullaby’s calm stronger.',
    effect: (d) =>
      `Song radius +${((d.radiusMult - 1) * 100).toFixed(0)}% · pacify +${((d.pacifyMult - 1) * 100).toFixed(0)}%.`,
  },
];

export const DERIVED = [
  {
    id: 'maxVitality',
    name: 'Max vitality',
    detail: 'Damage you can take before going down. 60 + 4 per point of Vitality.',
    format: (d) => `${Math.round(d.maxVitality)}`,
  },
  {
    id: 'regen',
    name: 'Regeneration',
    detail: 'Health per second after six seconds out of combat. 6 + 0.3 per point of Vitality.',
    format: (d) => `${d.regen.toFixed(1)}/s`,
  },
  {
    id: 'armor',
    name: 'Armor',
    detail: 'Physical mitigation. 1.6 per point of Might; mitigation = armor / (armor + 60).',
    format: (d) => `${d.armor.toFixed(0)}`,
  },
  {
    id: 'warding',
    name: 'Warding',
    detail: 'Arcane mitigation. 2 per point of Spirit; mitigation = warding / (warding + 60).',
    format: (d) => `${d.warding.toFixed(0)}`,
  },
  {
    id: 'songPower',
    name: 'Song power',
    detail: 'Multiplier on every song. +1% per point of Intellect above 10.',
    format: (d) => `×${d.songPower.toFixed(2)}`,
  },
  {
    id: 'castTime',
    name: 'Cast time',
    detail:
      'Seconds to sing a song. 2.8 s, shorter by 0.6% per point of Intellect above 10, capped at 0.85× so five songs stays the ceiling.',
    format: (d) => `${(CONFIG.songs.castTime * d.castTimeMult).toFixed(2)} s`,
  },
  {
    id: 'move',
    name: 'Movement',
    detail: 'Ground speed. +0.5% per point of Agility above 10, capped at +20%.',
    format: (d) => `${(CONFIG.player.speed * d.moveMult).toFixed(1)} m/s`,
  },
  {
    id: 'dodge',
    name: 'Dodge',
    detail: 'Chance to avoid a physical hit completely. +0.5% per point of Agility above 10, capped at 25%.',
    format: (d) => `${(d.dodgeChance * 100).toFixed(1)}%`,
  },
  {
    id: 'crit',
    name: 'Crit',
    detail: 'Critical chance. 12% + 0.3% per point of Agility above 10, capped at 25%.',
    format: (d) => `${(d.critChance * 100).toFixed(1)}%`,
  },
  {
    id: 'focus',
    name: 'Focus',
    detail:
      'Reduces fizzle chance and cast pushback. 0.6 per point of Spirit above 10 + 0.2 per point of Intellect above 10.',
    format: (d) => `${d.focus.toFixed(1)}`,
  },
  {
    id: 'poise',
    name: 'Poise',
    detail: 'A hit must deal 8 + poise damage to break a song you are singing. 0.8 per point of Might above 10.',
    format: (d) => `${d.poise.toFixed(1)}`,
  },
];

export const PRIMARY_IDS = PRIMARIES.map((stat) => stat.id);

export function createPrimaries() {
  return PRIMARY_IDS.reduce((out, id) => {
    out[id] = BASE_STAT;
    return out;
  }, {});
}

/** Points above the base 10 already spent. */
export function pointsSpent(primaries) {
  return PRIMARY_IDS.reduce((sum, id) => sum + Math.max(0, (primaries[id] ?? BASE_STAT) - BASE_STAT), 0);
}

/**
 * Keep a point spread legal: integers, base 10, and at most `budget` spent.
 * The budget is the creation points plus one per level, so the Player passes
 * its own total in; nothing else may hand out points.
 */
export function normalizePrimaries(input = {}, budget = FREE_POINTS) {
  const src = input && typeof input === 'object' ? input : {};
  const out = createPrimaries();
  const cap = Math.floor(Number(budget));
  let left = Number.isFinite(cap) ? Math.max(0, cap) : 0;
  for (const id of PRIMARY_IDS) {
    // A saved value that is not a number must never turn the spread into NaN:
    // one bad field would otherwise poison every stat derived from it.
    const raw = Math.floor(Number(src[id]));
    const wanted = Math.max(BASE_STAT, Number.isFinite(raw) ? raw : BASE_STAT);
    const extra = Math.min(wanted - BASE_STAT, left);
    out[id] = BASE_STAT + extra;
    left -= extra;
  }
  return out;
}

export function deriveStats(primaries) {
  const value = (id) => primaries[id] ?? BASE_STAT;
  const over = (id) => Math.max(0, value(id) - BASE_STAT);

  const maxVitality = 60 + value('vitality') * 4;
  const regen = 6 + value('vitality') * 0.3;
  const armor = value('might') * 1.6;
  const warding = value('spirit') * 2;

  const poise = over('might') * 0.8;
  const focus = over('spirit') * 0.6 + over('intellect') * 0.2;
  const dodgeChance = Math.min(0.25, over('agility') * 0.005);
  const critChance = Math.min(0.25, 0.12 + over('agility') * 0.003);
  const moveMult = Math.min(1.2, 1 + over('agility') * 0.005);

  const songPower = 1 + over('intellect') * 0.01;
  const castTimeMult = Math.max(0.85, 1 - over('intellect') * 0.006);
  const radiusMult = 1 + over('presence') * 0.01;
  const pacifyMult = 1 + over('presence') * 0.02;

  const fizzleChance = Math.max(0.01, 0.05 - focus * 0.004);
  const pushbackResist = focus / (focus + 25);
  const breakThreshold = 8 + poise;

  return {
    maxVitality,
    regen,
    armor,
    warding,
    poise,
    focus,
    dodgeChance,
    critChance,
    moveMult,
    songPower,
    castTimeMult,
    radiusMult,
    pacifyMult,
    fizzleChance,
    pushbackResist,
    breakThreshold,
  };
}

/** The shape systems/Damage.js reads. */
export function combatStats(derived) {
  return {
    power: 0.15 + (derived.songPower - 1),
    damageBonus: 0,
    critChance: derived.critChance,
    critMultiplier: 1.8,
    armor: derived.armor,
    warding: derived.warding,
    damageTakenMult: 1,
    dodgeChance: derived.dodgeChance,
  };
}
