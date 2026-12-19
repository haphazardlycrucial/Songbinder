/**
 * GoldEconomy — the vale's single currency, gold.
 *
 * One currency runs through the whole world:
 *  - Every settlement (Hollowbark, the three villages, Crownmere and the eight
 *    wild camps) owns a chest.
 *  - Every resident owns a purse. Their station (who and what they are) sets
 *    their purse, their daily wage and the basket of goods they buy.
 *  - Every good has one posted price in gold.
 *
 * Each day the gold moves in four ways:
 *  1. Trade. When a settlement takes a unit of a good from the vale store
 *     (CampEconomy), it pays the posted price from its chest to the chest of
 *     the camp that made the good. No gold, no purchase: the request is missed.
 *  2. Wages. At dawn each chest pays its residents their wage.
 *  3. Market. On their market day each resident buys their basket from the
 *     settlement market, and spends any gold above their cushion on extra
 *     goods. That gold goes into the settlement chest.
 *  4. The crown's hearth-share. At dawn every chest keeps its target (a set
 *     number of days of need); gold above the target is swept into a pool and
 *     paid in equal shares to every resident, so no chest hoards and no one is
 *     left with nothing. Each settlement also trades with the wider vale.
 *
 * Wren has a purse too. Listeners near her pay a gold coin in tips when a song
 * ends. The roster carries a world-position resolver for each resident, since
 * kingdom and village folk walk in local coordinates.
 */
import { CONFIG } from '../core/Config.js';
import {
  GOLD_GOODS,
  GOLD_SETUP,
  GOLD_STATIONS,
  KINGDOM_ROLE_COUNTS,
  stationFor,
  priceOf,
  rosterFromData,
} from './GoldData.js';

const round2 = (n) => Math.round(n * 100) / 100;

function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveSetup(patch) {
  const base = GOLD_SETUP;
  const p = patch ?? {};
  return {
    prices: { ...base.prices, ...(p.prices ?? {}) },
    purseScale: p.purseScale ?? base.purseScale,
    reserveDays: p.reserveDays ?? base.reserveDays,
    levyRate: p.levyRate ?? base.levyRate,
    playerPurse: p.playerPurse ?? base.playerPurse,
    stations: p.stations ?? GOLD_STATIONS,
  };
}

/**
 * Roster built from the real people in the scene, so every purse belongs to
 * someone visible. Falls back to the plain data roster if lists are absent.
 */
export function buildWorldRoster(data, { villagers = null, kingdomPeople = null, workers = null } = {}) {
  if (!kingdomPeople?.list?.length && !villagers?.list?.length) return rosterFromData(data);
  const people = [];
  const kingdomKey = data.kingdom?.key ?? 'kingdom';
  const kx = data.kingdom?.x ?? 0;
  const kz = data.kingdom?.z ?? 0;
  if (kingdomPeople?.list?.length) {
    kingdomPeople.list.forEach((p, i) => {
      people.push({
        id: `kingdom:${p.role}:${i}`,
        settlement: kingdomKey,
        domain: 'kingdom',
        role: p.role,
        ref: p,
        // Kingdom people walk in local coordinates; only this resolver knows
        // where the kingdom actually stands in the vale.
        where: () => ({ x: kx + p.x, y: p.y, z: kz + p.z }),
      });
    });
  } else if (data.kingdom) {
    for (const [role, count] of Object.entries(KINGDOM_ROLE_COUNTS)) {
      for (let i = 0; i < count; i++) people.push({ id: `kingdom:${role}:${i}`, settlement: kingdomKey, domain: 'kingdom', role });
    }
  }
  if (villagers?.list?.length) {
    villagers.list.forEach((p, i) => {
      const village = p.village;
      const key = village?.data?.key ?? village?.key;
      people.push({
        id: `village:${key}:${p.role}:${i}`,
        settlement: key,
        domain: 'village',
        role: p.role,
        ref: p,
        // Villagers walk in village-local coordinates. Asleep at home means
        // indoors, behind a wall, so they cannot hear or tip the bard.
        where: () =>
          p.hidden ? null : { x: village.x + p.x, y: village.baseY + 0.075, z: village.z + p.z },
      });
    });
  }
  for (const spawn of data.spawns ?? []) {
    if (!spawn.tribe) continue;
    people.push({ id: `tribe:${spawn.id}`, settlement: spawn.tribe, domain: 'tribe', role: spawn.role ?? spawn.type });
  }
  (data.camp?.crew ?? ['feller', 'feller', 'miller']).forEach((role, i) => {
    const worker = workers?.workers?.[i] ?? null;
    people.push({
      id: `hollowbark:${role}:${i}`,
      settlement: 'hollowbark',
      domain: 'camp',
      role,
      ref: worker,
      // The crew sleeps inside the bunkhouse, where no song can reach it.
      where: worker
        ? () => (worker.state === 'home' ? null : { x: worker.position.x, y: worker.position.y, z: worker.position.z })
        : null,
    });
  });
  return people;
}

export class GoldEconomy {
  constructor({ data, bus = null, setup = null, people = null, dayLength = CONFIG.time.dayLength } = {}) {
    this.data = data;
    this.bus = bus;
    this.setup = resolveSetup(setup);
    this.dayLength = dayLength;
    this.time = 0;
    this.day = 0;
    this.hours = null;
    this._lastHours = null;
    this._market = Array.from({ length: 24 }, () => []);
    this._dawnDone = true;

    this.prices = {};
    this.goods = GOLD_GOODS.map((g) => {
      const price = priceOf(this.setup, g.id);
      this.prices[g.id] = price;
      return { ...g, price };
    });

    /* ---- Settlements and their plans ---------------------------------- */
    const defs = [];
    if (data.camp) defs.push({ key: 'hollowbark', name: data.camp.name, kind: 'camp', size: null, isPlayer: true, def: data.camp });
    for (const v of data.villages ?? []) defs.push({ key: v.key, name: v.name, kind: 'village', size: v.size ?? null, def: v });
    if (data.kingdom) defs.push({ key: data.kingdom.key, name: data.kingdom.name, kind: 'kingdom', size: data.kingdom.size ?? 'gigantic', def: data.kingdom });
    for (const tribe of data.tribes ?? []) defs.push({ key: tribe.key, name: tribe.name, kind: 'tribe', size: null, def: tribe });

    const dayMinutes = dayLength / 60;
    const baseDemand = CONFIG.economy.baseDemandPerMinute;
    const shift = CONFIG.resourceSite.shift;
    const shiftFrac = Math.min(1, Math.max(0, (shift.end - shift.start) / 24));

    const raw = defs.map(({ key, def }) => {
      const importByGood = {};
      let importBill = 0;
      for (const good of this.goods) {
        const units = (baseDemand[good.id] ?? 0) * Math.max(0.05, Number(def.needs?.[good.id] ?? 1) || 0) * dayMinutes;
        const value = units * this.prices[good.id];
        importByGood[good.id] = value;
        importBill += value;
      }
      const salesByGood = {};
      let salesPlan = 0;
      for (const site of data.resourceSites ?? []) {
        if (site.camp !== key) continue;
        const cfg = CONFIG.resourceSite.kinds[site.kind];
        if (!cfg) continue;
        const units = ((dayLength * shiftFrac) / cfg.cycle) * cfg.yield;
        const value = units * (this.prices[cfg.resource] ?? 0);
        salesByGood[cfg.resource] = (salesByGood[cfg.resource] ?? 0) + value;
        salesPlan += value;
      }
      return { importByGood, importBill, salesByGood, salesPlan };
    });
    // Only as much of a good crosses the wider-vale books as the vale both
    // produces and asks for: the same value on each side. Exporters therefore
    // earn exactly what the importers spend, whatever the sites manage to make.
    const soldShare = {};
    const buyShare = {};
    for (const good of this.goods) {
      let imports = 0;
      let sales = 0;
      for (const r of raw) {
        imports += r.importByGood[good.id] ?? 0;
        sales += r.salesByGood[good.id] ?? 0;
      }
      const traded = Math.min(imports, sales);
      soldShare[good.id] = sales > 0 ? traded / sales : 0;
      buyShare[good.id] = imports > 0 ? traded / imports : 0;
    }

    this.settlements = defs.map(({ key, name, kind, size, isPlayer, def }, i) => {
      const { importByGood, importBill, salesByGood, salesPlan } = raw[i];
      let outsideSales = 0;
      let outsideBuys = 0;
      for (const [goodId, value] of Object.entries(salesByGood)) outsideSales += value * (soldShare[goodId] ?? 0);
      for (const [goodId, value] of Object.entries(importByGood)) outsideBuys += value * (buyShare[goodId] ?? 0);
      return {
        key,
        name,
        kind,
        size,
        isPlayer,
        residents: [],
        wageBill: 0,
        importBill,
        salesPlan,
        // Positive: net income from selling to the wider vale. Negative: net
        // spending on goods bought from the wider vale. The column sums to 0.
        external: outsideBuys - outsideSales,
        reserve: 0,
        treasury: 0,
        marketIncome: 0,
        paidWages: 0,
        missedWages: 0,
        importsPaid: 0,
        salesEarned: 0,
        outsideIn: 0,
        outsidePaid: 0,
        levyPaid: 0,
        boughtUnits: 0,
        boughtValue: 0,
        missedBuys: 0,
      };
    });
    this.byKey = new Map(this.settlements.map((s) => [s.key, s]));
    this.crown = this.byKey.get(data.kingdom?.key) ?? this.settlements.find((s) => s.kind === 'kingdom') ?? this.settlements[0];

    /* ---- Residents and their purses ----------------------------------- */
    const roster = people ?? rosterFromData(data);
    this.people = [];
    for (const entry of roster) {
      const settlement = this.byKey.get(entry.settlement);
      if (!settlement) continue;
      const stationId = entry.station ?? stationFor(entry.domain, entry.role);
      const st = this.setup.stations[stationId] ?? GOLD_STATIONS.laborer;
      const h = hashText(entry.id);
      const cycle = Math.max(0, st.cycle | 0);
      const cushion = Math.max(0, Math.round(st.purse * this.setup.purseScale));
      const person = {
        id: entry.id,
        settlement: settlement.key,
        domain: entry.domain ?? 'village',
        role: entry.role ?? stationId,
        station: stationId,
        ref: entry.ref ?? null,
        // World-position resolver built with the roster (see buildWorldRoster).
        where: entry.where ?? null,
        gold: cushion,
        cushion,
        startGold: cushion,
        wage: st.wage ?? 0,
        cycle,
        basket: Object.entries(st.basket ?? {}),
        phase: cycle ? h % cycle : 0,
        hour: 8 + ((h >>> 8) % 9), // market visit between 08:00 and 16:00
        spent: 0,
        bought: 0,
        extra: 0,
        missed: 0,
        received: cushion,
        hearth: 0,
      };
      settlement.residents.push(person);
      this.people.push(person);
    }

    for (const s of this.settlements) {
      let wages = 0;
      for (const p of s.residents) wages += p.wage;
      s.wageBill = round2(wages);
      const need = Math.max(s.wageBill, s.importBill);
      s.reserve = round2(this.setup.reserveDays * need);
      s.treasury = s.reserve;
    }

    this.playerGold = this.setup.playerPurse;

    this.stats = {
      tradeValue: 0,
      tradeUnits: {},
      goldShort: {},
      goldShortTotal: 0,
      purchases: 0,
      purchaseValue: 0,
      unitsBought: {},
      basketItems: 0,
      missedItems: 0,
      missedUnits: 0,
      extraUnits: 0,
      wagesPaid: 0,
      wageShortfall: 0,
      hearthPaid: 0,
      hearthShare: 0,
      externalIn: 0,
      externalOut: 0,
      tips: 0,
    };
    this.startGold = this.totalGold();
  }

  totalGold() {
    let sum = this.playerGold;
    for (const s of this.settlements) sum += s.treasury;
    for (const p of this.people) sum += p.gold;
    return sum;
  }

  _agenda() {
    this._market = Array.from({ length: 24 }, () => []);
    // The first day opens after dawn, before any wage has been paid. The first
    // market day follows the first dawn pay, so no one starts out short.
    if (this.day === 0) {
      this._dawnDone = true;
      return;
    }
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (!p.cycle || !p.basket.length) continue;
      if (((this.day % p.cycle) + p.cycle) % p.cycle !== p.phase) continue;
      this._market[p.hour].push(i);
    }
    this._dawnDone = false;
  }

  /**
   * Advance the clock. `hours` is the world hour (0-24) from DayCycle. Each
   * crossed hour mark runs the market visits due then, and 06:00 runs dawn.
   */
  update(dt, hours = null) {
    this.time += dt;
    if (hours == null) hours = ((this.time * 24) / this.dayLength) % 24;
    if (this._lastHours == null) {
      this._lastHours = hours;
      this.hours = hours;
      this.day = 0;
      this._agenda();
      this._dawnDone = hours >= 6;
      return;
    }
    let prev = this._lastHours;
    let h = hours;
    while (h < prev - 1e-6) {
      this._advanceHours(prev, 23.999999);
      this.day += 1;
      this._agenda();
      prev = -1e-6;
    }
    this._advanceHours(prev, h);
    this._lastHours = hours;
    this.hours = hours;
  }

  _advanceHours(from, to) {
    for (let m = Math.floor(from) + 1; m <= Math.floor(to); m++) {
      const mark = ((m % 24) + 24) % 24;
      if (mark === 6 && !this._dawnDone) this._runDawn();
      const bucket = this._market[mark];
      if (bucket && bucket.length) {
        for (const idx of bucket) this._buy(this.people[idx]);
      }
    }
  }

  _runDawn() {
    this._dawnDone = true;
    const stats = this.stats;

    // 1. Wages from each chest to its residents.
    for (const s of this.settlements) {
      if (s.wageBill <= 0) continue;
      const pay = Math.min(s.treasury, s.wageBill);
      const ratio = pay / s.wageBill;
      let paid = 0;
      for (const p of s.residents) {
        if (!p.wage) continue;
        const g = p.wage * ratio;
        p.gold += g;
        p.received += g;
        paid += g;
      }
      s.treasury -= paid;
      s.paidWages += paid;
      s.missedWages += s.wageBill - paid;
      stats.wagesPaid += paid;
      stats.wageShortfall += s.wageBill - paid;
    }

    // 2. Trade with the wider vale. Importers pay what they can toward their
    // outside purchases first; only the gold they actually pay is shared out
    // to the exporters, pro rata to what each is owed. A short-paying
    // importer therefore slows the exporters instead of minting new gold.
    let outsidePaid = 0;
    let exportOwed = 0;
    for (const s of this.settlements) {
      if (s.external < 0) {
        const want = -s.external;
        const pay = Math.min(want, Math.max(0, s.treasury));
        s.treasury -= pay;
        s.outsidePaid += pay;
        outsidePaid += pay;
      } else if (s.external > 0) {
        exportOwed += s.external;
      }
    }
    stats.externalOut += outsidePaid;
    if (exportOwed > 0 && outsidePaid > 0) {
      const ratio = Math.min(1, outsidePaid / exportOwed);
      for (const s of this.settlements) {
        if (s.external <= 0) continue;
        const pay = s.external * ratio;
        s.treasury += pay;
        s.outsideIn += pay;
        stats.externalIn += pay;
      }
    }

    // 3. The crown's hearth-share: sweep chest gold above its target and pay
    // every resident the same share.
    let pool = 0;
    for (const s of this.settlements) {
      const excess = s.treasury - s.reserve;
      if (excess > 0) {
        const take = excess * this.setup.levyRate;
        s.treasury -= take;
        s.levyPaid += take;
        pool += take;
      }
    }
    let takers = 0;
    for (const p of this.people) if (p.station !== 'prisoner') takers += 1;
    if (pool > 0 && takers > 0) {
      const share = pool / takers;
      for (const p of this.people) {
        if (p.station === 'prisoner') continue;
        p.gold += share;
        p.received += share;
        p.hearth += share;
      }
      stats.hearthPaid += pool;
      stats.hearthShare = share;
    }
    stats.levies = (stats.levies ?? 0) + pool;
  }

  _sold(s, p, kind, qty, price) {
    s.treasury += price;
    s.marketIncome += price;
    s.boughtUnits += qty;
    s.boughtValue += price;
    p.spent += price;
    p.bought += qty;
    this.stats.purchaseValue += price;
    this.stats.unitsBought[kind] = (this.stats.unitsBought[kind] ?? 0) + qty;
  }

  _buy(p) {
    const s = this.byKey.get(p.settlement);
    if (!s) return;
    const stats = this.stats;
    let boughtAny = false;
    for (const [kind, qty] of p.basket) {
      stats.basketItems += 1;
      const cost = qty * this.prices[kind];
      if (p.gold + 1e-9 >= cost) {
        p.gold -= cost;
        this._sold(s, p, kind, qty, cost);
        boughtAny = true;
      } else {
        stats.missedItems += 1;
        stats.missedUnits += qty;
        p.missed += 1;
        s.missedBuys += 1;
      }
    }
    // Spend down: gold above the cushion buys extra goods, one unit at a time.
    const order = [
      ...p.basket.map((b) => b[0]),
      ...this.goods.map((g) => g.id).filter((k) => !p.basket.some((b) => b[0] === k)),
    ];
    let guard = 0;
    while (p.gold > p.cushion + 1e-9 && guard++ < 96) {
      let ok = false;
      for (const kind of order) {
        const price = this.prices[kind];
        if (price > 0 && p.gold - price >= p.cushion - 1e-9) {
          p.gold -= price;
          this._sold(s, p, kind, 1, price);
          p.extra += 1;
          stats.extraUnits += 1;
          ok = true;
          boughtAny = true;
          break;
        }
      }
      if (!ok) break;
    }
    if (boughtAny) stats.purchases += 1;
  }

  /**
   * Called by CampEconomy before a settlement takes a unit from the store.
   * Charges the buyer's chest and pays the producing camp's chest. Returns
   * false when the buyer cannot pay, so the purchase does not happen.
   */
  payTrade(buyerKey, sellerKey, kind) {
    const price = this.prices[kind] ?? 0;
    const buyer = this.byKey.get(buyerKey);
    // A buyer with no chest cannot take goods: no chest, no sale, no new gold.
    if (!buyer) return false;
    this.stats.tradeUnits[kind] = (this.stats.tradeUnits[kind] ?? 0) + 1;
    if (buyer.treasury + 1e-9 < price) {
      this.stats.goldShort[kind] = (this.stats.goldShort[kind] ?? 0) + 1;
      this.stats.goldShortTotal += 1;
      return false;
    }
    buyer.treasury -= price;
    buyer.importsPaid += price;
    const payee = this.byKey.get(sellerKey) ?? this.crown;
    if (payee) {
      payee.treasury += price;
      payee.salesEarned += price;
    }
    this.stats.tradeValue += price;
    return true;
  }

  /** Where a resident is standing in the world right now, or null if indoors. */
  _where(p) {
    if (p.where) return p.where();
    const ref = p.ref;
    if (!ref) return null;
    const x = ref.x ?? ref.position?.x;
    const z = ref.z ?? ref.position?.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    return { x, y: ref.position?.y ?? ref.y, z };
  }

  /**
   * Listeners near Wren tip a coin each when a song ends. Proximity is measured
   * in world space and on the same floor: local walk coordinates and residents
   * two storeys away do not count.
   */
  tipBard(playerPos, radius = 16, maxTakers = 6) {
    let got = 0;
    for (const p of this.people) {
      if (got >= maxTakers) break;
      if (p.station === 'prisoner' || p.station === 'child') continue;
      const at = this._where(p);
      if (!at) continue;
      if (Math.hypot(at.x - playerPos.x, at.z - playerPos.z) > radius) continue;
      if (Number.isFinite(at.y) && Number.isFinite(playerPos.y) && Math.abs(at.y - playerPos.y) > 3.2) continue;
      if (p.gold < 1) continue;
      p.gold -= 1;
      p.spent += 1;
      got += 1;
    }
    if (got > 0) {
      this.playerGold += got;
      this.stats.tips += got;
      this.bus?.emit('gold:tip', { amount: got });
    }
    return got;
  }

  snapshot() {
    const byStation = new Map();
    for (const p of this.people) {
      let row = byStation.get(p.station);
      if (!row) {
        row = { station: p.station, label: this.setup.stations[p.station]?.label ?? p.station, count: 0, wage: p.wage, start: p.cushion, total: 0, min: Infinity, max: 0 };
        byStation.set(p.station, row);
      }
      row.count += 1;
      row.total += p.gold;
      row.min = Math.min(row.min, p.gold);
      row.max = Math.max(row.max, p.gold);
    }
    const stations = [...byStation.values()].map((r) => ({
      station: r.station,
      label: r.label,
      count: r.count,
      wage: r.wage,
      start: round2(r.start),
      avg: round2(r.total / r.count),
      min: round2(r.min),
      max: round2(r.max),
    }));

    let treasuryGold = 0;
    let purseGold = 0;
    for (const s of this.settlements) treasuryGold += s.treasury;
    for (const p of this.people) purseGold += p.gold;
    const totalGold = treasuryGold + purseGold + this.playerGold;

    const settlements = this.settlements.map((s) => {
      let purse = 0;
      for (const p of s.residents) purse += p.gold;
      return {
        key: s.key,
        name: s.name,
        kind: s.kind,
        size: s.size,
        isPlayer: s.isPlayer,
        treasury: round2(s.treasury),
        reserve: round2(s.reserve),
        wageBill: round2(s.wageBill),
        importBill: round2(s.importBill),
        salesPlan: round2(s.salesPlan),
        external: round2(s.external),
        residents: s.residents.length,
        avgPurse: s.residents.length ? round2(purse / s.residents.length) : 0,
        marketIncome: round2(s.marketIncome),
        paidWages: round2(s.paidWages),
        missedWages: round2(s.missedWages),
        importsPaid: round2(s.importsPaid),
        salesEarned: round2(s.salesEarned),
        outsideIn: round2(s.outsideIn),
        outsidePaid: round2(s.outsidePaid),
        levyPaid: round2(s.levyPaid),
        boughtValue: round2(s.boughtValue),
        missedBuys: s.missedBuys,
      };
    });

    return {
      currency: 'gold',
      time: round2(this.time),
      day: this.day,
      prices: { ...this.prices },
      goods: this.goods.map((g) => ({ ...g })),
      totalGold: round2(totalGold),
      treasuryGold: round2(treasuryGold),
      purseGold: round2(purseGold),
      playerGold: round2(this.playerGold),
      startGold: round2(this.startGold),
      crownKey: this.crown?.key ?? null,
      stats: {
        tradeValue: round2(this.stats.tradeValue),
        tradeUnits: { ...this.stats.tradeUnits },
        goldShort: { ...this.stats.goldShort },
        goldShortTotal: this.stats.goldShortTotal,
        purchases: this.stats.purchases,
        purchaseValue: round2(this.stats.purchaseValue),
        unitsBought: { ...this.stats.unitsBought },
        basketItems: this.stats.basketItems,
        missedItems: this.stats.missedItems,
        missedUnits: this.stats.missedUnits,
        extraUnits: this.stats.extraUnits,
        wagesPaid: round2(this.stats.wagesPaid),
        wageShortfall: round2(this.stats.wageShortfall),
        hearthPaid: round2(this.stats.hearthPaid),
        hearthShare: round2(this.stats.hearthShare),
        externalIn: round2(this.stats.externalIn),
        externalOut: round2(this.stats.externalOut),
        tips: round2(this.stats.tips),
      },
      settlements,
      stations,
    };
  }
}
