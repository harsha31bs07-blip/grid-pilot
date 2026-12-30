// The finger on the map: drag it, pinch it, turn the wheel, tap a place.
const cap = (v, a, b) => Math.min(b, Math.max(a, v));
const NEAR = 4,
  FAR = 90;

export class Touch {
  /** free(): may the map be moved now? tap(x, y): a short touch. moved(): the visitor has taken the camera. */
  constructor(canvas, map, { free, tap, moved, before }) {
    Object.assign(this, { canvas, map, free, down: new Map(), slide: null });
    const pane = (e) =>
      map.panes.find((p) => {
        const x = e.clientX / innerWidth,
          y = e.clientY / innerHeight;
        return x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h;
      }) ?? map.panes[0];
    canvas.addEventListener('pointerdown', (e) => {
      if (before(e) || !free() || e.button) return;
      canvas.setPointerCapture(e.pointerId);
      this.slide = null;
      const p = pane(e);
      this.down.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        pane: p,
        land: map.under(e.clientX, e.clientY, p),
        t: performance.now(),
        vx: 0,
        vy: 0,
      });
      if (this.down.size === 2) this.pinch();
    });
    canvas.addEventListener('pointermove', (e) => {
      const f = this.down.get(e.pointerId);
      if (!f) return;
      const now = performance.now(),
        dt = Math.max(8, now - f.t);
      f.vx = (e.clientX - f.x) / dt;
      f.vy = (e.clientY - f.y) / dt;
      f.t = now;
      f.x = e.clientX;
      f.y = e.clientY;
      if (this.down.size === 1 && !f.far && Math.hypot(f.x - f.x0, f.y - f.y0) < 7) return; // still a tap
      f.far = true;
      map.from = null;
      moved();
      if (this.down.size === 1) this.hold(f.x, f.y, f.land, f.pane);
      else if (this.two) {
        const [a, b] = this.down.values(),
          t = this.two;
        map.view.far = cap((t.far * t.wide) / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), NEAR, FAR);
        this.hold((a.x + b.x) / 2, (a.y + b.y) / 2, t.land, t.pane);
      }
    });
    const up = (e, cancelled) => {
      const f = this.down.get(e.pointerId);
      if (!f) return;
      const many = this.down.size > 1;
      this.down.delete(e.pointerId);
      this.two = null;
      if (many) {
        for (const o of this.down.values()) {
          o.land = map.under(o.x, o.y, o.pane);
          o.far = true;
        }
        return;
      }
      if (cancelled) return;
      if (!f.far) return tap(e.clientX, e.clientY, f.pane);
      if (
        performance.now() - f.t < 50 &&
        Math.hypot(f.vx, f.vy) > 0.25 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        this.slide = { x: f.x, y: f.y, vx: f.vx, vy: f.vy, land: f.land, pane: f.pane }; // it slides on
    };
    canvas.addEventListener('pointerup', (e) => up(e, false));
    canvas.addEventListener('pointercancel', (e) => up(e, true));
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!free()) return;
        e.preventDefault();
        const p = pane(e),
          land = map.under(e.clientX, e.clientY, p);
        map.from = null;
        this.slide = null;
        moved();
        map.view.far = cap(map.view.far * Math.exp(cap(e.deltaY, -120, 120) * 0.0022), NEAR, FAR);
        this.hold(e.clientX, e.clientY, land, p);
      },
      { passive: false },
    );
  }
  pinch() {
    const [a, b] = this.down.values();
    a.far = b.far = true;
    this.two = {
      wide: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
      far: this.map.view.far,
      pane: a.pane,
      land: this.map.under((a.x + b.x) / 2, (a.y + b.y) / 2, a.pane),
    };
  }
  /** Moves the map until this piece of land lies under the finger. */
  hold(x, y, land, pane) {
    const { map } = this,
      v = map.view;
    for (let i = 0; i < 2; i++) {
      const [lon, lat] = map.under(x, y, pane);
      v.x += land[0] - lon;
      v.y += land[1] - lat;
    }
    v.x = cap(v.x, 66, 98);
    v.y = cap(v.y, 6, 37);
  }
  /** After a quick finger the map slides on and slows down. */
  tick(dt) {
    const s = this.slide;
    if (!s) return;
    s.x += s.vx * dt * 1000;
    s.y += s.vy * dt * 1000;
    const slower = Math.exp(-dt / 0.28);
    s.vx *= slower;
    s.vy *= slower;
    this.map.from = null;
    this.hold(s.x, s.y, s.land, s.pane);
    if (Math.hypot(s.vx, s.vy) < 0.02) this.slide = null;
  }
  stop() {
    this.slide = null;
    this.down.clear();
    this.two = null;
  }
}
