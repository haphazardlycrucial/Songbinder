/**
 * EventsPanel — the World Events database and live status panel.
 *
 * Reads one WorldEvents.snapshot() and writes DOM. It owns no rules and
 * changes no event state. Search and category filters work on the snapshot:
 * every word in the search box must appear in the event card.
 */
import { formatDays } from '../systems/WorldEvents.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatHour(hour) {
  const total = Math.floor((((Number(hour) || 0) % 24) + 24) % 24 * 60);
  const h24 = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  const h12 = h24 % 12 || 12;
  return `${h12}:${pad2(minutes)} ${h24 < 12 ? 'AM' : 'PM'}`;
}

const STATUS_LABEL = {
  dormant: 'Waiting',
  active: 'Active',
  cooldown: 'Cooling down',
  done: 'Finished',
};

const LOG_LABEL = {
  triggered: 'Triggered',
  ended: 'Ended',
  forced: 'Forced',
};

export class EventsPanel {
  constructor(container, game, worldEvents) {
    this.game = game;
    this.worldEvents = worldEvents;
    this.isOpen = false;
    this.category = 'all';
    this.query = '';
    this.snap = null;

    const root = document.createElement('div');
    root.className = 'events is-hidden';
    root.innerHTML = `
      <div class="events-panel" role="dialog" aria-label="World events database">
        <div class="events-head">
          <div>
            <h1>World Events</h1>
            <p class="events-sub">event database · triggers · live state</p>
          </div>
          <div class="events-meta">
            <span class="events-clock"></span>
            <span class="events-count"></span>
            <span>Vale paused · E or Esc closes</span>
          </div>
        </div>
        <p class="events-note">
          Every event is dormant until its trigger becomes true. Then it runs its effects and changes the vale.
          Search by name, place, trigger or effect. Pick a category to narrow the list. Each card reads from top
          to bottom: when it starts, what happens, and how long it lasts.
        </p>

        <section class="events-live">
          <div class="events-live-head">
            <h2>Happening now <span class="events-live-sub"></span></h2>
          </div>
          <div class="events-active"></div>
          <div class="events-recent"></div>
        </section>

        <div class="events-tools">
          <div class="events-search-wrap">
            <label for="events-search">Search events</label>
            <input id="events-search" class="events-search" type="search" autocomplete="off" spellcheck="false"
              placeholder="Try “ore”, “Millbrook”, “night”, “spirit” or “enemy”" />
          </div>
          <div class="events-cats" role="group" aria-label="Filter events by category"></div>
        </div>

        <div class="events-list"></div>

        <div class="events-actions">
          <span class="events-result-note"></span>
          <button class="btn primary" type="button" data-action="close">Back</button>
        </div>
      </div>
    `;
    container.appendChild(root);

    this.root = root;
    this.clockEl = root.querySelector('.events-clock');
    this.countEl = root.querySelector('.events-count');
    this.liveSubEl = root.querySelector('.events-live-sub');
    this.activeEl = root.querySelector('.events-active');
    this.recentEl = root.querySelector('.events-recent');
    this.searchEl = root.querySelector('.events-search');
    this.catsEl = root.querySelector('.events-cats');
    this.listEl = root.querySelector('.events-list');
    this.resultNoteEl = root.querySelector('.events-result-note');

    root.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="close"]')) {
        this.game.closeEvents();
        return;
      }
      const catBtn = event.target.closest('[data-cat]');
      if (catBtn) {
        this.category = catBtn.dataset.cat;
        this.renderCategories();
        this.renderList();
      }
    });
    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl.value;
      this.renderList();
    });
    // Typing into the box keeps the keyboard out of the vale's controls, so
    // Escape has to be handled here or it would never reach the panel rule.
    this.searchEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      this.searchEl.blur();
      this.game.closeEvents();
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
    if (!this.worldEvents) return;
    this.snap = this.worldEvents.snapshot();
    const snap = this.snap;
    this.clockEl.textContent = this.game.dayCycle?.clockText ?? '';
    this.countEl.textContent = `${snap.total} events · ${snap.counts.dormant} waiting · ${snap.counts.active} active · ${snap.counts.cooldown} cooling`;
    this.renderActive();
    this.renderRecent();
    this.renderCategories();
    this.renderList();
  }

  renderActive() {
    const active = this.snap.active;
    const log = this.snap.log;
    const fired = log.filter((entry) => entry.kind !== 'ended').length;
    this.liveSubEl.textContent = active.length
      ? `${active.length} active · ${fired} recent triggers`
      : fired
        ? `No active event · ${fired} recent triggers`
        : 'No event has started yet';
    if (!active.length) {
      this.activeEl.innerHTML = '<div class="events-empty">No event is active right now. The dormant events below are waiting for their triggers.</div>';
      return;
    }
    this.activeEl.innerHTML = active
      .map((entry) => {
        const pct = entry.totalDays > 0 ? Math.max(0, Math.min(100, (entry.remainingDays / entry.totalDays) * 100)) : 0;
        return `
          <div class="ea-row">
            <div class="ea-main">
              <b>${esc(entry.name)}</b>
              <span>${esc(entry.target.label ?? '')}</span>
            </div>
            <div class="ea-time">${esc(formatDays(entry.remainingDays))} left</div>
            <div class="ea-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
          </div>`;
      })
      .join('');
  }

  renderRecent() {
    const recent = [...this.snap.log].reverse().slice(0, 5);
    if (!recent.length) {
      this.recentEl.innerHTML = '';
      return;
    }
    this.recentEl.innerHTML = `
      <div class="events-recent-label">Recent happenings</div>
      <ul class="events-recent-list">
        ${recent
          .map(
            (entry) => `
          <li class="er-row er-${esc(entry.kind)}">
            <span class="er-when">Day ${entry.day} · ${esc(formatHour(entry.hour))}</span>
            <span class="er-kind">${esc(LOG_LABEL[entry.kind] ?? entry.kind)}</span>
            <span class="er-text"><b>${esc(entry.name)}</b> — ${esc(entry.announce ?? entry.text ?? '')}</span>
          </li>`
          )
          .join('')}
      </ul>
    `;
  }

  renderCategories() {
    const snap = this.snap;
    const counts = {};
    for (const def of snap.definitions) counts[def.category] = (counts[def.category] ?? 0) + 1;
    this.catsEl.innerHTML = snap.categories
      .map((category) => {
        const count = category.id === 'all' ? snap.total : counts[category.id] ?? 0;
        const on = category.id === this.category ? ' is-on' : '';
        return `<button type="button" class="events-cat${on}" data-cat="${esc(category.id)}" title="${esc(category.hint ?? '')}">${esc(category.name)} <b>${count}</b></button>`;
      })
      .join('');
  }

  _matchesQuery(def) {
    const raw = this.query.trim().toLowerCase();
    if (!raw) return true;
    const haystack = [
      def.name,
      def.summary,
      def.categoryName,
      def.target?.label,
      def.triggerText,
      def.notes,
      def.statusText,
      STATUS_LABEL[def.status],
      ...(def.effects ?? []).map((effect) => effect.text),
    ]
      .join(' ')
      .toLowerCase();
    return raw.split(/\s+/).every((word) => haystack.includes(word));
  }

  renderList() {
    const snap = this.snap;
    if (!snap) return;
    const order = snap.categories.filter((category) => category.id !== 'all');
    const matches = snap.definitions.filter((def) => {
      if (this.category !== 'all' && def.category !== this.category) return false;
      return this._matchesQuery(def);
    });

    const groups = [];
    for (const category of order) {
      if (this.category !== 'all' && category.id !== this.category) continue;
      const items = matches.filter((def) => def.category === category.id);
      if (!items.length) continue;
      groups.push(`
        <section class="ev-group">
          <div class="ev-group-head">
            <h2>${esc(category.name)} <span>${esc(category.hint ?? '')}</span></h2>
          </div>
          <div class="ev-grid">
            ${items.map((def) => this.eventCard(def)).join('')}
          </div>
        </section>`);
    }

    const query = this.query.trim();
    this.resultNoteEl.textContent = query
      ? `${matches.length} of ${snap.total} events match “${query}”${this.category !== 'all' ? ` in ${this.categoryName(this.category)}` : ''}`
      : `${matches.length} event${matches.length === 1 ? '' : 's'} shown${this.category !== 'all' ? ` in ${this.categoryName(this.category)}` : ''}`;

    if (!groups.length) {
      this.listEl.innerHTML = `<div class="events-empty events-no-results">No event matches${query ? ` “${esc(query)}”` : ' this filter'}. Try a wider word such as “store”, “village”, “camp” or “day”.</div>`;
      return;
    }
    this.listEl.innerHTML = groups.join('');
  }

  categoryName(id) {
    return this.snap?.categories.find((category) => category.id === id)?.name ?? id;
  }

  eventCard(def) {
    const statusLabel = STATUS_LABEL[def.status] ?? def.status;
    const effects = (def.effects ?? []).map((effect) => `<li>${esc(effect.text)}</li>`).join('');
    const meta = [
      def.once ? 'One time' : 'Repeatable',
      def.durationDays > 0 ? `Lasts ${formatDays(def.durationDays)}` : 'Instant',
      def.cooldownDays > 0 ? `Cooldown ${formatDays(def.cooldownDays)}` : null,
      def.triggeredCount > 0 ? `Fired ${def.triggeredCount}×` : 'Not fired yet',
    ].filter(Boolean);
    return `
      <article class="ev-card ev-status-${esc(def.status)}" data-event="${esc(def.id)}" data-category="${esc(def.category)}">
        <header class="ev-card-head">
          <div class="ev-title">
            <h3>${esc(def.name)}</h3>
            <span class="ev-target">${esc(def.target?.label ?? '')}</span>
          </div>
          <span class="ev-status ev-status-${esc(def.status)}">${esc(statusLabel)}</span>
        </header>
        <p class="ev-summary">${esc(def.summary)}</p>
        <div class="ev-blocks">
          <div class="ev-block ev-trigger">
            <span class="ev-label">Trigger</span>
            <p>${esc(def.triggerText)}</p>
          </div>
          <div class="ev-block ev-effect">
            <span class="ev-label">What happens</span>
            <ul>${effects}</ul>
          </div>
        </div>
        <footer class="ev-foot">
          <span class="ev-pill">${esc(def.categoryName)}</span>
          ${meta.map((item) => `<span>${esc(item)}</span>`).join('')}
          <span class="ev-state-text">${esc(def.statusText)}</span>
        </footer>
        ${def.notes ? `<p class="ev-notes"><b>Note</b> ${esc(def.notes)}</p>` : ''}
      </article>`;
  }
}
