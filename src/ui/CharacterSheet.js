/**
 * CharacterSheet — the attributes screen. It owns no formulas: StatData is
 * the source, the Player holds the spread, and this file only renders the
 * numbers, spends points and shows the tooltips.
 */
import { CONFIG } from '../core/Config.js';
import { BASE_STAT, DERIVED, PRIMARIES, createPrimaries, pointsSpent } from '../systems/StatData.js';

export class CharacterSheet {
  constructor(container, game) {
    this.game = game;
    this.isOpen = false;

    const root = document.createElement('div');
    root.className = 'sheet is-hidden';
    root.innerHTML = `
      <div class="sheet-panel" role="dialog" aria-label="Character sheet">
        <div class="sheet-head">
          <div>
            <h1>${CONFIG.player.name}</h1>
            <p class="sheet-sub">songbinder · level <b class="cs-level">${this.player.level}</b></p>
          </div>
          <div class="sheet-points"><b class="cs-points">${this.player.pointBudget}</b><span>points unspent</span></div>
        </div>
        <p class="sheet-note">Spend points on the six attributes. Every point above 10 changes the derived numbers on the right. Each level grants one more point.</p>
        <div class="sheet-cols">
          <section>
            <h2>Attributes</h2>
            <div class="cs-list cs-primaries"></div>
          </section>
          <section>
            <h2>Derived</h2>
            <div class="cs-list cs-derived"></div>
          </section>
        </div>
        <div class="sheet-actions">
          <button class="btn" type="button" data-action="reset">Reset points</button>
          <button class="btn primary" type="button" data-action="close">Back</button>
        </div>
      </div>
      <div class="cs-tip is-hidden" role="tooltip"></div>
    `;
    container.appendChild(root);

    this.root = root;
    this.tip = root.querySelector('.cs-tip');
    // Re-runs the tooltip that is on screen, so a spent point updates its
    // "Now:" line without the pointer having to leave the row and come back.
    this.tipRefresh = null;
    this.pointsEl = root.querySelector('.cs-points');
    this.primaryRows = new Map();
    this.derivedRows = new Map();

    this.buildPrimaries();
    this.buildDerived();
    this.bind();
    this.render();
  }

  get player() {
    return this.game.player;
  }

  buildPrimaries() {
    const list = this.root.querySelector('.cs-primaries');
    for (const stat of PRIMARIES) {
      const row = document.createElement('div');
      row.className = 'cs-row';
      row.dataset.stat = stat.id;
      row.innerHTML = `
        <button class="cs-name" type="button">${stat.name}</button>
        <span class="cs-value">10</span>
        <button class="cs-step" type="button" data-delta="-1" aria-label="Lower ${stat.name}">−</button>
        <button class="cs-step" type="button" data-delta="1" aria-label="Raise ${stat.name}">+</button>
      `;
      list.appendChild(row);
      this.primaryRows.set(stat.id, row);

      row.addEventListener('mouseenter', () => this.showPrimaryTip(stat, row));
      row.addEventListener('mouseleave', () => this.hideTip());
      row.querySelector('.cs-name').addEventListener('focus', () => this.showPrimaryTip(stat, row));
      row.querySelector('.cs-name').addEventListener('blur', () => this.hideTip());
    }
  }

  buildDerived() {
    const list = this.root.querySelector('.cs-derived');
    for (const stat of DERIVED) {
      const row = document.createElement('div');
      row.className = 'cs-derived-row';
      row.innerHTML = `<button class="cs-derived-name" type="button">${stat.name}</button><span class="cs-value">—</span>`;
      list.appendChild(row);
      this.derivedRows.set(stat.id, row);

      row.addEventListener('mouseenter', () => this.showDerivedTip(stat, row));
      row.addEventListener('mouseleave', () => this.hideTip());
      row.querySelector('button').addEventListener('focus', () => this.showDerivedTip(stat, row));
      row.querySelector('button').addEventListener('blur', () => this.hideTip());
    }
  }

  bind() {
    this.root.addEventListener('click', (event) => {
      const step = event.target.closest('[data-delta]');
      if (step) {
        const row = step.closest('[data-stat]');
        this.adjust(row.dataset.stat, Number(step.dataset.delta));
        return;
      }
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'close') this.game.closeCharacter();
      else if (action === 'reset') {
        this.player.setPrimaries(createPrimaries());
        this.render();
      }
    });
  }

  adjust(id, delta) {
    const next = { ...this.player.primaries };
    const value = (next[id] ?? BASE_STAT) + delta;
    if (value < BASE_STAT) return;
    if (delta > 0 && pointsSpent(this.player.primaries) >= this.player.pointBudget) return;
    next[id] = value;
    this.player.setPrimaries(next);
    this.render();
  }

  showPrimaryTip(stat, anchor) {
    this.tipRefresh = () => this.showPrimaryTip(stat, anchor);
    const d = this.player.derived;
    this.showTip(
      anchor,
      `${stat.name} — ${stat.summary}\n\n${stat.detail}\n\nNow: ${stat.effect(d)}\n\n+1 ${stat.name} costs 1 point.`
    );
  }

  showDerivedTip(stat, anchor) {
    this.tipRefresh = () => this.showDerivedTip(stat, anchor);
    this.showTip(anchor, `${stat.name}\n\n${stat.detail}\n\nNow: ${stat.format(this.player.derived)}`);
  }

  showTip(anchor, text) {
    this.tip.textContent = text;
    this.tip.classList.remove('is-hidden');
    const rect = anchor.getBoundingClientRect();
    const tip = this.tip.getBoundingClientRect();
    const left = Math.min(window.innerWidth - tip.width - 12, Math.max(12, rect.left));
    let top = rect.bottom + 8;
    if (top + tip.height > window.innerHeight - 12) top = rect.top - tip.height - 8;
    this.tip.style.left = `${left}px`;
    this.tip.style.top = `${Math.max(12, top)}px`;
  }

  hideTip() {
    this.tipRefresh = null;
    this.tip.classList.add('is-hidden');
  }

  render() {
    const p = this.player.primaries;
    const d = this.player.derived;
    const left = this.player.pointBudget - pointsSpent(p);

    this.pointsEl.textContent = String(left);
    this.root.querySelector('.sheet-points span').textContent = left === 1 ? 'point unspent' : 'points unspent';
    const levelEl = this.root.querySelector('.cs-level');
    if (levelEl) levelEl.textContent = String(this.player.level);

    for (const stat of PRIMARIES) {
      const row = this.primaryRows.get(stat.id);
      const value = p[stat.id] ?? BASE_STAT;
      row.querySelector('.cs-value').textContent = String(value);
      const minus = row.querySelector('[data-delta="-1"]');
      const plus = row.querySelector('[data-delta="1"]');
      minus.disabled = value <= BASE_STAT;
      plus.disabled = left <= 0;
    }

    for (const stat of DERIVED) {
      this.derivedRows.get(stat.id).querySelector('.cs-value').textContent = stat.format(d);
    }

    // A point spent while a tooltip is open must refresh its "Now:" line too.
    if (this.tipRefresh && !this.tip.classList.contains('is-hidden')) this.tipRefresh();
  }

  show() {
    this.isOpen = true;
    this.root.classList.remove('is-hidden');
    this.render();
  }

  hide() {
    this.isOpen = false;
    this.hideTip();
    this.root.classList.add('is-hidden');
  }
}
