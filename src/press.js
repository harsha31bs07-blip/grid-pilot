// The two things on this page that should feel like metal: a button that has to be held down, and the switch between you and the AI.
import { feel } from './sound.js';

/** A button that works only after a second under the finger. Sliding off or letting go cancels. The keyboard holds as well; a screen reader's click counts at once. */
export function hold(text, go, cls = 'yes', seconds = 1) {
  const button = document.createElement('button'),
    fill = document.createElement('i'),
    label = document.createElement('span');
  button.type = 'button';
  button.className = `hold ${cls}`;
  label.textContent = text;
  button.append(fill, label);
  let timer = 0,
    keyed = false,
    hint = 0;
  const start = () => {
    if (button.disabled || timer) return;
    clearTimeout(hint);
    label.textContent = text;
    fill.style.transition = 'none';
    fill.style.transform = 'scaleX(0)';
    fill.getBoundingClientRect(); // from empty, every time
    fill.style.transition = `transform ${seconds}s linear`;
    fill.style.transform = 'scaleX(1)';
    button.classList.add('held');
    feel('press');
    timer = setTimeout(
      () => {
        timer = 0;
        button.classList.remove('held');
        if (!button.isConnected || button.disabled) return;
        feel('yes');
        go();
      } /* a button that is gone decides nothing */,
      seconds * 1000,
    );
  };
  const cancel = (short = true) => {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    button.classList.remove('held');
    fill.style.transition = 'transform .18s ease-out';
    fill.style.transform = 'scaleX(0)';
    if (short) {
      label.textContent = 'Keep holding';
      hint = setTimeout(() => {
        label.textContent = text;
      }, 1400);
    }
  };
  button.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    button.setPointerCapture(e.pointerId);
    start();
  });
  button.addEventListener('pointermove', (e) => {
    const r = button.getBoundingClientRect(),
      off = 12;
    if (
      timer &&
      (e.clientX < r.left - off || e.clientX > r.right + off || e.clientY < r.top - off || e.clientY > r.bottom + off)
    )
      cancel(false);
  });
  button.addEventListener('pointerup', () => cancel());
  button.addEventListener('pointercancel', () => cancel(false));
  button.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press opens a menu on phones
  button.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      keyed = true;
      if (!e.repeat) start();
    }
  });
  button.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      keyed = false;
      cancel();
    }
  });
  button.addEventListener('blur', () => {
    keyed = false;
    cancel(false);
  });
  button.addEventListener('click', (e) => {
    if (e.detail === 0 && !keyed && !timer && !button.disabled) {
      feel('yes');
      go();
    }
  });
  return button;
}

/** The switch. It gives way slowly at first and then snaps over. turned(ai) is told when somebody has pulled it. */
export class Lever {
  constructor(node, turned) {
    Object.assign(this, { node, turned, ai: false, knob: node.querySelector('i'), from: null });
    node.addEventListener('pointerdown', (e) => {
      if (node.disabled || e.button) return;
      node.setPointerCapture(e.pointerId);
      this.from = { x: e.clientX, moved: false, done: false };
      node.classList.add('held');
    });
    node.addEventListener('pointermove', (e) => {
      const f = this.from;
      if (!f || f.done) return;
      const far = (e.clientX - f.x) * (this.ai ? -1 : 1),
        way = this.way();
      if (Math.abs(far) > 4) f.moved = true;
      if (far > way * 0.62) {
        f.done = true;
        this.pull(!this.ai);
        return;
      }
      const pulled = far < 0 ? far * 0.12 : far * 0.5; // it resists
      this.at(this.ai ? way - pulled : pulled);
    });
    const release = () => {
      if (!this.from) return;
      const f = this.from;
      this.from = null;
      node.classList.remove('held');
      if (!f.done) this.at();
      this.dragged = f.moved || f.done;
    };
    node.addEventListener('pointerup', release);
    node.addEventListener('pointercancel', () => {
      release();
      this.dragged = false;
    });
    node.addEventListener('click', () => {
      if (this.dragged) {
        this.dragged = false;
        return;
      }
      this.pull(!this.ai);
    }); // a tap and the keyboard
    new ResizeObserver(() => this.from || this.at()).observe(node); // also when it was hidden before
  }
  way() {
    return this.node.clientWidth - this.knob.offsetWidth - 8;
  }
  at(x = this.ai ? this.way() : 0) {
    this.knob.style.transform = `translateX(${x}px)`;
  }
  /** Shows where it stands, without telling anybody. */
  set(ai) {
    this.ai = ai;
    this.node.setAttribute('aria-checked', ai);
    this.node.classList.remove('held');
    this.at();
  }
  pull(ai) {
    this.set(ai);
    feel('snap');
    this.turned(ai);
  }
}
