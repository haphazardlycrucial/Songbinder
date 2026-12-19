/**
 * Sigils — the hand-drawn role icons, shared by the song bar and the songbook.
 * Inline SVG so the game stays asset-free.
 */

const SIGILS = {
  speed: '<path d="M4 12 L9 4 L14 12"/><path d="M4 17 L9 9 L14 17" opacity=".45"/>',
  slow: '<path d="M3 8 q3 3 6 0 t6 0"/><path d="M3 13 q3 3 6 0 t6 0" opacity=".5"/>',
  pacify:
    '<path d="M13.5 4 a6.5 6.5 0 1 0 0 12 a5 5 0 1 1 0 -12"/><circle cx="15.4" cy="5.6" r=".9"/>',
  damage: '<path d="M4 15 L15 4"/><path d="M10 4 L15 4 L15 9"/><path d="M4 9 L4 15 L10 15" opacity=".45"/>',
  ranged: '<path d="M5 3c6 2 6 11 0 13"/><path d="M5 3v13" opacity=".45"/><path d="M3 9.5h11"/><path d="M11 7.5l3 2-3 2"/>',
  thorns:
    '<circle cx="9.5" cy="9.5" r="5.1"/><path d="M9.5 1.1v3.3M15.4 3.6l-2.3 2.3M17.9 9.5h-3.3M15.4 15.4l-2.3-2.3M9.5 17.9v-3.3M3.6 15.4l2.3-2.3M1.1 9.5h3.3M3.6 3.6l2.3 2.3"/>',
};

export const ROLE_WORDS = {
  speed: 'tempo',
  slow: 'slow',
  pacify: 'calm',
  damage: 'damage',
  ranged: 'ranged',
  thorns: 'thorns',
};

export function sigilSvg(role) {
  return `<svg viewBox="0 0 19 19" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIGILS[role] ?? ''}</svg>`;
}
