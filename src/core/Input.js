/**
 * Input — single source of truth for keyboard and pointer.
 *
 * The cursor is never captured. Dragging with the left or right button orbits
 * the camera; a click that does not drag is a separate action (targeting), so
 * you can keep the pointer on a mob while still swinging the camera around.
 */
export class Input {
  constructor() {
    this.down = new Set();
    this.justPressed = new Set();
    // Toggled with "/" — Game clears it on a forward or back press, never a strafe.
    this.autorun = false;

    // Look deltas accumulated only while a button is held down.
    this.look = { dx: 0, dy: 0 };
    this.wheelDelta = 0;

    // Cursor in client pixels and in normalised device coordinates.
    this.pointer = { x: 0, y: 0, nx: 0, ny: 0, inside: false };

    this.drag = { active: false, button: -1, moved: 0, startedAt: 0, chorded: false };
    this.clicks = [];

    this.canvas = null;
    this._bound = false;
  }

  attach(canvas) {
    this.canvas = canvas;
    if (this._bound) return;
    this._bound = true;

    const isTypingTarget = (el) =>
      el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

    const updatePointer = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.x = clientX;
      this.pointer.y = clientY;
      this.pointer.nx = rect.width ? ((clientX - rect.left) / rect.width) * 2 - 1 : 0;
      this.pointer.ny = rect.height ? -((clientY - rect.top) / rect.height) * 2 + 1 : 0;
      this.pointer.inside =
        clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    };
    this._updatePointer = updatePointer;

    window.addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target)) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'Slash' || e.code === 'NumpadDivide') {
        e.preventDefault();
        if (!e.repeat) this.autorun = !this.autorun;
      }
      if (!this.down.has(e.code)) this.justPressed.add(e.code);
      this.down.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.down.clear();
      this.endDrag(false);
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Chorded buttons (both at once) make Chromium start its middle-click
    // autoscroll, which drifts the view. Kill the default for every button.
    canvas.addEventListener('auxclick', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button !== 0 && e.button !== 2) return;
      // A second button must not take over or restart a drag already running —
      // and a chord is camera work, never a click to target with.
      if (this.drag.active) {
        this.drag.chorded = true;
        return;
      }
      this.drag.active = true;
      this.drag.button = e.button;
      this.drag.moved = 0;
      this.drag.chorded = false;
      this.drag.startedAt = performance.now();
      canvas.style.cursor = 'grabbing';
      updatePointer(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.drag.active || e.button !== this.drag.button) return;
      const quick = performance.now() - this.drag.startedAt < 600;
      const wasClick = !this.drag.chorded && this.drag.moved < 6 && quick;
      if (wasClick) {
        updatePointer(e.clientX, e.clientY);
        this.clicks.push({
          button: e.button,
          nx: this.pointer.nx,
          ny: this.pointer.ny,
          x: this.pointer.x,
          y: this.pointer.y,
        });
      }
      this.endDrag(true);
    });

    window.addEventListener('mousemove', (e) => {
      updatePointer(e.clientX, e.clientY);
      if (!this.drag.active) return;
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      this.look.dx += dx;
      this.look.dy += dy;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheelDelta += e.deltaY;
      },
      { passive: false }
    );
  }

  endDrag(restoreCursor) {
    this.drag.active = false;
    this.drag.button = -1;
    this.drag.chorded = false;
    if (restoreCursor && this.canvas) this.canvas.style.cursor = '';
  }

  isDown(code) {
    return this.down.has(code);
  }

  anyDown(...codes) {
    return codes.some((c) => this.down.has(c));
  }

  pressed(code) {
    return this.justPressed.has(code);
  }

  anyPressed(...codes) {
    return codes.some((c) => this.justPressed.has(c));
  }

  axis(negatives, positives) {
    let v = 0;
    for (const c of negatives) if (this.down.has(c)) v -= 1;
    for (const c of positives) if (this.down.has(c)) v += 1;
    return v;
  }

  /** Rotation accumulated while a button was held. */
  consumeLookDelta() {
    const out = { dx: this.look.dx, dy: this.look.dy };
    this.look.dx = 0;
    this.look.dy = 0;
    return out;
  }

  consumeWheel() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  /** Clicks that did not turn into a camera drag. */
  consumeClicks() {
    if (!this.clicks.length) return [];
    const out = this.clicks;
    this.clicks = [];
    return out;
  }

  get isDragging() {
    return this.drag.active;
  }

  /** 0 = left, 2 = right, -1 = nothing held. */
  get dragButton() {
    return this.drag.active ? this.drag.button : -1;
  }

  get isRightDragging() {
    return this.drag.active && this.drag.button === 2;
  }

  get isLeftDragging() {
    return this.drag.active && this.drag.button === 0;
  }

  /** Called once per frame, after every system has read input. */
  endFrame() {
    this.justPressed.clear();
    // Anything unclaimed this frame (e.g. while paused) is dropped.
    this.clicks.length = 0;
  }
}
