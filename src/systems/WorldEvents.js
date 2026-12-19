/**
 * WorldEvents — the engine that runs the world event database.
 *
 * It reads definitions from WorldEventData.js and changes the systems that
 * already own the world state: CampWars (ally levels), CampEconomy (needs and
 * spirit), ResourceLedger (stock), ResourceSite (work speed), Lakes (fish),
 * and the Player (vitality). It owns no rendering and no world rules of its
 * own; each effect calls the owning system.
 *
 * Events start dormant. `update(dt)` advances event time with the game clock
 * and checks triggers. `advance(seconds)` steps only the event engine, so
 * tests and the console can move time without running the whole game.
 */
import { CONFIG } from '../core/Config.js';
import { SEASON_ORDER } from './SeasonData.js';
import { RESOURCE_KINDS } from './Resources.js';
import { EVENT_CATEGORIES, WORLD_EVENTS } from './WorldEventData.js';

const round2 = (n) => Math.round(n * 100) / 100;
const SPIRIT = CONFIG.economy.spirit ?? { start: 65, min: 0, max: 100 };
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

function freshRuntime() {
  return {
    state: 'dormant',
    cooldown: 0,
    triggeredCount: 0,
    lastTriggeredAt: null,
    lastEndedAt: null,
    startedAt: null,
  };
}

export class WorldEvents {
  constructor({ bus = null, economy, campWars = null, resources, world, player = null, dayCycle = null, events = WORLD_EVENTS, config = CONFIG.worldEvents } = {}) {
    this.bus = bus;
    this.economy = economy;
    this.campWars = campWars;
    this.resources = resources;
    this.world = world;
    this.player = player;
    this.dayCycle = dayCycle;
    this.cfg = config ?? {};

    this.checkInterval = Math.max(0.1, Number(this.cfg.checkInterval) || 0.5);
    this.logMax = Math.max(5, Number(this.cfg.logMax) || 40);

    this.events = events.map((def) => ({ def, runtime: freshRuntime() }));
    this.byId = new Map(this.events.map((entry) => [entry.def.id, entry]));
    this.categoryName = new Map(EVENT_CATEGORIES.map((category) => [category.id, category.name]));

    this.simTime = 0;
    this._acc = 0;
    this.active = new Map();
    this.log = [];
    this.shortages = new Map();
    this.triggerCount = 0;
  }

  get daySeconds() {
    return this.dayCycle?.dayLength ?? CONFIG.time.dayLength;
  }

  get hours() {
    return this.dayCycle?.hours ?? 0;
  }

  get day() {
    return this.dayCycle?.day ?? 1;
  }

  /* ---- Clock ----------------------------------------------------------- */

  /** Called by Game every frame while the vale is running. */
  update(dt) {
    const step = Number(dt) || 0;
    if (step <= 0) return;
    // A frozen clock freezes event time too, so pausing time also pauses events.
    const speed = this.dayCycle && Number.isFinite(this.dayCycle.speed) ? this.dayCycle.speed : 1;
    if (speed <= 0) return;
    this._acc += step * speed;
    let guard = 0;
    while (this._acc >= this.checkInterval && guard < 200) {
      this._acc -= this.checkInterval;
      this._step(this.checkInterval);
      guard += 1;
    }
    if (guard >= 200) this._acc = 0;
  }

  /**
   * Step only the event engine (tests and console). Returns the log entries
   * added during this call, so a caller can see what fired and ended.
   */
  advance(seconds) {
    let left = Math.max(0, Number(seconds) || 0);
    const logStart = this.log.length;
    let guard = 0;
    const maxSteps = Math.ceil(left / this.checkInterval) + 4;
    while (left > 1e-9 && guard < maxSteps) {
      const step = Math.min(left, this.checkInterval);
      this._step(step);
      left -= step;
      guard += 1;
    }
    return {
      advanced: round2(Number(seconds) || 0),
      time: round2(this.simTime),
      log: this.log.slice(logStart).map((entry) => this._copyLog(entry)),
    };
  }

  _step(seconds) {
    this.simTime += seconds;
    this._tickTimers(seconds);
    this._tickShortages();
    this._checkEvents();
  }

  _tickTimers(seconds) {
    for (const entry of [...this.active.values()]) {
      entry.remaining -= seconds;
      if (entry.remaining <= 0) this._finishActive(entry);
    }
    for (const entry of this.events) {
      const rt = entry.runtime;
      if (rt.state !== 'cooldown') continue;
      rt.cooldown = Math.max(0, rt.cooldown - seconds);
      if (rt.cooldown <= 0) {
        rt.cooldown = 0;
        rt.state = 'dormant';
      }
    }
  }

  _tickShortages() {
    if (!this.economy) return;
    for (const camp of this.economy.camps) {
      for (const kind of RESOURCE_KINDS) {
        const need = camp.needs[kind];
        const key = `${camp.key}|${kind}`;
        let state = this.shortages.get(key);
        if (!state) {
          // First sight of a camp/need sets the baseline; old misses do not count.
          state = { since: null, missed: need.missed, received: need.received };
          this.shortages.set(key, state);
          continue;
        }
        const gotDelivery = need.received > state.received;
        const gotMiss = need.missed > state.missed;
        if (gotDelivery) state.since = null;
        if (gotMiss && state.since == null) state.since = this.simTime;
        state.missed = need.missed;
        state.received = need.received;
      }
    }
  }

  /* ---- Triggers -------------------------------------------------------- */

  _checkEvents() {
    for (const entry of this.events) {
      if (entry.runtime.state !== 'dormant') continue;
      if (this._triggerHolds(entry.def.trigger)) {
        this._trigger(entry, 'condition');
      }
    }
  }

  _triggerHolds(trigger) {
    const conditions = trigger?.conditions ?? [];
    if (!conditions.length) return false;
    const any = trigger.match === 'any';
    return any
      ? conditions.some((condition) => this._conditionHolds(condition))
      : conditions.every((condition) => this._conditionHolds(condition));
  }

  _conditionHolds(condition) {
    switch (condition.type) {
      case 'storeEmptyOfAny':
        return RESOURCE_KINDS.some((kind) => (this.resources?.totals?.[kind] ?? 0) <= 0);
      case 'unmetAtLeast': {
        const kinds = condition.kinds ?? RESOURCE_KINDS;
        let total = 0;
        for (const kind of kinds) total += this.economy?.unmet?.[kind] ?? 0;
        return total >= condition.total;
      }
      case 'calendar': {
        if (condition.dayAtLeast != null && this.day < condition.dayAtLeast) return false;
        if (condition.day != null && this.day !== condition.day) return false;
        return this._hourInRange(condition.hourFrom, condition.hourTo);
      }
      // Season gate for future seasonal events: `season` is one id or a list
      // ('spring' | 'summer' | 'fall' | 'winter', or a month name such as
      // 'July'). Optional `phase` ('early' | 'core' | 'late') and `exact`
      // (true = only outside the two-week overlap) narrow it further.
      case 'season': {
        const current = this.dayCycle?.season;
        if (!current) return false;
        const wanted = condition.season ?? condition.in ?? condition.seasons;
        if (wanted != null) {
          const list = Array.isArray(wanted) ? wanted : [wanted];
          const ids = list.map((entry) => (SEASON_ORDER.includes(entry) ? entry : null));
          const names = list.filter((entry) => !SEASON_ORDER.includes(entry));
          if (!ids.includes(current.id) && !names.includes(current.monthName)) return false;
        }
        if (condition.phase && current.phase !== condition.phase) return false;
        if (condition.exact && current.transition?.active) return false;
        return true;
      }
      case 'hours':
        return this._hourInRange(condition.from, condition.to);
      case 'playerVitalityBelow':
        if (!this.player) return false;
        if (condition.notDowned && this.player.downed) return false;
        return this.player.vitality < condition.below;
      case 'singingNearVillage':
        return !!(this.player?.singing && this._nearestVillage(condition.radius ?? 30));
      case 'shortageFor': {
        const state = this.shortages.get(`${condition.settlement}|${condition.kind}`);
        if (!state || state.since == null) return false;
        return this.simTime - state.since >= (condition.days ?? 1) * this.daySeconds;
      }
      case 'lakeFishBelow': {
        const lake = this.world?.lakes?.byId?.get(condition.lake);
        return !!lake && lake.fish < condition.below;
      }
      case 'enemyPairsAtLeast':
        return this._enemyPairCount() >= condition.count;
      case 'spiritAtLeast': {
        const camp = this.economy?.campByKey?.get(condition.settlement);
        return !!camp && camp.spirit >= condition.value;
      }
      case 'spiritBelow': {
        const camp = this.economy?.campByKey?.get(condition.settlement);
        return !!camp && camp.spirit < condition.value;
      }
      default:
        return false;
    }
  }

  _hourInRange(from, to) {
    if (from == null || to == null) return true;
    const h = this.hours;
    if (from <= to) return h >= from && h <= to;
    // A window across midnight, such as 20:30 to 05:00.
    return h >= from || h <= to;
  }

  _nearestVillage(radius) {
    if (!this.player || !this.world?.villages) return null;
    const px = this.player.position.x;
    const pz = this.player.position.z;
    let best = null;
    let bestDist = radius;
    const places = this.world.kingdom
      ? [...this.world.villages, this.world.kingdom]
      : this.world.villages;
    for (const village of places) {
      const dist = Math.hypot(village.x - px, village.z - pz);
      if (dist <= bestDist) {
        best = village;
        bestDist = dist;
      }
    }
    return best;
  }

  _enemyPairCount() {
    if (!this.campWars) return 0;
    const keys = this.campWars.keys ?? [];
    let count = 0;
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        if (this.campWars.isEnemy(keys[i], keys[j])) count += 1;
      }
    }
    return count;
  }

  _settlementsFor(spec = 'all', radius = 30) {
    if (!this.economy) return [];
    const all = [...this.economy.campByKey.values()];
    if (Array.isArray(spec)) return all.filter((camp) => spec.includes(camp.key));
    if (spec === 'all') return all;
    if (spec === 'villages') return all.filter((camp) => camp.kind === 'village');
    if (spec === 'wildCamps') return all.filter((camp) => camp.kind === 'camp' && !camp.isPlayer);
    if (spec === 'camps') return all.filter((camp) => camp.kind === 'camp');
    if (spec === 'nearbyVillage') {
      const village = this._nearestVillage(radius);
      const camp = village ? this.economy.campByKey.get(village.key) : null;
      return camp ? [camp] : [];
    }
    const one = this.economy.campByKey.get(spec);
    return one ? [one] : [];
  }

  /* ---- Firing and effects --------------------------------------------- */

  _trigger(entry, reason = 'condition') {
    const def = entry.def;
    const rt = entry.runtime;
    if (this.active.has(def.id)) return null;

    rt.triggeredCount += 1;
    rt.lastTriggeredAt = round2(this.simTime);
    this.triggerCount += 1;

    const durationDays = Math.max(0, Number(def.durationDays) || 0);
    let activeEntry = null;
    if (durationDays > 0) {
      activeEntry = {
        def,
        remaining: durationDays * this.daySeconds,
        total: durationDays * this.daySeconds,
        startedAt: this.simTime,
        cleanups: [],
      };
      this.active.set(def.id, activeEntry);
      rt.state = 'active';
      rt.startedAt = round2(this.simTime);
      rt.cooldown = 0;
    } else {
      this._scheduleAfter(entry);
    }

    const outcomes = [];
    const effects = def.effects ?? [];
    for (let i = 0; i < effects.length; i++) {
      try {
        this._applyEffect(effects[i], def, activeEntry, outcomes, i);
      } catch (err) {
        outcomes.push({ type: effects[i].type, error: String(err?.message ?? err) });
      }
    }

    const logEntry = {
      at: round2(this.simTime),
      day: this.day,
      hour: round2(this.hours),
      kind: reason === 'manual' ? 'forced' : 'triggered',
      id: def.id,
      name: def.name,
      category: def.category,
      target: { ...(def.target ?? {}) },
      text: def.trigger?.text ?? '',
      announce: def.announce ?? `${def.name} begins.`,
      effects: effects.map((effect) => effect.text),
      outcomes,
    };
    this._pushLog(logEntry);
    this.bus?.emit('worldevent:triggered', {
      id: def.id,
      name: def.name,
      target: { ...(def.target ?? {}) },
      announce: def.announce ?? `${def.name} begins.`,
      tone: def.tone ?? 'muted',
      durationDays,
      effects: effects.map((effect) => effect.text),
      at: logEntry.at,
    });
    return { id: def.id, name: def.name, outcomes };
  }

  _scheduleAfter(entry) {
    const def = entry.def;
    const rt = entry.runtime;
    if (def.once) {
      rt.state = 'done';
      rt.cooldown = 0;
      return;
    }
    const cooldownDays = Math.max(0, Number(def.cooldownDays) || 0);
    if (cooldownDays > 0) {
      rt.state = 'cooldown';
      rt.cooldown = cooldownDays * this.daySeconds;
    } else {
      rt.state = 'dormant';
      rt.cooldown = 0;
    }
  }

  _finishActive(entry) {
    const def = entry.def;
    this.active.delete(def.id);
    for (const cleanup of entry.cleanups.reverse()) {
      try {
        cleanup();
      } catch (err) {
        console.error('[world-events] cleanup failed', def.id, err);
      }
    }
    const runtime = this.byId.get(def.id)?.runtime;
    if (runtime) {
      runtime.lastEndedAt = round2(this.simTime);
      this._scheduleAfter(this.byId.get(def.id));
    }
    const logEntry = {
      at: round2(this.simTime),
      day: this.day,
      hour: round2(this.hours),
      kind: 'ended',
      id: def.id,
      name: def.name,
      category: def.category,
      target: { ...(def.target ?? {}) },
      text: def.endText ?? `${def.name} ends.`,
      announce: def.endText ?? `${def.name} ends.`,
      effects: [],
      outcomes: [],
    };
    this._pushLog(logEntry);
    this.bus?.emit('worldevent:ended', {
      id: def.id,
      name: def.name,
      endText: def.endText ?? `${def.name} ends.`,
      at: logEntry.at,
    });
  }

  _applyEffect(effect, def, active, outcomes, index) {
    const source = `event:${def.id}:${index}`;
    switch (effect.type) {
      case 'addResource': {
        const kinds = effect.kind === 'all' ? RESOURCE_KINDS : [effect.kind];
        const added = {};
        for (const kind of kinds) {
          if (!(kind in (this.resources?.totals ?? {}))) continue;
          const before = this.resources.totals[kind];
          this.resources.add(kind, effect.amount, source);
          added[kind] = this.resources.totals[kind] - before;
        }
        outcomes.push({ type: 'addResource', added });
        break;
      }
      case 'takeResource': {
        const kinds = effect.kind === 'all' ? RESOURCE_KINDS : [effect.kind];
        const taken = {};
        for (const kind of kinds) {
          if (!(kind in (this.resources?.totals ?? {}))) continue;
          const got = this.resources.take(kind, effect.amount);
          if (got > 0) taken[kind] = got;
        }
        outcomes.push({ type: 'takeResource', taken });
        break;
      }
      case 'adjustSpirit': {
        const radius = effect.radius ?? 30;
        const camps = this._settlementsFor(effect.settlement ?? 'all', radius);
        const changes = camps.map((camp) => {
          const before = camp.spirit;
          const after = clamp(before + effect.delta, SPIRIT.min, SPIRIT.max);
          camp.spirit = after;
          return { key: camp.key, name: camp.name, before: round2(before), after: round2(after) };
        });
        outcomes.push({ type: 'adjustSpirit', delta: effect.delta, changes });
        break;
      }
      case 'adjustRelation': {
        const keys = this.campWars?.keys ?? [];
        const from = effect.settlement;
        const changes = [];
        for (const other of keys) {
          if (other === from) continue;
          if (effect.against && effect.against !== 'wildCamps' && effect.against !== 'all' && effect.against !== other) continue;
          const before = this.campWars.allyLevel(from, other);
          const result = this.campWars.adjust(from, other, effect.delta, `event:${def.id}`);
          if (result) {
            changes.push({
              other,
              otherName: this.campWars.nameOf.get(other) ?? other,
              before,
              after: result.allyLevel,
              relation: result.relation,
            });
          }
        }
        outcomes.push({ type: 'adjustRelation', delta: effect.delta, changes, enemyPairsAfter: this._enemyPairCount() });
        break;
      }
      case 'adjustAllRelations': {
        const keys = this.campWars?.keys ?? [];
        const before = this._enemyPairCount();
        const changes = [];
        for (let i = 0; i < keys.length; i++) {
          for (let j = i + 1; j < keys.length; j++) {
            const a = keys[i];
            const b = keys[j];
            const prev = this.campWars.allyLevel(a, b);
            const result = this.campWars.adjust(a, b, effect.delta, `event:${def.id}`);
            if (result && result.allyLevel !== prev) {
              changes.push({ a, b, before: prev, after: result.allyLevel, relation: result.relation });
            }
          }
        }
        outcomes.push({
          type: 'adjustAllRelations',
          delta: effect.delta,
          pairsChanged: changes.length,
          enemyPairsBefore: before,
          enemyPairsAfter: this._enemyPairCount(),
        });
        break;
      }
      case 'needModifier': {
        if (!this.economy) break;
        const rules = effect.rules ?? [];
        this.economy.setNeedModifiers(source, rules);
        if (active) active.cleanups.push(() => this.economy.clearNeedModifiers(source));
        const touches = rules.map((rule) => ({ settlements: rule.settlements ?? 'all', kinds: rule.kinds ?? 'all', mult: rule.mult }));
        outcomes.push({ type: 'needModifier', rules: touches });
        break;
      }
      case 'siteSpeed': {
        const site = this.world?.resourceSites?.find((entry) => entry.data?.id === effect.site);
        if (!site) {
          outcomes.push({ type: 'siteSpeed', site: effect.site, missing: true });
          break;
        }
        const mult = Number(effect.mult);
        site.setSpeedModifier(source, Number.isFinite(mult) ? mult : 1);
        if (active) active.cleanups.push(() => site.setSpeedModifier(source, null));
        outcomes.push({ type: 'siteSpeed', site: effect.site, name: site.label, mult });
        break;
      }
      case 'healPlayer': {
        if (!this.player) break;
        const before = this.player.vitality;
        if (typeof this.player.heal === 'function') this.player.heal(effect.amount);
        else this.player.vitality = Math.min(this.player.maxVitality, before + effect.amount);
        const after = this.player.vitality;
        outcomes.push({ type: 'healPlayer', before: round2(before), after: round2(after), healed: round2(after - before) });
        break;
      }
      default:
        outcomes.push({ type: effect.type, skipped: true });
        break;
    }
  }

  /* ---- Console and test helpers --------------------------------------- */

  /** Fire one event by id, even if its trigger is not met. */
  force(id) {
    const entry = this.byId.get(id);
    if (!entry || this.active.has(id)) return null;
    return this._trigger(entry, 'manual');
  }

  /** Clear all runtime state and undo active temporary effects. */
  reset() {
    for (const entry of [...this.active.values()]) {
      for (const cleanup of entry.cleanups.reverse()) {
        try {
          cleanup();
        } catch (err) {
          console.error('[world-events] cleanup failed', entry.def.id, err);
        }
      }
    }
    this.active.clear();
    for (const entry of this.events) entry.runtime = freshRuntime();
    this.log.length = 0;
    this.shortages.clear();
    this.simTime = 0;
    this._acc = 0;
    this.triggerCount = 0;
  }

  _pushLog(entry) {
    this.log.push(entry);
    while (this.log.length > this.logMax) this.log.shift();
  }

  _copyLog(entry) {
    return {
      ...entry,
      target: { ...(entry.target ?? {}) },
      effects: [...(entry.effects ?? [])],
      outcomes: (entry.outcomes ?? []).map((outcome) => ({ ...outcome })),
    };
  }

  /* ---- Readout -------------------------------------------------------- */

  _statusText(entry) {
    const rt = entry.runtime;
    if (rt.state === 'active') {
      const active = this.active.get(entry.def.id);
      const left = active ? active.remaining / this.daySeconds : 0;
      return `Active · ${formatDays(left)} left`;
    }
    if (rt.state === 'cooldown') return `Cooling down · ${formatDays(rt.cooldown / this.daySeconds)}`;
    if (rt.state === 'done') return 'Finished';
    return 'Waiting';
  }

  _snapshotEvent(entry) {
    const def = entry.def;
    const rt = entry.runtime;
    const active = this.active.get(def.id) ?? null;
    return {
      id: def.id,
      name: def.name,
      category: def.category,
      categoryName: this.categoryName.get(def.category) ?? def.category,
      target: { ...(def.target ?? {}) },
      summary: def.summary ?? '',
      triggerText: def.trigger?.text ?? '',
      effects: (def.effects ?? []).map((effect) => ({ type: effect.type, text: effect.text })),
      durationDays: Math.max(0, Number(def.durationDays) || 0),
      cooldownDays: Math.max(0, Number(def.cooldownDays) || 0),
      once: !!def.once,
      notes: def.notes ?? '',
      status: rt.state,
      statusText: this._statusText(entry),
      remainingSeconds: active ? Math.ceil(active.remaining) : 0,
      remainingDays: active ? round2(active.remaining / this.daySeconds) : 0,
      cooldownDaysLeft: rt.state === 'cooldown' ? round2(rt.cooldown / this.daySeconds) : 0,
      triggeredCount: rt.triggeredCount,
      lastTriggeredAt: rt.lastTriggeredAt,
      lastEndedAt: rt.lastEndedAt,
    };
  }

  snapshot() {
    const definitions = this.events.map((entry) => this._snapshotEvent(entry));
    const counts = { dormant: 0, active: 0, cooldown: 0, done: 0 };
    for (const def of definitions) counts[def.status] = (counts[def.status] ?? 0) + 1;
    const active = [...this.active.values()].map((entry) => ({
      id: entry.def.id,
      name: entry.def.name,
      target: { ...(entry.def.target ?? {}) },
      remainingDays: round2(entry.remaining / this.daySeconds),
      totalDays: round2(entry.total / this.daySeconds),
      remainingSeconds: Math.ceil(entry.remaining),
    }));
    return {
      time: round2(this.simTime),
      daySeconds: this.daySeconds,
      checkInterval: this.checkInterval,
      categories: EVENT_CATEGORIES.map((category) => ({ ...category })),
      counts,
      total: definitions.length,
      triggeredTotal: this.triggerCount,
      definitions,
      active,
      log: this.log.slice().map((entry) => this._copyLog(entry)),
    };
  }
}

/** "1.4 days", "21h", "45m" — short plain text for event time left. */
export function formatDays(days) {
  const value = Math.max(0, Number(days) || 0);
  if (value >= 1) return `${value.toFixed(value >= 10 ? 0 : 1)} days`;
  const hours = value * 24;
  if (hours >= 1) return `${Math.round(hours)}h`;
  return `${Math.max(1, Math.round(hours * 60))}m`;
}
