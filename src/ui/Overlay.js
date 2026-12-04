/**
 * Overlay — the full-screen screens: boot, songbook/help, pause and downed.
 * Builds markup once and toggles which screen is visible.
 */
const CONTROLS = [
  ['Mouse', 'Free cursor — hover a foe to read it'],
  ['Click L / R', 'Select that enemy; empty ground clears'],
  ['Right-drag', 'Turn her — the camera follows her back'],
  ['Left-drag', 'Orbit the camera around her'],
  ['Wheel', 'Zoom — shoulder to battlefield'],
  ['W A S D', 'Move'],
  ['Numpad 8 5 4 6', 'Move — 8 forward, 5 back, 4 / 6 strafe'],
  ['/', 'Autorun — press / again, or forward / back, to stop'],
  ['Q / Tab', 'Target the nearest foe, or cycle through them'],
  ['Space', 'Hop'],
  ['1 – 9, 0', 'Sing the song on that bar slot'],
  ['Click a song tile', 'Sing it — click it again mid-cast to cancel'],
  ['Same key', 'Cancel that song mid-cast'],
  ['Shift + key', 'Release a song that is playing'],
  ['X', 'Release every song'],
  ['C', 'Character sheet — attributes, derived stats and tooltips'],
  ['H', 'Songbook and help'],
  ['P / Esc', 'Pause'],
  ['M', 'Mute the music'],
  ['L', 'Light or douse the lantern you carry'],
  ['Shift + L', 'Try the next lantern type'],
  ['Click a camp lantern', 'Light or douse it'],
];

export class Overlay {
  constructor(container, game) {
    this.game = game;
    this.current = null;

    const root = document.createElement('div');
    root.className = 'overlay';
    root.innerHTML = `
      <div class="screen is-hidden" data-screen="boot">
        <h1>Song<em>binder</em></h1>
        <p class="subtitle">Vale of the First Song</p>
        <p>
          Five songs, three mobs, one dark hole in the hill. Calm the brute before it wakes,
          drag the skitterling to a crawl, and pull it out into the light.
        </p>
        <p class="dim">
          Ten attribute points are yours. Open <b>Attributes</b> now, or press <b>C</b> in the vale.
        </p>
        <div class="actions">
          <button class="btn primary" data-action="enter">Enter the vale</button>
          <button class="btn" data-action="attributes">Attributes</button>
          <button class="btn" data-action="help">Read the songbook</button>
        </div>
        <p class="footnote">
          WASD or the numpad to move · drag to look · click a foe to target · 1 – 9 and 0 or a song tile to sing ·
          L for your lantern · H for the songbook.
          Everything here is generated in your browser: no downloads, no accounts, no servers.
        </p>
      </div>

      <div class="screen is-hidden" data-screen="pause">
        <h1>Paused</h1>
        <p class="subtitle">Vale of the First Song</p>
        <p>The valley holds its breath. Take your time.</p>
        <h2>Controls</h2>
        <div class="cols">
          ${CONTROLS.map(([k, v]) => `<div class="row"><span>${k}</span><span>${v}</span></div>`).join('')}
        </div>
        <div class="actions">
          <button class="btn primary" data-action="resume">Resume</button>
          <button class="btn" data-action="attributes">Attributes</button>
          <button class="btn" data-action="help">Songbook</button>
          <button class="btn" data-action="restart">Restart</button>
        </div>
        <p class="footnote">
          Progress is not saved: this is a single-session prototype.
          Everything you see is generated in the browser — no downloads, no servers.
        </p>
      </div>

      <div class="screen is-hidden" data-screen="downed">
        <h1>The music stops</h1>
        <p class="subtitle">You are downed</p>
        <p class="dim">The vale will carry you back to the shrine in a moment.</p>
      </div>
    `;
    container.appendChild(root);

    this.root = root;
    this.screens = new Map();
    for (const el of root.querySelectorAll('.screen')) {
      this.screens.set(el.dataset.screen, el);
    }

    root.addEventListener('click', (e) => {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (!action) return;
      if (action === 'resume') this.game.resume();
      else if (action === 'restart') this.game.restart();
      else if (action === 'enter') this.game.enter();
      else if (action === 'help') this.game.showSongbook();
      else if (action === 'back') this.back();
      else if (action === 'attributes') this.game.showCharacter();
    });
  }

  show(name) {
    this.current = name;
    for (const [key, el] of this.screens) {
      el.classList.toggle('is-hidden', key !== name);
    }
    this.root.classList.toggle('is-open', !!name);
  }

  hide() {
    this.show(null);
  }

  get isOpen() {
    return !!this.current;
  }
}
