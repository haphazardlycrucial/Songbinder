/**
 * Songbook — the ledger: every song the vale knows on the left, the entry on
 * the right, and the ten-slot bar along the bottom.
 *
 * It is the only place the loadout changes. Click a slot to arm it and then a
 * song to fill it (or the other way round), so on the keyboard the bar is always
 * 1–9 and 0 no matter what is on it. The book pauses the vale like the
 * character sheet does, so nothing has to be reasoned about mid-pull.
 *
 * Like the rest of the UI it owns no rules: SongData says what a song does,
 * resolveSong folds in the bard's stats, Loadout says where it sits.
 */
import { CONFIG } from '../core/Config.js';
import { SONGS, SONG_BY_ID, resolveSong } from '../systems/SongData.js';
import { ROLE_WORDS, sigilSvg } from './Sigils.js';

/** A one-line summary of what the song does, from the resolved numbers. */
function effectLine(resolved, def) {
  if (resolved.thorns) {
    return `${Math.round(resolved.thorns.base)} arcane back on any foe that hits you`;
  }
  if (resolved.dot) {
    return `${Math.round(resolved.dot.base)} arcane every ${resolved.dot.interval} s · ${resolved.dot.ticks} ticks`;
  }
  if (resolved.bow) {
    return `${Math.round(resolved.bow.base)} arcane arrow every ${resolved.bow.interval} s`;
  }
  if (resolved.pacify) {
    return `calms: aggro ×${resolved.pacify.aggroMult.toFixed(2)} · speed ×${resolved.pacify.speedMult.toFixed(2)}`;
  }
  if (resolved.enemySpeedMult < 1) return `foes move ×${resolved.enemySpeedMult.toFixed(2)}`;
  if (resolved.moveSpeedMult !== 1) return `you move ×${resolved.moveSpeedMult.toFixed(2)}`;
  return 'a song of the vale';
}

/** Where it reaches: an aura around the bard, one target, or herself. */
function reachLine(def, resolved) {
  if (def.targeted) return `${def.range} paces · one target`;
  if (resolved.radius > 0) return `${Math.round(resolved.radius)} paces around you`;
  return 'on yourself';
}

export class Songbook {
  constructor(container, game) {
    this.game = game;
    this.isOpen = false;
    this.armedSlot = null;
    this.armedSong = null;
    this.selectedSong = SONGS[0]?.id ?? null;

    const root = document.createElement('div');
    root.className = 'book is-hidden';
    root.innerHTML = `
      <div class="book-panel" role="dialog" aria-label="Songbook">
        <div class="book-head">
          <div>
            <h1>The Songbook</h1>
            <p class="book-sub">ten at the belt · five in the air</p>
          </div>
          <div class="book-known-wrap"><b class="book-known">0</b><span>songs known</span></div>
        </div>
        <p class="book-hint" data-hint></p>
        <div class="book-cols">
          <section class="book-col">
            <h2>Songs</h2>
            <div class="book-list"></div>
          </section>
          <section class="book-col book-entry">
            <h2>Entry</h2>
            <div class="book-detail"></div>
          </section>
        </div>
        <section class="book-bar">
          <h2>The song bar <span>click a slot, then a song</span></h2>
          <div class="book-slots"></div>
          <p class="book-aside">
            Ten at the belt does not mean ten at once. A song plays for
            <b>${CONFIG.songs.duration} s</b> and takes <b>${CONFIG.songs.castTime} s</b> to sing,
            so five is the most that can overlap — the belt is for the song you need next, not another twist.
          </p>
        </section>
        <div class="book-actions">
          <button class="btn primary" type="button" data-action="close">Back</button>
        </div>
      </div>
    `;
    container.appendChild(root);

    this.root = root;
    this.listEl = root.querySelector('.book-list');
    this.slotsEl = root.querySelector('.book-slots');
    this.detailEl = root.querySelector('.book-detail');
    this.hintEl = root.querySelector('[data-hint]');
    this.knownEl = root.querySelector('.book-known');

    root.addEventListener('click', (event) => this.onClick(event));
  }

  get loadout() {
    return this.game.loadout;
  }

  get player() {
    return this.game.player;
  }

  /* ---- Actions --------------------------------------------------------- */
  onClick(event) {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'close') {
      this.game.closeSongbook();
      return;
    }
    if (action === 'remove') {
      const slot = this.selectedSong ? this.loadout.slotOf(this.selectedSong) : -1;
      if (slot >= 0) this.loadout.unequip(slot);
      this.armedSlot = null;
      this.armedSong = null;
      this.render();
      return;
    }

    const slotBtn = event.target.closest('[data-slot]');
    if (slotBtn) {
      this.pickSlot(Number(slotBtn.dataset.slot));
      return;
    }

    const songBtn = event.target.closest('[data-song]');
    if (songBtn) this.pickSong(songBtn.dataset.song);
  }

  pickSlot(index) {
    // A song is waiting for a home: this is the home.
    if (this.armedSong) {
      this.loadout.equip(this.armedSong, index);
      this.selectedSong = this.armedSong;
      this.armedSong = null;
      this.armedSlot = null;
      this.render();
      return;
    }
    this.armedSlot = this.armedSlot === index ? null : index;
    const def = this.loadout.songAt(index);
    if (def) this.selectedSong = def.id;
    this.render();
  }

  pickSong(songId) {
    // A slot is waiting for a song: this is the song.
    if (this.armedSlot != null) {
      this.loadout.equip(songId, this.armedSlot);
      this.armedSlot = null;
      this.armedSong = null;
      this.selectedSong = songId;
      this.render();
      return;
    }
    this.armedSong = this.armedSong === songId ? null : songId;
    this.selectedSong = songId;
    this.render();
  }

  /* ---- Render ---------------------------------------------------------- */
  render() {
    this.knownEl.textContent = String(SONGS.length);
    this.renderHint();
    this.renderList();
    this.renderSlots();
    this.renderDetail();
  }

  renderHint() {
    let text;
    if (this.armedSlot != null) {
      text = `Slot ${this.loadout.keyLabel(this.armedSlot)} is armed — pick the song that goes in it.`;
    } else if (this.armedSong) {
      const def = SONG_BY_ID.get(this.armedSong);
      text = `${def ? def.name : 'That song'} is in hand — pick the slot it goes on.`;
    } else {
      text = 'Pick a slot on the bar, then the song you want in it. Keys stay with the slot.';
    }
    this.hintEl.textContent = text;
  }

  renderList() {
    this.listEl.innerHTML = SONGS.map((def) => {
      const slot = this.loadout.slotOf(def.id);
      const classes = ['book-song'];
      if (slot >= 0) classes.push('is-equipped');
      if (def.id === this.armedSong) classes.push('is-armed');
      if (def.id === this.selectedSong) classes.push('is-selected');
      return `
        <button class="${classes.join(' ')}" type="button" data-song="${def.id}"
          style="--song-color:${def.color}">
          <span class="bs-sigil">${sigilSvg(def.role)}</span>
          <span class="bs-text">
            <span class="bs-name">${def.name}</span>
            <span class="bs-meta">${ROLE_WORDS[def.role] ?? def.role} · ${def.duration} s</span>
          </span>
          <span class="bs-slot">${slot >= 0 ? this.loadout.keyLabel(slot) : ''}</span>
        </button>`;
    }).join('');
  }

  renderSlots() {
    this.slotsEl.innerHTML = this.loadout
      .snapshot()
      .map((slot) => {
        const def = slot.def;
        const classes = ['book-slot'];
        if (!def) classes.push('is-empty');
        if (slot.index === this.armedSlot) classes.push('is-armed');
        return `
          <button class="${classes.join(' ')}" type="button" data-slot="${slot.index}"
            ${def ? `style="--song-color:${def.color}"` : ''}
            title="${def ? def.name : 'Empty slot'}">
            <span class="bsl-key">${slot.keyLabel}</span>
            <span class="bsl-icon">${def ? sigilSvg(def.role) : '+'}</span>
            <span class="bsl-name">${def ? def.name : 'empty'}</span>
          </button>`;
      })
      .join('');
  }

  renderDetail() {
    const def = this.selectedSong ? SONG_BY_ID.get(this.selectedSong) : null;
    if (!def) {
      this.detailEl.innerHTML = '<p class="bd-empty">Pick a song to read its entry.</p>';
      return;
    }
    const resolved = resolveSong(def, this.player.songStats);
    const slot = this.loadout.slotOf(def.id);
    this.detailEl.innerHTML = `
      <div class="bd-head" style="--song-color:${def.color}">
        <span class="bd-sigil">${sigilSvg(def.role)}</span>
        <div>
          <h3>${def.name}</h3>
          <p>${ROLE_WORDS[def.role] ?? def.role}</p>
        </div>
      </div>
      <p class="bd-hint">${def.hint}</p>
      <dl class="bd-stats">
        <div><dt>Cast</dt><dd>${resolved.castTime.toFixed(2)} s</dd></div>
        <div><dt>Lasts</dt><dd>${resolved.duration.toFixed(1)} s</dd></div>
        <div><dt>Reach</dt><dd>${reachLine(def, resolved)}</dd></div>
        <div><dt>Effect</dt><dd>${effectLine(resolved, def)}</dd></div>
      </dl>
      <p class="bd-place">${
        slot >= 0
          ? `On the bar at <b>${this.loadout.keyLabel(slot)}</b>.`
          : 'Not on the bar — carry it on a slot to sing it.'
      }</p>
      ${
        slot >= 0
          ? '<button class="btn" type="button" data-action="remove">Take it off the bar</button>'
          : ''
      }
    `;
  }

  /* ---- Visibility ------------------------------------------------------ */
  show() {
    this.isOpen = true;
    this.armedSlot = null;
    this.armedSong = null;
    this.render();
    this.root.classList.remove('is-hidden');
  }

  hide() {
    this.isOpen = false;
    this.armedSlot = null;
    this.armedSong = null;
    this.root.classList.add('is-hidden');
  }
}
