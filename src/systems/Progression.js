/**
 * Progression — the only owner of experience, levels and camp clears.
 *
 * XP comes from two places and nowhere else: a mob that dies, and a wild
 * camp whose raiders are all down at once. A camp's clear set is emptied by
 * any raider that respawns, so a "clear" means the whole camp was put down
 * inside one spawn window — not that you killed its members one at a time
 * over an afternoon.
 *
 * What XP buys is deliberately one thing: an attribute point per level. The
 * point is spent on the character sheet, which is already the single owner of
 * the spread; this file only tells the Player what it has earned.
 */
import { CONFIG } from '../core/Config.js';

const PG = CONFIG.progression;

/** XP needed to go from `level` to `level + 1`. One curve, one place. */
export function xpForLevel(level) {
  return Math.round(PG.baseXp * Math.pow(level, PG.curve));
}

export class Progression {
  constructor(bus, player, enemies = [], world = null) {
    this.bus = bus;
    this.player = player;
    this.world = world;

    this.level = 1;
    this.xp = 0;
    this.clears = 0;
    this.kills = 0;

    // Camp key -> every raider that camp keeps. A camp is "cleared" when its
    // whole roster is down at the same time.
    this.camps = new Map();
    for (const enemy of enemies) {
      if (!enemy.packCamp) continue;
      const camp = this.camps.get(enemy.packCamp) ?? { key: enemy.packCamp, size: 0 };
      camp.size += 1;
      this.camps.set(enemy.packCamp, camp);
    }
    // Camp key -> the raiders of it currently down.
    this.down = new Map();

    bus.on('enemy:died', ({ enemy, meta }) => this.onKill(enemy, meta));
    bus.on('enemy:respawn', ({ enemy }) => this.onRespawn(enemy));
    bus.on('player:downed', () => this.down.clear());
  }

  get xpToNext() {
    return xpForLevel(this.level);
  }

  get atMaxLevel() {
    return this.level >= PG.maxLevel;
  }

  snapshot() {
    return {
      level: this.level,
      xp: this.xp,
      xpToNext: this.xpToNext,
      clears: this.clears,
      kills: this.kills,
      atMaxLevel: this.atMaxLevel,
    };
  }

  onKill(enemy, meta = {}) {
    // A kill in a camp war belongs to the wild tribes, not the player: no xp,
    // no kill count and no progress toward a camp clear.
    if (meta?.attacker?.kind === 'enemy' || (meta?.tags ?? []).includes('camp-war')) return;
    const gain = enemy.xpValue ?? 0;
    if (gain > 0) {
      this.kills += 1;
      this.addXp(gain);
    }
    if (enemy.packCamp) this.trackCamp(enemy);
  }

  onRespawn(enemy) {
    if (!enemy.packCamp) return;
    this.down.get(enemy.packCamp)?.delete(enemy);
  }

  /** One raider down. A full camp clears the set and pays the bonus. */
  trackCamp(enemy) {
    const camp = this.camps.get(enemy.packCamp);
    if (!camp) return;
    let down = this.down.get(enemy.packCamp);
    if (!down) {
      down = new Set();
      this.down.set(enemy.packCamp, down);
    }
    down.add(enemy);
    if (down.size < camp.size) return;

    down.clear();
    this.clears += 1;
    const name =
      this.world?.data?.tribes?.find((tribe) => tribe.key === enemy.packCamp)?.name ?? 'The camp';
    this.addXp(PG.campClearBonus);
    this.bus.emit('camp:cleared', { key: enemy.packCamp, name, bonus: PG.campClearBonus, size: camp.size });
  }

  addXp(amount) {
    if (!(amount > 0)) return;
    this.xp += amount;
    let levels = 0;
    while (!this.atMaxLevel && this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      levels += 1;
    }
    if (this.atMaxLevel) this.xp = 0;
    if (levels) {
      this.player.setLevel(this.level);
      this.bus.emit('player:level', {
        level: this.level,
        levels,
        points: this.player.bonusPoints,
      });
    }
    this.bus.emit('progression:changed', this.snapshot());
  }

  serialize() {
    return { level: this.level, xp: this.xp, clears: this.clears, kills: this.kills };
  }

  restore(data) {
    if (!data) return false;
    // Anything that is not a finite number falls back instead of leaking NaN
    // or Infinity into the level, the XP bar or the counters.
    const num = (value, fallback = 0) => {
      const n = Number(value);
      return Number.isFinite(n) ? n : fallback;
    };
    const level = Math.max(1, Math.min(PG.maxLevel, Math.floor(num(data.level, 1))));
    this.level = level;
    this.xp = Math.max(0, num(data.xp, 0));
    this.clears = Math.max(0, Math.floor(num(data.clears, 0)));
    this.kills = Math.max(0, Math.floor(num(data.kills, 0)));
    // A curve change must never leave XP above the next level's cost.
    while (!this.atMaxLevel && this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
    }
    if (this.atMaxLevel) this.xp = 0;
    this.player.setLevel(this.level);
    this.bus.emit('progression:changed', this.snapshot());
    return true;
  }

  reset() {
    this.level = 1;
    this.xp = 0;
    this.clears = 0;
    this.kills = 0;
    this.down.clear();
    this.player.setLevel(1);
    this.bus.emit('progression:changed', this.snapshot());
  }
}
