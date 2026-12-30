// The first eight seconds: the same evening twice. The blackout runs over the left half, the right half stays lit, then the line between them moves.
import { $, cap } from './page.js';
const LENGTH = 8,
  DARK = 1.2,
  ease = (a, b, t) => {
    const k = cap((t - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };

export class Opening {
  /** goes(x): where the line between the two sides stands, from 0 to 1. done(): the page takes over. */
  constructor({ map, before, happened, saved, people, goes, done, rest }) {
    Object.assign(this, { map, happened, saved, people, goes, done, rest, t: 0, dark: false });
    for (const s of [0, 1]) map.show(s, before.served, before.full, true);
    document.body.dataset.state = 'opening';
    goes(0.5);
    this.skip = () => this.end();
    addEventListener('pointerdown', this.skip);
    addEventListener('keydown', this.skip);
  }
  step(dt) {
    this.t += dt;
    const { t } = this;
    if (!this.dark && t > DARK) {
      this.dark = true;
      this.map.wave(0, 78.2, 25.2, 0.1, 1.5);
      this.map.show(0, this.happened.served, this.happened.full);
      this.map.show(1, this.saved.served, this.saved.full);
    }
    this.goes(0.5 + 0.44 * ease(3.6, 4.7, t) - 0.88 * ease(5.2, 6.6, t) + (this.rest - 0.06) * ease(6.9, LENGTH, t));
    $('#opening .a b').textContent = Math.round(this.people(0) / 1e6);
    $('#opening .b b').textContent = Math.round(this.people(1) / 1e6);
    if (t >= LENGTH) this.end();
  }
  end() {
    removeEventListener('pointerdown', this.skip);
    removeEventListener('keydown', this.skip);
    this.map.show(0, this.happened.served, this.happened.full, true);
    this.map.show(1, this.saved.served, this.saved.full, true);
    this.done();
  }
}
