/**
 * Loadout — the bard's belt of songs.
 *
 * Ten slots, keyed 1–9 and 0, are what she carries into the vale. Only five can
 * ever be in the air at once (14 s of song for every 2.8 s of singing), so the
 * belt is where the situational choices live: a verse for after the fight, a
 * poison for this mob, a lullaby for the next pull — without stopping to open
 * the book and rearrange mid-pull.
 *
 * Keys belong to slots, never to songs, so rearranging the bar never moves a
 * key out from under your fingers. The songbook is the only writer; the HUD and
 * the Game only read. `restore` is for systems/Save.js: the belt is part of the
 * character, so a reload puts the songs back on the same keys.
 */
import { CONFIG } from '../core/Config.js';
import { SONGS, SONG_BY_ID } from './SongData.js';

const label = (code) => (code.startsWith('Digit') ? code.slice(5) : code);

export class Loadout {
  constructor() {
    this.keys = [...CONFIG.controls.songSlots];
    this.slots = new Array(this.keys.length).fill(null);
    // Start with every song the vale knows, in book order.
    SONGS.slice(0, this.slots.length).forEach((song, i) => {
      this.slots[i] = song.id;
    });
    // Bumped on every change so the HUD knows to rebuild its tiles.
    this.version = 0;
  }

  get size() {
    return this.slots.length;
  }

  keyFor(index) {
    return this.keys[index];
  }

  keyLabel(index) {
    return label(this.keys[index] ?? '');
  }

  songAt(index) {
    const id = this.slots[index];
    return id ? (SONG_BY_ID.get(id) ?? null) : null;
  }

  /** The slot a song sits on, or -1. */
  slotOf(songId) {
    return this.slots.indexOf(songId);
  }

  /**
   * Put a song on a slot. A song already on the belt moves rather than
   * duplicating: if it lands on an occupied slot, the two swap.
   */
  equip(songId, index) {
    if (!SONG_BY_ID.has(songId) || index < 0 || index >= this.slots.length) return false;
    if (this.slots[index] === songId) return false;
    const from = this.slots.indexOf(songId);
    if (from >= 0) this.slots[from] = this.slots[index];
    this.slots[index] = songId;
    this.version++;
    return true;
  }

  unequip(index) {
    if (!this.slots[index]) return false;
    this.slots[index] = null;
    this.version++;
    return true;
  }

  /** Put a saved belt back, ignoring ids this build no longer knows. */
  restore(slots) {
    if (!Array.isArray(slots)) return false;
    let changed = false;
    const seen = new Set();
    for (let i = 0; i < this.slots.length; i++) {
      const id = slots[i];
      const valid = id && SONG_BY_ID.has(id) && !seen.has(id) ? id : null;
      if (valid) seen.add(valid);
      if (this.slots[i] !== valid) {
        this.slots[i] = valid;
        changed = true;
      }
    }
    if (changed) this.version++;
    return changed;
  }

  snapshot() {
    return this.slots.map((id, index) => ({
      index,
      key: this.keys[index],
      keyLabel: this.keyLabel(index),
      def: id ? (SONG_BY_ID.get(id) ?? null) : null,
    }));
  }
}
