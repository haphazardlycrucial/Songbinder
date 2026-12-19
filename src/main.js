import './ui/styles.css';
import './ui/sheet.css';
import './ui/songbook.css';
import './ui/ledger.css';
import './ui/events.css';
import { Game } from './core/Game.js';

const container = document.getElementById('app');

try {
  const game = new Game(container);
  game.start();
  // Handy for debugging in the browser console; harmless in production.
  window.__bard = game;
} catch (err) {
  console.error(err);
  container.innerHTML = `
    <div class="fatal">
      <div>
        <h2 style="font-weight:400;letter-spacing:.1em">Songbinder could not start</h2>
        <p>This game needs WebGL. Try a current version of Chrome, Firefox or Edge with hardware acceleration enabled.</p>
        <p style="opacity:.6;font-size:12px">${String(err && err.message ? err.message : err)}</p>
      </div>
    </div>`;
}
