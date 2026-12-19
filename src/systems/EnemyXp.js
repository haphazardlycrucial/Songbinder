/**
 * EnemyXp — the one place a mob's kill xp is worked out.
 *
 * Health sets the base (vitalityMax / healthDivisor). `danger` is the one
 * multiplier for what health does not show: damage, armour, speed and reach.
 * Behaviour tags add or subtract a share, and their shares are added before
 * the one multiply. Tags not listed in CONFIG.progression.enemyXp.tags are
 * cosmetic and change nothing. A tag in zeroTags makes the enemy pay 0 xp.
 *
 * A def's `rank` is a HUD label and a quick design check, never an input to
 * the number. Progression, Herald and the HUD all read Enemy.xpValue, which
 * is computed here once when the enemy is made.
 */
import { CONFIG } from '../core/Config.js';

const XP = CONFIG.progression.enemyXp;

/** Sum of the behaviour-tag shares for one enemy definition. */
export function tagBonus(tags = []) {
  if (!Array.isArray(tags)) return 0;
  let bonus = 0;
  for (const tag of new Set(tags)) bonus += XP.tags[tag] ?? 0;
  return bonus;
}

/** The kill xp for one enemy definition. */
export function enemyXp(def) {
  if (!def) return 0;

  const tags = Array.isArray(def.tags) ? def.tags : [];
  if (tags.some((tag) => XP.zeroTags.includes(tag))) return 0;

  const health = Math.max(0, Number(def.vitalityMax) || 0);
  const danger = Number.isFinite(def.danger) ? Math.max(0, def.danger) : 1;
  const tagFactor = Math.max(0, 1 + tagBonus(tags));
  const xp = Math.max(0, Math.round((health / XP.healthDivisor) * danger * tagFactor));

  if (import.meta.env?.DEV && xp > 0) {
    const band = XP.ranks[def.rank];
    if (band && (xp < band.min || xp > band.max)) {
      console.warn(
        `[EnemyXp] ${def.name ?? 'Enemy'} gives ${xp} xp, outside the ${def.rank} band (${band.min}–${band.max}).`
      );
    }
  }
  return xp;
}
