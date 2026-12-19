/**
 * CampEconomy — needs, production and shipments for every camp.
 *
 * Settlements: Hollowbark Camp, the four human villages (small, medium, large
 * and gigantic) and all eight wild camps. Every settlement needs all four
 * resources; demand per minute is the base rate in CONFIG.economy times its own
 * multiplier, with a written reason in WorldData. Villages also carry a spirit
 * score: deliveries raise it, missed requests lower it. Villagers read spirit
 * to decide how lively the evening square is.
 *
 * Supply: production sites belong to a camp (`camp` in WorldData.resourceSites)
 * and deposit into the shared ResourceLedger. Each deposit is kept as a lot
 * tagged with that camp, so a later draw knows where the goods came from.
 *
 * Shipments: each camp asks for one unit whenever its demand clock reaches a
 * whole unit. If the store has stock, the unit is taken from the oldest lot and
 * recorded as a shipment from the producing camp to the receiving camp. If the
 * store is empty, the request is logged as unmet. Nothing is queued, so a
 * shortage shows as missed demand instead of hidden debt.
 */
import { CONFIG } from '../core/Config.js';
import { RESOURCE_INFO, RESOURCE_KINDS } from './Resources.js';

const EC = CONFIG.economy;
const KINDS = RESOURCE_KINDS;
const SPIRIT = EC.spirit ?? { start: 65, min: 0, max: 100, metGain: 0.5, missedLoss: 1.2 };
const round2 = (n) => Math.round(n * 100) / 100;

function zeroKinds() {
  const bag = {};
  for (const kind of KINDS) bag[kind] = 0;
  return bag;
}

/** Stable 0..1 phase for one camp's need, so demand ticks stagger from frame one. */
function phaseFor(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

export class CampEconomy {
  constructor(worldData, sites = [], ledger, bus = null) {
    this.data = worldData;
    this.sites = sites;
    this.ledger = ledger;
    this.bus = bus;
    this.time = 0;

    // Hollowbark first, then the human villages, then the wild camps.
    const defs = [];
    if (worldData.camp) {
      defs.push({ key: 'hollowbark', name: worldData.camp.name, isPlayer: true, kind: 'camp', def: worldData.camp });
    }
    for (const village of worldData.villages ?? []) {
      defs.push({
        key: village.key,
        name: village.name,
        isPlayer: false,
        kind: 'village',
        def: village,
      });
    }
    // The kingdom is a settlement as well as the capital: its many tables and
    // forges ask the same four resources as a gigantic village.
    if (worldData.kingdom) {
      defs.push({
        key: worldData.kingdom.key,
        name: worldData.kingdom.name,
        isPlayer: false,
        kind: 'village',
        def: worldData.kingdom,
      });
    }
    for (const tribe of worldData.tribes ?? (worldData.tribe ? [worldData.tribe] : [])) {
      defs.push({ key: tribe.key, name: tribe.name, isPlayer: false, kind: 'camp', def: tribe });
    }

    this.campKeys = defs.map((def) => def.key);
    this.campName = new Map(defs.map((def) => [def.key, def.name]));
    this.camps = defs.map(({ key, name, isPlayer, kind, def }) => {
      const needs = {};
      for (const resource of KINDS) {
        const baseMult = Math.max(0.05, Number(def.needs?.[resource] ?? 1) || 0);
        const baseRatePerMin = EC.baseDemandPerMinute[resource] * baseMult;
        needs[resource] = {
          mult: baseMult,
          baseMult,
          ratePerMin: baseRatePerMin,
          baseRatePerMin,
          reason: def.needWhy?.[resource] ?? '',
          received: 0,
          missed: 0,
        };
      }
      // Start each need clock part-way full. Without this, short rates (< 1 a
      // minute) would all wait a whole minute before the first request.
      const acc = {};
      for (const resource of KINDS) {
        acc[resource] = 0.35 + 0.55 * phaseFor(`${key}:${resource}`);
      }
      return {
        key,
        name,
        isPlayer,
        kind,
        size: def.size ?? null,
        population: def.population ?? null,
        spirit: SPIRIT.start,
        works: [],
        needs,
        acc,
      };
    });
    this.campByKey = new Map(this.camps.map((camp) => [camp.key, camp]));
    // Temporary demand rules from world events, keyed by their source id.
    // Each rule is { settlements, kinds, mult }; the base need stays untouched.
    this.needModifiers = new Map();

    // Which camp runs each work, and the work's production bag.
    this.siteInfo = new Map();
    for (const site of this.sites) {
      const ownerKey = site.data.camp ?? null;
      const owner = this.campByKey.get(ownerKey) ?? null;
      const info = {
        id: site.data.id,
        name: site.data.name,
        kind: site.kind,
        resource: site.cfg.resource,
        ownerKey: owner ? owner.key : null,
        ownerName: owner ? owner.name : 'Vale works',
        site,
      };
      this.siteInfo.set(info.id, info);
      if (owner) {
        owner.works.push({ siteId: info.id, name: info.name, resource: info.resource });
      }
    }

    this.lots = {};
    for (const kind of KINDS) this.lots[kind] = [];
    this.producedBySite = new Map();
    this.producedByCamp = new Map();
    this.producedByCamp.set('vale', zeroKinds());
    for (const camp of this.camps) this.producedByCamp.set(camp.key, zeroKinds());

    this.routes = {};
    this.requested = zeroKinds();
    this.met = zeroKinds();
    this.unmet = zeroKinds();
    this.unmetGold = zeroKinds();
    this.gold = null;
    this.demandLog = {};
    for (const kind of KINDS) {
      this.routes[kind] = new Map();
      this.demandLog[kind] = [];
    }
    this.recent = [];

    // Every site deposit passes through the bus event from ResourceLedger.
    this._onGained = (entry) => this._onProduced(entry);
    this.bus?.on('resource:gained', this._onGained);
  }

  /** Attach the gold economy. With it, every shipment is paid in gold. */
  attachGold(gold) {
    this.gold = gold;
  }

  /* ---- Demand modifiers (world events) -------------------------------- */

  /**
   * Apply a named set of demand multipliers for all matching settlements.
   * Replaces any previous rules from the same source. Calling again with the
   * same source and new rules swaps them in one step.
   */
  setNeedModifiers(sourceId, rules = []) {
    if (!sourceId) return;
    this.needModifiers.set(String(sourceId), Array.isArray(rules) ? rules.map((rule) => ({ ...rule })) : []);
    this._refreshNeedRates();
  }

  clearNeedModifiers(sourceId) {
    if (!this.needModifiers.delete(String(sourceId))) return;
    this._refreshNeedRates();
  }

  _ruleMatches(camp, kind, rule) {
    const settlements = rule.settlements ?? 'all';
    const campOk =
      settlements === 'all' ||
      (settlements === 'villages' && camp.kind === 'village') ||
      (settlements === 'wildCamps' && camp.kind === 'camp' && !camp.isPlayer) ||
      (settlements === 'camps' && camp.kind === 'camp') ||
      (Array.isArray(settlements) ? settlements.includes(camp.key) : settlements === camp.key);
    if (!campOk) return false;
    const kinds = rule.kinds ?? 'all';
    return kinds === 'all' || (Array.isArray(kinds) ? kinds.includes(kind) : kinds === kind);
  }

  _refreshNeedRates() {
    for (const camp of this.camps) {
      for (const kind of KINDS) {
        const need = camp.needs[kind];
        // Start from 1 so baseMult is applied once through baseRatePerMin.
        let factor = 1;
        for (const rules of this.needModifiers.values()) {
          for (const rule of rules) {
            if (!this._ruleMatches(camp, kind, rule)) continue;
            const ruleMult = Number(rule.mult);
            if (Number.isFinite(ruleMult)) factor *= Math.max(0, ruleMult);
          }
        }
        need.mult = need.baseMult * factor;
        need.ratePerMin = need.baseRatePerMin * factor;
      }
    }
  }

  /* ---- Production ----------------------------------------------------- */

  _onProduced({ kind, amount = 0, source = null }) {
    if (!(kind in this.lots)) return;
    const n = Math.max(0, Math.round(Number(amount) || 0));
    if (!n) return;

    const info = this.siteInfo.get(source);
    const fromKey = info?.ownerKey ?? null;
    this.lots[kind].push({ from: fromKey, amount: n, t: round2(this.time) });
    if (this.lots[kind].length > EC.lotMax) this._compactLots(kind);

    const bagKey = fromKey ?? 'vale';
    const bag = this.producedByCamp.get(bagKey) ?? zeroKinds();
    bag[kind] += n;
    this.producedByCamp.set(bagKey, bag);

    const siteKey = source ?? 'vale';
    const siteBag = this.producedBySite.get(siteKey) ?? zeroKinds();
    siteBag[kind] += n;
    this.producedBySite.set(siteKey, siteBag);
  }

  _compactLots(kind) {
    const merged = new Map();
    for (const lot of this.lots[kind]) merged.set(lot.from, (merged.get(lot.from) ?? 0) + lot.amount);
    this.lots[kind] = [...merged.entries()].map(([from, amount]) => ({
      from,
      amount,
      t: round2(this.time),
    }));
  }

  /* ---- Demand and shipments ------------------------------------------- */

  _request(campKey, kind) {
    const camp = this.campByKey.get(campKey);
    this.requested[kind] += 1;

    let met = false;
    let sourceKey = null;
    let noGold = false;
    if (this.ledger.totals[kind] > 0) {
      const lots = this.lots[kind];
      while (lots.length && lots[0].amount <= 0) lots.shift();
      // If stock exists without a lot (for example a debug deposit), make one.
      if (!lots.length) {
        lots.push({ from: null, amount: this.ledger.totals[kind], t: round2(this.time) });
      }
      const lot = lots[0];
      const fromKey = lot.from ?? null;
      // The buyer must pay the posted price in gold before the goods move.
      if (this.gold && !this.gold.payTrade(campKey, fromKey, kind)) {
        noGold = true;
      } else {
        const took = this.ledger.take(kind, 1);
        if (took === 1) {
          lot.amount -= 1;
          if (lot.amount <= 0) lots.shift();
          met = true;
          sourceKey = fromKey;
        }
      }
    }

    if (met) {
      this.met[kind] += 1;
      camp.needs[kind].received += 1;
      camp.spirit = Math.min(SPIRIT.max, camp.spirit + SPIRIT.metGain);
      const fromKey = sourceKey ?? 'vale';
      const fromName = this.campName.get(sourceKey) ?? 'Vale works';
      const routeKey = `${fromKey}|${campKey}`;
      const route = this.routes[kind].get(routeKey) ?? {
        from: fromKey,
        fromName,
        to: campKey,
        toName: camp.name,
        amount: 0,
      };
      route.amount += 1;
      this.routes[kind].set(routeKey, route);

      const event = {
        t: round2(this.time),
        resource: kind,
        from: fromKey,
        fromName,
        to: campKey,
        toName: camp.name,
        amount: 1,
      };
      this.recent.push(event);
      if (this.recent.length > EC.shipmentLogMax) this.recent.shift();
      this.bus?.emit('economy:shipment', event);
    } else {
      this.unmet[kind] += 1;
      if (noGold) this.unmetGold[kind] += 1;
      camp.needs[kind].missed += 1;
      camp.spirit = Math.max(SPIRIT.min, camp.spirit - SPIRIT.missedLoss);
      this.bus?.emit('economy:unmet', {
        t: round2(this.time),
        resource: kind,
        camp: campKey,
        campName: camp.name,
        reason: noGold ? 'gold' : 'stock',
      });
    }

    const log = this.demandLog[kind];
    log.push({ t: this.time, met });
    const cutoff = this.time - EC.demandWindow;
    while (log.length && log[0].t < cutoff) log.shift();
    return met;
  }

  update(dt) {
    this.time += dt;
    for (const camp of this.camps) {
      for (const kind of KINDS) {
        camp.acc[kind] += (camp.needs[kind].ratePerMin / 60) * dt;
        while (camp.acc[kind] >= 1) {
          camp.acc[kind] -= 1;
          this._request(camp.key, kind);
        }
      }
    }
  }

  /* ---- Readout -------------------------------------------------------- */

  _rollingMet(kind) {
    const log = this.demandLog[kind];
    const cutoff = this.time - EC.demandWindow;
    while (log.length && log[0].t < cutoff) log.shift();
    if (!log.length) return { rate: null, count: 0, met: 0 };
    const met = log.reduce((sum, entry) => sum + (entry.met ? 1 : 0), 0);
    return { rate: met / log.length, count: log.length, met };
  }

  _producersFor(kind) {
    const rows = [];
    let supplyNow = 0;
    let supplyAvg = 0;
    const shift = CONFIG.resourceSite.shift;
    const shiftFraction = Math.min(1, Math.max(0, (shift.end - shift.start) / 24));
    for (const info of this.siteInfo.values()) {
      if (info.resource !== kind) continue;
      const cfg = info.site.cfg;
      const baseRate = (cfg.yield * 60) / cfg.cycle;
      const rateNow = info.site.working ? baseRate : 0;
      const rateAvg = baseRate * shiftFraction;
      supplyNow += rateNow;
      supplyAvg += rateAvg;
      rows.push({
        siteId: info.id,
        workName: info.name,
        campKey: info.ownerKey,
        campName: info.ownerName,
        rateNow: round2(rateNow),
        rateAvg: round2(rateAvg),
        made: this.producedBySite.get(info.id)?.[kind] ?? 0,
      });
    }
    return { rows, supplyNow, supplyAvg };
  }

  snapshot() {
    const base = EC.baseDemandPerMinute;
    const resources = {};
    for (const kind of KINDS) {
      const { rows, supplyNow, supplyAvg } = this._producersFor(kind);
      let demand = 0;
      for (const camp of this.camps) demand += camp.needs[kind].ratePerMin;
      const goesTo = [...this.routes[kind].values()]
        .map((route) => ({ campKey: route.to, campName: route.toName, amount: route.amount }))
        .sort((a, b) => b.amount - a.amount);
      const rolling = this._rollingMet(kind);
      resources[kind] = {
        id: kind,
        name: RESOURCE_INFO[kind].name,
        color: RESOURCE_INFO[kind].color,
        available: this.ledger.totals[kind],
        madeTotal: this.ledger.produced[kind],
        supplyNow: round2(supplyNow),
        supplyAvg: round2(supplyAvg),
        demand: round2(demand),
        requested: this.requested[kind],
        met: this.met[kind],
        unmet: this.unmet[kind],
        unmetGold: this.unmetGold[kind],
        metRate: rolling.rate == null ? null : round2(rolling.rate),
        recentRequests: rolling.count,
        producers: rows,
        goesTo,
      };
    }

    const camps = this.camps.map((camp) => {
      const needs = {};
      let receivedTotal = 0;
      for (const kind of KINDS) {
        const need = camp.needs[kind];
        receivedTotal += need.received;
        needs[kind] = {
          mult: need.mult,
          ratePerMin: round2(need.ratePerMin),
          reason: need.reason,
          received: need.received,
          missed: need.missed,
          basePerMin: base[kind],
        };
      }
      return {
        key: camp.key,
        name: camp.name,
        isPlayer: camp.isPlayer,
        kind: camp.kind,
        size: camp.size,
        population: camp.population,
        spirit: Math.round(camp.spirit),
        works: camp.works.map((work) => ({
          ...work,
          made: this.producedBySite.get(work.siteId)?.[work.resource] ?? 0,
        })),
        needs,
        receivedTotal,
      };
    });

    const consumed = KINDS.reduce((sum, kind) => sum + this.met[kind], 0);
    const made = KINDS.reduce((sum, kind) => sum + this.ledger.produced[kind], 0);
    const available = KINDS.reduce((sum, kind) => sum + this.ledger.totals[kind], 0);

    return {
      time: round2(this.time),
      resources,
      camps,
      recent: this.recent.map((event) => ({ ...event })),
      totals: { made, consumed, available },
      baseDemandPerMinute: { ...base },
      needModifiers: [...this.needModifiers.keys()],
    };
  }
}
