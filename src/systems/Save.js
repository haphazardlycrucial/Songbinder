/**
 * Save — the one place the browser's storage is read or written.
 *
 * The save is a single small object: the bard's level and experience, the
 * attribute spread she has bought with it, and the ten-slot song bar. No
 * entities, no world state, no mobs: the vale regenerates from its seed, so
 * only the character needs remembering.
 *
 * Every call is guarded. Private browsing, a full quota or a disabled store
 * must never take the game down — a failed save is a toast, not a crash.
 */

const KEY = 'songbinder.vale.v1';
const VERSION = 1;

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const Save = {
  key: KEY,
  version: VERSION,

  /** The saved character, or null when there is none (or it is unreadable). */
  read() {
    const store = storage();
    if (!store) return null;
    try {
      const raw = store.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.v !== VERSION) return null;
      return data;
    } catch {
      return null;
    }
  },

  /** Write the character. Returns false when the browser refused to store it. */
  write(data) {
    const store = storage();
    if (!store) return false;
    try {
      store.setItem(KEY, JSON.stringify({ ...data, v: VERSION }));
      return true;
    } catch {
      return false;
    }
  },

  clear() {
    const store = storage();
    if (!store) return false;
    try {
      store.removeItem(KEY);
      return true;
    } catch {
      return false;
    }
  },
};
