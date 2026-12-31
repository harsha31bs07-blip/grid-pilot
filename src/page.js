// Small helpers that every part of the page uses.
export const $ = (q) => document.querySelector(q);
export const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
export const cap = (v, a, b) => Math.min(b, Math.max(a, v));
export const phone = matchMedia('(max-width: 760px)');
/** How much of the left the bar and the panel take away from the map, in pixels. A phone has them below. */
export const side = () => (phone.matches ? 0 : parseFloat(getComputedStyle(document.body).getPropertyValue('--side')) || 0);
/** The same for the desk along the bottom. */
export const desk = () => (phone.matches ? 0 : parseFloat(getComputedStyle(document.body).getPropertyValue('--desk')) || 0);
/** Less movement, if the device asks for it and the visitor has not said otherwise. */
export const calm = {
  asked: matchMedia('(prefers-reduced-motion: reduce)'),
  moved: false,
  get matches() {
    return this.asked.matches && !this.moved;
  },
};

/** The one card: a title, a text and whatever else belongs to it. Without a title it goes away. */
export function card(title, text, ...rest) {
  const c = $('#card');
  c.replaceChildren();
  if (!title) return;
  c.append(el('h2', title));
  if (text) c.append(el('p', text));
  c.append(...rest);
  c.classList.remove('new');
  c.getBoundingClientRect();
  c.classList.add('new');
  queueMicrotask(() => {
    const now = document.activeElement;
    if (!now || now === document.body || !now.checkVisibility())
      c.querySelector('button')?.focus({ preventScroll: true });
  }); // a keyboard never loses its place
}
export function row(...buttons) {
  const r = el('div', undefined, 'row');
  for (const [text, go, cls] of buttons) {
    const b = el('button', text, cls);
    b.type = 'button';
    b.onclick = go;
    r.append(b);
  }
  return r;
}
/** The drawing surface on top of the map, cleared and ready. */
export function overlay() {
  const canvas = $('#over'),
    ratio = Math.min(devicePixelRatio, 2),
    W = canvas.clientWidth,
    H = canvas.clientHeight,
    c = canvas.getContext('2d');
  if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
  }
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, W, H);
  return { c, W, H };
}
