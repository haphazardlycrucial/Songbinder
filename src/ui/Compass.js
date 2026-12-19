/**
 * Compass — the heading strip across the top of the screen.
 *
 * One job: turn a heading and a list of world landmarks into a thin strip of
 * ticks, letters and markers. Bearings come from World, the heading from the
 * camera; everything here is arithmetic and DOM.
 *
 * Degrees run the way the world does: north is -Z, east is +X. The strip holds
 * three copies of the full circle so a heading crossing 0°/360° slides without
 * a visible seam.
 */
import { clamp } from '../core/MathUtils.js';

const TICK_STEP = 5;
const ARC = 168; // degrees of sky the strip shows at once
const FULL = 1080; // three copies of the circle, in degrees of strip

const CARDINALS = new Map([
  [0, 'N'],
  [45, 'NE'],
  [90, 'E'],
  [135, 'SE'],
  [180, 'S'],
  [225, 'SW'],
  [270, 'W'],
  [315, 'NW'],
]);

const mod360 = (deg) => ((deg % 360) + 360) % 360;

/** Shortest signed angle from b to a, in (-180, 180]. */
function deltaDeg(a, b) {
  const d = mod360(a - b);
  return d > 180 ? d - 360 : d;
}

export class Compass {
  constructor(el, world) {
    this.el = el;
    this.landmarks = world.landmarks();

    this.view = document.createElement('div');
    this.view.className = 'compass-view';
    this.strip = document.createElement('div');
    this.strip.className = 'compass-strip';
    this.view.appendChild(this.strip);

    // Markers live outside the mask: a landmark behind you is pinned to the
    // very edge and must stay readable when the ticks have faded out.
    this.marks = document.createElement('div');
    this.marks.className = 'compass-marks';

    this.markers = this.landmarks.map((landmark) => {
      const node = document.createElement('div');
      node.className = `compass-mark kind-${landmark.kind}`;
      node.innerHTML =
        '<i class="cm-arrow"></i><i class="cm-pin"></i><span class="cm-name"></span>';
      this.marks.appendChild(node);
      return { landmark, node, label: node.querySelector('.cm-name'), lastLabel: '', labelW: 120 };
    });

    const line = document.createElement('i');
    line.className = 'compass-line';
    this.needle = document.createElement('i');
    this.needle.className = 'compass-needle';
    el.append(this.view, this.marks, line, this.needle);

    this.ppd = 6;
    this.width = 0;
    this.center = 0;
    this.heading = 0;

    this.resizeObserver = new ResizeObserver(() => this.layout());
    this.resizeObserver.observe(this.view);
    this.layout();
  }

  /** Ticks are rebuilt only when the strip's width — and so its scale — changes. */
  layout() {
    const width = this.view.clientWidth;
    if (!width || width === this.width) return;
    this.viewWidth = width;
    this.width = width;
    this.ppd = clamp(width / ARC, 3, 9);
    this.center = width / 2;

    const frag = document.createDocumentFragment();
    for (let copy = 0; copy < 3; copy++) {
      for (let deg = 0; deg < 360; deg += TICK_STEP) {
        const x = (copy * 360 + deg) * this.ppd;
        const label = CARDINALS.get(deg);
        const tick = document.createElement('i');
        tick.className = label
          ? 'ct tick-card'
          : deg % 45 === 0
            ? 'ct tick-major'
            : 'ct tick-minor';
        tick.style.left = `${x}px`;
        frag.appendChild(tick);
        if (label) {
          const text = document.createElement('b');
          text.className = label.length === 1 ? 'cl cl-card' : 'cl cl-minor';
          text.textContent = label;
          text.style.left = `${x}px`;
          frag.appendChild(text);
        }
      }
    }
    this.strip.style.width = `${FULL * this.ppd}px`;
    this.strip.replaceChildren(frag);
  }

  update(camera, player) {
    // The observer covers window resizes; this catches the first frame and any
    // resize it missed. Reading before this frame's writes keeps it cheap.
    if (this.view.clientWidth !== this.width) this.layout();

    // The camera looks down its own -Z, so columns 8..10 are that axis negated.
    const e = camera.matrixWorld.elements;
    const fx = -e[8];
    const fz = -e[10];
    const heading = mod360((Math.atan2(fx, -fz) * 180) / Math.PI);
    this.heading = heading;

    // Degree d sits at (360 + d) * ppd inside the strip; the middle copy must
    // land on the strip's centre notch.
    this.strip.style.transform = `translate3d(${(this.center - (heading + 360) * this.ppd).toFixed(2)}px, 0, 0)`;

    const limit = this.center - 4;
    const items = [];
    for (const mark of this.markers) {
      const bearing = this.bearingTo(mark.landmark, player);
      const delta = deltaDeg(bearing, heading);
      const offset = delta * this.ppd;
      const edge = Math.abs(offset) > limit;

      mark.node.style.transform = `translate3d(${(this.center + clamp(offset, -limit, limit)).toFixed(2)}px, 0, 0)`;
      mark.node.classList.toggle('is-edge', edge);
      mark.node.classList.toggle('edge-left', delta < 0);

      const label = `${mark.landmark.name} · ${Math.round(this.distanceTo(mark.landmark, player))}`;
      if (label !== mark.lastLabel) {
        mark.lastLabel = label;
        mark.label.textContent = label;
        // Measured once per text change; the strip is laid out even at opacity 0.
        mark.labelW = mark.label.offsetWidth || 120;
      }
      items.push({ mark, delta, offset, width: mark.labelW ?? 120 });
    }

    // The name belongs to the middle of the strip; at the edges only the pin
    // and a small arrow remain. Several landmarks often share the same view,
    // so the labels nearest the centre claim their space first and any label
    // that would overlap one already shown stays hidden, leaving the pins.
    items.sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta));
    const shown = [];
    for (const { mark, delta, offset, width } of items) {
      let opacity = 0;
      if (Math.abs(delta) < 34) {
        const left = offset - width / 2 - 6;
        const right = offset + width / 2 + 6;
        if (!shown.some((s) => left < s.right && right > s.left)) {
          opacity = clamp(1 - Math.abs(delta) / 34, 0, 1);
          shown.push({ left, right });
        }
      }
      mark.label.style.opacity = opacity.toFixed(2);
      mark.label.style.visibility = opacity > 0.02 ? 'visible' : 'hidden';
    }
  }

  bearingTo(landmark, player) {
    const dx = landmark.x - player.position.x;
    const dz = landmark.z - player.position.z;
    return mod360((Math.atan2(dx, -dz) * 180) / Math.PI);
  }

  distanceTo(landmark, player) {
    return Math.hypot(landmark.x - player.position.x, landmark.z - player.position.z);
  }
}
