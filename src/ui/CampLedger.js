/**
 * CampLedger — the economy overview panel.
 *
 * Reads one CampEconomy.snapshot() and writes DOM. It owns no rules and
 * changes no state. The game pauses while it is open, like the character sheet
 * and songbook, so every number on it belongs to the moment it was opened.
 */
import { RESOURCE_KINDS, RESOURCE_INFO } from '../systems/Resources.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const shortCamp = (name) => String(name ?? '').replace(/ Camp$/, '');
const SHORT_NAME = { ore: 'Ore', pelts: 'Pelts', meat: 'Meat', fish: 'Fish' };
const MAX_MULT = 1.9;
const SIZE_LABEL = {
  small: 'Small village',
  medium: 'Medium village',
  large: 'Large village',
  gigantic: 'Gigantic village',
};

function spiritWord(spirit) {
  if (spirit >= 72) return 'content';
  if (spirit >= 45) return 'steady';
  if (spirit >= 25) return 'uneasy';
  return 'restless';
}

function barPct(value, max) {
  if (!(max > 0)) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export class CampLedger {
  constructor(container, game, economy) {
    this.game = game;
    this.economy = economy;
    this.isOpen = false;
    this.filter = 'all';

    const root = document.createElement('div');
    root.className = 'ledger is-hidden';
    root.innerHTML = `
      <div class="ledger-panel" role="dialog" aria-label="Camp ledger">
        <div class="ledger-head">
          <div>
            <h1>Camp Ledger</h1>
            <p class="ledger-sub">production · shipments · supply and demand</p>
          </div>
          <div class="ledger-meta">
            <span class="ledger-clock"></span>
            <span class="ledger-camps-count"></span>
            <span>Vale paused · R or Esc closes</span>
          </div>
        </div>
        <p class="ledger-note">
          Every camp and village needs all four resources. The multiplier and the note on each need show
          why it asks for more or less. A work sends its output to the vale store. The store then sends
          goods to the settlements that ask for them, and the ledger records each shipment. A village's
          spirit rises when its needs are met and falls when requests are missed. Every good has one
          price in gold: a settlement pays from its chest when it takes a shipment, and no gold means
          no purchase. Residents earn wages at dawn and spend them at the market.
        </p>
        <div class="ledger-resources"></div>
        <section class="ledger-section">
          <h2>Gold <span>one currency · posted prices, chests and purses</span></h2>
          <div class="ledger-gold"></div>
        </section>
        <section class="ledger-section">
          <div class="ledger-sec-head">
            <h2>Camps &amp; villages <span>all four needs per settlement · reasons and receipts</span></h2>
            <div class="ledger-filters" role="group" aria-label="Filter settlements">
              <button type="button" data-filter="all">All</button>
              <button type="button" data-filter="village">Villages</button>
              <button type="button" data-filter="camp">Camps</button>
            </div>
          </div>
          <div class="ledger-camps"></div>
        </section>
        <section class="ledger-section">
          <h2>Latest shipments <span>newest first · producing camp → receiving camp</span></h2>
          <div class="ledger-shipments"></div>
        </section>
        <div class="ledger-actions">
          <button class="btn primary" type="button" data-action="close">Back</button>
        </div>
      </div>
    `;
    container.appendChild(root);

    this.root = root;
    this.resourcesEl = root.querySelector('.ledger-resources');
    this.goldEl = root.querySelector('.ledger-gold');
    this.campsEl = root.querySelector('.ledger-camps');
    this.shipmentsEl = root.querySelector('.ledger-shipments');
    this.clockEl = root.querySelector('.ledger-clock');
    this.campsCountEl = root.querySelector('.ledger-camps-count');

    root.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="close"]')) {
        this.game.closeEconomy();
        return;
      }
      const filterBtn = event.target.closest('[data-filter]');
      if (filterBtn) {
        this.filter = filterBtn.dataset.filter;
        this.render();
      }
    });
  }

  show() {
    this.isOpen = true;
    this.root.classList.remove('is-hidden');
    this.render();
  }

  hide() {
    this.isOpen = false;
    this.root.classList.add('is-hidden');
  }

  render() {
    if (!this.economy) return;
    const snap = this.economy.snapshot();
    this.clockEl.textContent = this.game.dayCycle?.clockText ?? '';
    this.campsCountEl.textContent = `${snap.camps.length} settlements · ${snap.totals.made} made · ${snap.totals.consumed} delivered`;
    this.resourcesEl.innerHTML = RESOURCE_KINDS.map((kind) => this.resourceCard(snap.resources[kind])).join('');
    this.root.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.classList.toggle('is-on', btn.dataset.filter === this.filter);
    });
    const camps = snap.camps.filter((camp) => this.filter === 'all' || camp.kind === this.filter);
    this.campsEl.innerHTML = camps.map((camp) => this.campCard(camp)).join('');
    this.shipmentsEl.innerHTML = this.shipmentList(snap.recent);
    const goldSnap = this.game.gold?.snapshot?.() ?? null;
    if (this.goldEl && goldSnap) this.goldEl.innerHTML = this.goldPanel(goldSnap);
  }

  goldPanel(s) {
    const prices = s.goods
      .map(
        (g) =>
          `<span class="gl-price"><i style="--res:${RESOURCE_INFO[g.id]?.color ?? '#c2aa82'}"></i>${esc(g.name)} <b>${g.price}</b></span>`
      )
      .join('');
    const stations = s.stations
      .map((r) => `<span>${esc(r.label)} <b>${Math.round(r.avg)}</b></span>`)
      .join('');
    const rows = s.settlements
      .map(
        (row) => `
          <div class="gl-row">
            <span class="gl-name">${esc(row.name)}</span>
            <span class="gl-kind">${esc(row.kind)}</span>
            <span title="gold in the chest / its target">chest <b>${Math.round(row.treasury)}</b><em>/${Math.round(row.reserve)}</em></span>
            <span title="residents · average purse">${row.residents} people · purse <b>${Math.round(row.avgPurse)}</b></span>
            <span title="wages paid at dawn each day">wages <b>${Math.round(row.wageBill)}</b>/day</span>
            <span title="goods bought from producing camps">imports <b>${Math.round(row.importsPaid)}</b></span>
          </div>`
      )
      .join('');
    return `
      <div class="gl-prices"><span class="gl-label">Prices in gold</span>${prices}</div>
      <div class="gl-summary">
        <span><b>${Math.round(s.totalGold)}</b> gold in the vale</span>
        <span>chests <b>${Math.round(s.treasuryGold)}</b></span>
        <span>purses <b>${Math.round(s.purseGold)}</b></span>
        <span>Wren's purse <b>${s.playerGold}</b></span>
        <span>trade paid <b>${Math.round(s.stats.tradeValue)}</b></span>
        <span>goods missed for lack of gold <b>${s.stats.goldShortTotal}</b></span>
        <span>market baskets missed <b>${s.stats.missedItems}</b> of ${s.stats.basketItems}</span>
      </div>
      <div class="gl-grid">${rows}</div>
      <div class="gl-stations"><span class="gl-label">Purses by station</span>${stations}</div>
    `;
  }

  resourceCard(r) {
    const info = RESOURCE_INFO[r.id];
    const max = Math.max(1, r.supplyNow, r.supplyAvg, r.demand);
    const supplyWidth = barPct(r.supplyNow, max);
    const demandWidth = barPct(r.demand, max);
    const met =
      r.metRate == null
        ? 'no requests yet'
        : `met ${Math.round(r.metRate * 100)}% recent`;
    const metTitle = `${r.met} met of ${r.requested} requests; ${r.unmet} missed`;

    const producers = r.producers.length
      ? r.producers
          .map(
            (p) => `
              <div class="lc-producer">
                <div class="lc-source"><b>${esc(p.campName)}</b><span>${esc(p.workName)}</span></div>
                <em>${p.rateNow.toFixed(1)}/min now · ${p.made} made</em>
              </div>`
          )
          .join('')
      : '<div class="lc-empty">No work makes this resource.</div>';

    const goesTo = r.goesTo.length
      ? `<div class="lc-dests">${r.goesTo
          .map(
            (g) =>
              `<span class="lc-dest" title="${esc(g.campName)}">${esc(shortCamp(g.campName))} <b>${g.amount}</b></span>`
          )
          .join('')}</div>`
      : '<div class="lc-empty">No shipments yet.</div>';

    return `
      <article class="lc-card" style="--res:${info.color}">
        <header class="lc-head">
          <span class="lc-diamond"></span>
          <h3>${esc(r.name)}</h3>
          <span class="lc-available"><b>${r.available}</b> available</span>
        </header>

        <div class="lc-stat">
          <div class="lc-stat-row">
            <i class="lc-key supply"></i><span class="lc-term">Supply now</span>
            <b>${r.supplyNow.toFixed(1)}/min</b>
            <em>day avg ${r.supplyAvg.toFixed(1)}/min</em>
          </div>
          <div class="lc-meter"><i style="width:${supplyWidth.toFixed(1)}%"></i></div>
        </div>

        <div class="lc-stat">
          <div class="lc-stat-row" title="${esc(metTitle)}">
            <i class="lc-key demand"></i><span class="lc-term">Demand</span>
            <b>${r.demand.toFixed(1)}/min</b>
            <em>${esc(met)}</em>
          </div>
          <div class="lc-meter demand"><i style="width:${demandWidth.toFixed(1)}%"></i></div>
        </div>

        <div class="lc-block">
          <span class="lc-label">Produced by</span>
          ${producers}
        </div>
        <div class="lc-block">
          <span class="lc-label">Goes to</span>
          ${goesTo}
        </div>
      </article>
    `;
  }

  campCard(camp) {
    const isVillage = camp.kind === 'village';
    const spiritText = isVillage
      ? `<span class="cc-work village" title="Spirit rises when the village's needs are met and falls when requests are missed.">spirit <b>${camp.spirit}</b>/100 · ${spiritWord(camp.spirit)}</span>`
      : '';
    const works = camp.works.length
      ? camp.works
          .map((work) => {
            const info = RESOURCE_INFO[work.resource];
            return `<span class="cc-work">runs ${esc(work.name)} · made <b>${work.made} ${esc(info.plural)}</b></span>`;
          })
          .join('') + spiritText
      : spiritText || '<span class="cc-work none">no production work</span>';

    const needs = RESOURCE_KINDS.map((kind) => {
      const need = camp.needs[kind];
      const info = RESOURCE_INFO[kind];
      const level = need.mult >= 1.25 ? ' is-high' : need.mult <= 0.7 ? ' is-low' : '';
      const width = barPct(need.mult, MAX_MULT);
      const title = `${info.name}: base ${need.basePerMin.toFixed(2)}/min × ${need.mult.toFixed(1)} = ${need.ratePerMin.toFixed(2)}/min`;
      return `
        <div class="cc-need${level}" style="--res:${info.color}" title="${esc(title)}">
          <span class="cc-dot"></span>
          <span class="cc-rname">${esc(SHORT_NAME[kind])}</span>
          <span class="cc-bar"><i style="width:${width.toFixed(1)}%"></i></span>
          <span class="cc-mult">×${need.mult.toFixed(1)}</span>
          <span class="cc-rate">${need.ratePerMin.toFixed(2)}/min</span>
          <span class="cc-why">${esc(need.reason)}</span>
        </div>`;
    }).join('');

    const received = RESOURCE_KINDS.map(
      (kind) => `<span>${esc(RESOURCE_INFO[kind].plural)} <b>${camp.needs[kind].received}</b></span>`
    ).join('');

    return `
      <article class="cc-card">
        <header class="cc-head">
          <h3>${esc(camp.name)}${
            isVillage
              ? ` <em class="cc-tag village">${esc(SIZE_LABEL[camp.size] ?? 'Village')} · ${camp.population} people</em>`
              : camp.isPlayer
                ? ' <em class="cc-tag">your camp</em>'
                : ''
          }</h3>
          ${works}
        </header>
        <div class="cc-needs">${needs}</div>
        <footer class="cc-received"><span class="cc-got-label">Received</span>${received}</footer>
      </article>
    `;
  }

  shipmentList(recent) {
    const rows = [...recent].reverse().slice(0, 8);
    if (!rows.length) {
      return '<div class="ls-empty">No shipments yet. Camps draw from the store as soon as stock arrives.</div>';
    }
    return `
      <ul class="ls-list">
        ${rows
          .map((event) => {
            const info = RESOURCE_INFO[event.resource];
            return `
              <li>
                <span class="ls-dot" style="--res:${info.color}"></span>
                <span class="ls-route"><b>${esc(event.fromName)}</b><i>→</i><b>${esc(event.toName)}</b></span>
                <span class="ls-amt">+${event.amount} ${esc(info.plural)}</span>
              </li>`;
          })
          .join('')}
      </ul>
    `;
  }
}
