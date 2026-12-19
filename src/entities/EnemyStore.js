/**
 * EnemyStore — the compact roster saved between sessions.
 *
 * One small record per enemy: position, facing, health and whether it is down.
 * The world itself regenerates from its seed; this is the part that must be
 * remembered. Every call is guarded, so a broken or full store never stops
 * the game.
 */

const KEY = 'songbinder.vale.roster.v1';
const VERSION = 1;

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const EnemyStore = {
  read() {
    const store = storage();
    if (!store) return null;
    try {
      const raw = store.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.v !== VERSION || !Array.isArray(data.e)) return null;
      return data.e;
    } catch {
      return null;
    }
  },

  write(list) {
    const store = storage();
    if (!store) return false;
    try {
      store.setItem(KEY, JSON.stringify({ v: VERSION, e: list }));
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
