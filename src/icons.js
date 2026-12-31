// One set of icons, drawn on a grid of 24 with one line width.
const D = {
  play: '<path d="M8 5.2v13.6L19 12z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/>',
  again: '<path d="M19 12a7 7 0 1 1-2.3-5.2M19.5 3.5v4.2h-4.2"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  find: '<circle cx="10.8" cy="10.8" r="5.8"/><path d="m15.2 15.2 4.6 4.6"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  whole: '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>',
  loud: '<path d="M4.5 9.7v4.6h3.2L12 18V6L7.7 9.7zM15.3 9.2a4 4 0 0 1 0 5.6M17.8 6.7a7.5 7.5 0 0 1 0 10.6"/>',
  mute: '<path d="M4.5 9.7v4.6h3.2L12 18V6L7.7 9.7zM15.5 9.8l4.4 4.4M19.9 9.8l-4.4 4.4"/>',
  lines: '<path d="M8.6 20.5 12 3.5l3.4 17M6 8h12M7 8v2M17 8v2M9.7 15l4.9-3.2M14.4 15 9.5 11.8M9.2 17.6h5.6"/>',
  station: '<path d="M4 20.5h16M5.5 20.5c1.6-3.4 1.9-6.6 1.3-10h6.4c-.6 3.4-.3 6.6 1.3 10M16.5 20.5v-6h3v6M8 7.2c-.2-2.4 2.6-1.6 2.6-3.7"/>',
  heat: '<circle cx="12" cy="12" r="3.9"/><path d="M12 3.2v2.2M12 18.6v2.2M3.2 12h2.2M18.6 12h2.2M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5"/>',
  storm: '<circle cx="12" cy="12" r="2.6"/><path d="M14.8 6.2C9.4 3.8 4.9 7.6 5.6 12.6M9.2 17.8c5.4 2.4 9.9-1.4 9.2-6.4M18.7 4.5c-1.1-.4-2.4-.2-3.9 1.7M5.3 19.5c1.1.4 2.4.2 3.9-1.7"/>',
  repair: '<path d="M14.6 6.3a4.4 4.4 0 0 0-5.5 5.7l-5 5a1.9 1.9 0 0 0 2.8 2.8l5-5a4.4 4.4 0 0 0 5.7-5.5l-2.7 2.6-2.4-.5-.5-2.4z"/>',
  day: '<path d="M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4"/>',
  hand: '<path d="M8 12V6.2a1.5 1.5 0 0 1 3 0V11M11 10.5V4.8a1.5 1.5 0 0 1 3 0v5.7M14 11V6.4a1.5 1.5 0 0 1 3 0v7.4c0 4-2.2 6.7-5.6 6.7-2.7 0-4-1.2-5.3-3.5L4.3 13.4a1.5 1.5 0 0 1 2.5-1.6L8 13.5"/>',
  wind: '<path d="M3.5 9.5h10.8a2.7 2.7 0 1 0-2.6-3.5M3.5 13h14.2a2.6 2.6 0 1 1-2.5 3.3M3.5 16.5h6.8a2.1 2.1 0 1 1-2 2.7"/>',
  guard: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6zM9 12l2.2 2.2L15.2 10"/>',
  bars: '<path d="M4.5 19.5h15M7 16.5v-5M12 16.5v-10M17 16.5v-7.5"/>',
  check: '<path d="m5.5 12.5 4.3 4.3 8.7-9.3"/>',
};
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D[name]}</svg>`;
/** Puts the icon into every element that names one: <i data-icon="find"> */
export const draw = (box = document) => {
  for (const e of box.querySelectorAll('[data-icon]')) e.innerHTML = icon(e.dataset.icon);
};
