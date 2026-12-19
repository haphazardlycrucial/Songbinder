/**
 * CampWars — the wild tribes' relations with each other.
 *
 * Every pair of tribes has one shared ally level (-100..100). The level maps
 * to one of three states:
 *   ally    level >= allyAt:     do not attack each other; share supplies
 *   neutral enemyAt < level < allyAt: do not attack, do not help
 *   enemy   level <= enemyAt:    attack each other on sight
 *
 * The starting pairings are randomized. Later, in-game actions can move a
 * pair's level with adjust() or setLevel(); the relation follows the level.
 * Relations are between tribes only. The player is not part of this table yet.
 *
 * Supplies are a small generic stockpile for now. Each camp produces one per
 * tick. An allied camp with a surplus sends some to an ally with less, when
 * the ally has room. Nothing spends supplies yet.
 */
import { CONFIG } from '../core/Config.js';

const CW = CONFIG.campWars;
const STATES = ['ally', 'neutral', 'enemy'];

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export class CampWars {
  constructor(bus, tribes = []) {
    this.bus = bus;
    this.tribes = tribes.map((tribe) => ({ key: tribe.key, name: tribe.name }));
    this.keys = this.tribes.map((tribe) => tribe.key);
    this.nameOf = new Map(this.tribes.map((tribe) => [tribe.key, tribe.name]));
    this.levels = new Map();
    this.relations = new Map();
    this.stockpiles = new Map();
    this.aidLog = [];
    this.engageLog = [];
    this.warKills = 0;
    this.time = 0;
    this.aidTimer = 0;
    this.rolls = 0;

    for (const key of this.keys) {
      this.stockpiles.set(key, {
        supplies: Math.floor(Math.random() * (CW.aid.startMax + 1)),
        cap: CW.aid.cap,
      });
    }

    this.reroll();

    bus?.on('campwar:engage', ({ a, b }) => {
      this.engageLog.push({
        t: +this.time.toFixed(1),
        a: a.tribe,
        b: b.tribe,
        aId: a.id,
        bId: b.id,
      });
      if (this.engageLog.length > 40) this.engageLog.shift();
    });
    bus?.on('enemy:died', ({ meta }) => {
      if (this.isRivalKill(meta)) this.warKills += 1;
    });
  }

  isRivalKill(meta) {
    return meta?.attacker?.kind === 'enemy' || (meta?.tags ?? []).includes('camp-war');
  }

  /* ---- Relations ------------------------------------------------------ */

  relationForLevel(level) {
    if (level >= CW.allyAt) return 'ally';
    if (level <= CW.enemyAt) return 'enemy';
    return 'neutral';
  }

  _randomState(rng) {
    const weights = CW.startWeights;
    const roll = rng();
    let acc = 0;
    for (const state of STATES) {
      acc += weights[state] ?? 0;
      if (roll < acc) return state;
    }
    return 'neutral';
  }

  _randomLevel(state, rng) {
    const band = CW.startBands[state] ?? CW.startBands.neutral;
    return Math.round(band[0] + rng() * (band[1] - band[0]));
  }

  _hasPair(a, b) {
    return this.nameOf.has(a) && this.nameOf.has(b) && a !== b;
  }

  /** New random levels and states for every pair. */
  reroll(rng = Math.random) {
    this.levels.clear();
    this.relations.clear();
    for (let i = 0; i < this.keys.length; i++) {
      for (let j = i + 1; j < this.keys.length; j++) {
        const a = this.keys[i];
        const b = this.keys[j];
        const state = this._randomState(rng);
        const level = this._randomLevel(state, rng);
        this.levels.set(pairKey(a, b), level);
        this.relations.set(pairKey(a, b), this.relationForLevel(level));
      }
    }
    this.rolls += 1;
    this.bus?.emit('campwar:rerolled', { rolls: this.rolls });
    return this.snapshot();
  }

  allyLevel(a, b) {
    if (a === b) return CW.maxLevel;
    return this.levels.get(pairKey(a, b)) ?? 0;
  }

  relation(a, b) {
    if (a === b) return 'ally';
    return this.relations.get(pairKey(a, b)) ?? null;
  }

  isEnemy(a, b) {
    return !!a && !!b && a !== b && this.relation(a, b) === 'enemy';
  }

  isAlly(a, b) {
    return !!a && !!b && a !== b && this.relation(a, b) === 'ally';
  }

  /** Set one pair's numeric ally level and derive its state from the thresholds. */
  setLevel(a, b, level, reason = null) {
    if (!this._hasPair(a, b)) return null;
    const key = pairKey(a, b);
    const prevLevel = this.levels.get(key);
    const prevRelation = this.relations.get(key);
    const nextLevel = Math.round(Math.max(CW.minLevel, Math.min(CW.maxLevel, Number(level) || 0)));
    const nextRelation = this.relationForLevel(nextLevel);
    this.levels.set(key, nextLevel);
    this.relations.set(key, nextRelation);
    if (prevLevel !== nextLevel || prevRelation !== nextRelation) {
      this.bus?.emit('campwar:change', {
        a,
        b,
        level: nextLevel,
        prevLevel,
        relation: nextRelation,
        prevRelation,
        reason,
      });
    }
    if (prevRelation !== nextRelation) {
      this.bus?.emit('campwar:relation', {
        a,
        b,
        from: prevRelation,
        to: nextRelation,
        level: nextLevel,
        reason,
      });
      this.bus?.emit('campwar:relations-changed', {
        reason,
        pairs: [{ a, b, level: nextLevel, prevRelation, relation: nextRelation }],
      });
    }
    return { a, b, allyLevel: nextLevel, relation: nextRelation };
  }

  /** Move a pair's ally level by delta. This is the hook for future actions. */
  adjust(a, b, delta, reason = 'action') {
    if (!this._hasPair(a, b)) return null;
    return this.setLevel(a, b, this.allyLevel(a, b) + (Number(delta) || 0), reason);
  }

  /** Direct state setter for tests; puts the level in the middle of that band. */
  setRelation(a, b, state, reason = 'set') {
    if (!this._hasPair(a, b) || !STATES.includes(state)) return null;
    const band = CW.startBands[state];
    const level = Math.round((band[0] + band[1]) / 2);
    return this.setLevel(a, b, level, reason);
  }

  /* ---- Supplies and allied aid ---------------------------------------- */

  setSupplies(key, amount) {
    const pile = this.stockpiles.get(key);
    if (!pile) return null;
    pile.supplies = Math.max(0, Math.min(pile.cap, Math.round(Number(amount) || 0)));
    return pile.supplies;
  }

  produceSupplies() {
    for (const pile of this.stockpiles.values()) {
      pile.supplies = Math.min(pile.cap, pile.supplies + CW.aid.produce);
    }
  }

  /**
   * One aid pass: an allied camp with more than the reserve sends a fixed
   * amount to an ally that has less and has room. Neutral and enemy pairs
   * never take part.
   */
  shareAid() {
    const events = [];
    const give = CW.aid.give;
    const reserve = CW.aid.reserve;
    const keys = this.keys;
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = keys[i];
        const b = keys[j];
        if (this.relation(a, b) !== 'ally') continue;
        const pa = this.stockpiles.get(a);
        const pb = this.stockpiles.get(b);
        if (!pa || !pb) continue;
        let from = null;
        let to = null;
        if (pa.supplies >= pb.supplies) {
          from = a; to = b;
        } else {
          from = b; to = a;
        }
        const pf = this.stockpiles.get(from);
        const pt = this.stockpiles.get(to);
        if (pf.supplies < reserve + give) continue;
        if (pt.supplies + give > pt.cap) continue;
        if (pf.supplies < pt.supplies + give) continue;
        pf.supplies -= give;
        pt.supplies += give;
        const event = {
          t: +this.time.toFixed(1),
          from,
          to,
          amount: give,
          fromLeft: pf.supplies,
          toTotal: pt.supplies,
        };
        events.push(event);
        this.aidLog.push(event);
        if (this.aidLog.length > CW.aid.logMax) this.aidLog.shift();
        this.bus?.emit('campwar:aid', event);
      }
    }
    return events;
  }

  update(dt) {
    this.time += dt;
    this.aidTimer += dt;
    while (this.aidTimer >= CW.aid.interval) {
      this.aidTimer -= CW.aid.interval;
      this.produceSupplies();
      this.shareAid();
    }
  }

  /* ---- Readout -------------------------------------------------------- */

  snapshot() {
    const pairs = [];
    const matrix = {};
    for (const row of this.keys) {
      matrix[row] = {};
      for (const col of this.keys) {
        matrix[row][col] = row === col ? 'self' : this.relation(row, col);
      }
    }
    for (let i = 0; i < this.keys.length; i++) {
      for (let j = i + 1; j < this.keys.length; j++) {
        const a = this.keys[i];
        const b = this.keys[j];
        pairs.push({ a, b, allyLevel: this.allyLevel(a, b), relation: this.relation(a, b) });
      }
    }
    const stockpiles = {};
    for (const key of this.keys) {
      const pile = this.stockpiles.get(key);
      stockpiles[key] = { supplies: pile.supplies, cap: pile.cap };
    }
    const counts = { ally: 0, neutral: 0, enemy: 0 };
    for (const pair of pairs) counts[pair.relation] = (counts[pair.relation] ?? 0) + 1;
    return {
      rolls: this.rolls,
      thresholds: { allyAt: CW.allyAt, enemyAt: CW.enemyAt, minLevel: CW.minLevel, maxLevel: CW.maxLevel },
      counts,
      pairs,
      matrix,
      stockpiles,
      aidLog: [...this.aidLog],
      engageLog: [...this.engageLog],
      warKills: this.warKills,
    };
  }
}
