/**
 * Resources — the vale's shared resource store.
 *
 * Production sites deposit into this one place. Every camp draws from it when
 * its own demand ticks. `totals` is the amount currently available; the HUD
 * chips show it, and the Camp Ledger breaks it down by source and destination.
 */
export const RESOURCE_INFO = {
  ore: { name: 'Ore', plural: 'ore', color: '#c2aa82' },
  pelts: { name: 'Pelts', plural: 'pelts', color: '#c58b5a' },
  meat: { name: 'Smoked Meat', plural: 'smoked meat', color: '#c96a52' },
  fish: { name: 'Fish', plural: 'fish', color: '#7fb8c9' },
};

export const RESOURCE_KINDS = Object.keys(RESOURCE_INFO);

export class ResourceLedger {
  constructor(bus = null) {
    this.bus = bus;
    this.totals = { ore: 0, pelts: 0, meat: 0, fish: 0 };
    this.produced = { ore: 0, pelts: 0, meat: 0, fish: 0 };
    this.recent = [];
  }

  add(kind, amount = 1, source = null) {
    if (!(kind in this.totals)) return 0;
    const n = Math.max(0, Math.round(Number(amount) || 0));
    if (!n) return this.totals[kind];
    this.totals[kind] += n;
    this.produced[kind] += n;
    const entry = {
      kind,
      amount: n,
      total: this.totals[kind],
      source: source ?? null,
      t: +performance.now().toFixed(0),
    };
    this.recent.push(entry);
    if (this.recent.length > 24) this.recent.shift();
    this.bus?.emit('resource:gained', entry);
    return entry.total;
  }

  /** Remove resources for a future cost. Returns the amount actually taken. */
  take(kind, amount = 1) {
    if (!(kind in this.totals)) return 0;
    const want = Math.max(0, Math.round(Number(amount) || 0));
    const got = Math.min(this.totals[kind], want);
    this.totals[kind] -= got;
    if (got > 0) {
      this.bus?.emit('resource:spent', { kind, amount: got, total: this.totals[kind] });
    }
    return got;
  }

  snapshot() {
    return {
      totals: { ...this.totals },
      produced: { ...this.produced },
      recent: this.recent.map((entry) => ({ ...entry })),
    };
  }
}
