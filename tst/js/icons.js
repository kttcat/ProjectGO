// Line icons for the TST interface: one 24-unit grid, one stroke, drawn in
// currentColor. They replace the emoji labels, which every phone drew in a
// different style and weight.
const P = {
  fist: '<path d="M5 10V7.5a1.7 1.7 0 0 1 3.4 0V10M8.4 9V6.2a1.7 1.7 0 0 1 3.4 0V9M11.8 9V6.6a1.7 1.7 0 0 1 3.4 0V10M15.2 9.4V8a1.7 1.7 0 0 1 3.4 0v5.5c0 4-2.2 6.5-6.6 6.5S5 17.5 5 14v-4l6.5 1.2a1.6 1.6 0 0 1 0 3.2H9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  stand: '<circle cx="12" cy="4.6" r="2.2"/><path d="M12 8v7M8 10.5h8M12 15l-3 6.5M12 15l3 6.5"/>',
  walk: '<circle cx="13" cy="4.2" r="2.1"/><path d="M12.6 8 11 14l3.4 2.8L16 21.5M11 14l-3.2 7M7.5 12.5 9 9.4 12.6 8l2.2 3 3.2 1"/>',
  seat: '<path d="M6 3v10h10v8M6 13v8M6 17h10"/>',
  bowl: '<path d="M3 11h18c0 4.6-3 8-6.5 8h-5C6 19 3 15.600 3 11ZM8 21.500h8M14 8l5.500-5M10.500 8 16 2.500"/>',
  bed: '<path d="M3 5v14M3 15.500h18V19M21 15.500v-2.300c0-2-1.400-3.200-3.400-3.200H10v5.500"/><circle cx="6.500" cy="11.500" r="1.800"/>',
  car: '<path d="M3 16.500v-4l2.200-1L7.400 6.500h8.800l3 5 1.800 1v4H3ZM5.200 11.500h14"/><circle cx="7.500" cy="17" r="2"/><circle cx="16.500" cy="17" r="2"/>',
  bike: '<circle cx="5.500" cy="16" r="3.500"/><circle cx="18.500" cy="16" r="3.500"/><path d="M5.500 16 10 10.500h5.500L18.500 16M10 10.500 13 16h-3M14.500 6.500h2.500l-1.500 4"/>',
  shirt: '<path d="M8.500 3.500 3 6.500l2 4.500 2-.8V20.500h10V10.200l2 .8 2-4.500-5.500-3L12 7ZM12 7v13"/>',
  talk: '<path d="M3.500 4.500h17v11.500H11l-5 4.500V16H3.500ZM7.500 9h9M7.500 12h5.500"/>',
  phone: '<path d="M7 2.500h10v19H7ZM10.500 18.500h3"/>',
  camera: '<path d="M3 7.500h4.500L9 5h6l1.500 2.500H21V19H3Z"/><circle cx="12" cy="13" r="3.600"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.800 8.200-2.300 5.300-5.300 2.300 2.300-5.300Z"/>',
  road: '<path d="M8 3.500 3.500 20.500M16 3.500l4.500 17M12 4v3M12 10.500v3M12 17v3.500"/>',
  menu: '<path d="M4 6.500h16M4 12h16M4 17.500h16"/>',
  close: '<path d="m5.500 5.500 13 13M18.500 5.500l-13 13"/>',
  wing: '<path d="M3 19C4 9 9.500 4 21 3.500c-.5 3.200-2 5-4.500 6 .8 1 .5 2.600-3 3.600.3 1.300-.6 2.700-4 3C8.500 17.500 6 18.500 3 19ZM7 15c2.500-4 5.500-6 9.500-7"/>',
};
export const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
// Icon first, then the words as plain text.
export function label(el, name, text = '') {
  el.innerHTML = icon(name);
  if (text) { const s = document.createElement('span'); s.textContent = text; el.appendChild(s); }
}
