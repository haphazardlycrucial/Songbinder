/**
 * Damage — the one path every point of damage in the game travels.
 *
 * The pipeline is deliberately flat and readable so new stats can be added
 * without restructuring anything:
 *
 *   base
 *   × (1 + power + damageBonus)      attacker scaling
 *   × type multiplier                physical vs arcane
 *   × (1 - mitigation)               armour vs physical, warding vs arcane
 *   × damageTakenMult                defender-side debuffs/buffs
 *   × variance                       ±10% so numbers breathe
 *   × crit multiplier                rolled from critChance
 *
 * Both the bard and the mobs are just "actors with a stats object", so the
 * same function resolves a chant tick and a brute's club.
 *
 * Adding a stat later: add the field to the stat source (StatData.js for the
 * bard, Config.enemies for mobs) and one line here. Nothing else needs to know.
 */
import { CONFIG } from '../core/Config.js';

export const DAMAGE_TYPES = {
  physical: { label: 'physical', multiplier: 1 },
  arcane: { label: 'arcane', multiplier: 1 },
};

const NEUTRAL = {
  power: 0,
  damageBonus: 0,
  critChance: 0,
  critMultiplier: 1.75,
  armor: 0,
  warding: 0,
  damageTakenMult: 1,
  dodgeChance: 0,
};

/** Pure function: no side effects, fully testable. */
export function resolveDamage(attacker, defender, { base, type = 'physical', canCrit = true } = {}) {
  const combat = CONFIG.combat;
  const atk = attacker?.stats ?? NEUTRAL;
  const def = defender?.stats ?? NEUTRAL;
  const typeDef = DAMAGE_TYPES[type] ?? DAMAGE_TYPES.physical;

  // Dodge avoids a physical hit outright; arcane songs always land.
  if (type === 'physical' && Math.random() < (def.dodgeChance ?? 0)) {
    return { amount: 0, dodged: true, crit: false, type, mitigation: 0, base };
  }

  const resistance = type === 'physical' ? def.armor ?? 0 : def.warding ?? 0;
  const mitigation = resistance / (resistance + combat.mitigationConstant);
  const powerMult = Math.max(0, 1 + (atk.power ?? 0) + (atk.damageBonus ?? 0));
  const variance = 1 + (Math.random() * 2 - 1) * combat.variance;

  const crit = canCrit && Math.random() < (atk.critChance ?? 0);
  const critMult = crit ? atk.critMultiplier ?? combat.critMultiplier : 1;

  const raw = base * typeDef.multiplier * powerMult * variance * critMult;
  const amount = Math.max(
    combat.minimumDamage,
    Math.round(raw * (1 - mitigation) * (def.damageTakenMult ?? 1))
  );

  return { amount, crit, type, mitigation, base };
}

export class Combat {
  constructor(bus) {
    this.bus = bus;
  }

  /**
   * Deal damage from one actor to another.
   * Defenders own their own reaction (vitality, i-frames, death), and may
   * refuse the hit — which is why the applied flag is returned.
   */
  deal(attacker, defender, { base, type = 'physical', source = null, tags = [], canCrit = true } = {}) {
    if (!defender || defender.dead === true || defender.downed === true) {
      return { amount: 0, crit: false, type, mitigation: 0, applied: false };
    }

    const result = resolveDamage(attacker, defender, { base, type, canCrit });
    if (result.dodged) {
      this.bus.emit('damage:dodged', { attacker, defender, result, source, tags });
      return { ...result, applied: false };
    }

    const applied = defender.applyDamage
      ? defender.applyDamage(result.amount, { attacker, type, source, crit: result.crit, tags })
      : false;

    if (applied !== false) {
      this.bus.emit('damage:dealt', { attacker, defender, result, source, tags });
    }
    return { ...result, applied: applied !== false };
  }
}
