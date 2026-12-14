// The same small set of line symbols is used in menus, HUD and equipment.
const paths = {
  mountain: '<path d="m1 20 8-15 4 7 3-5 7 13ZM6 12l3 1 2-2m-1 9 3-8"/>',
  flag: '<path d="M4 22V3m0 1c5-4 10 4 17 0v11c-7 4-12-4-17 0"/><path stroke="none" fill="currentColor" d="M5 4h4v3.6H5zm4 4h4v3.7H9zm4-2.8 4 .4v3.7l-4-.3zm4 4L20.5 8v4L17 13zm-12 2 4-.1v2.4H5zm8 1 4 .7v2.4l-4-1z"/>',
  trick: '<path d="m12 2 3.1 6.5 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z"/>',
  loop: '<path d="M11.8 12C9 8 8 6.5 5.8 6.5A5.3 5.3 0 0 0 1 12a5.3 5.3 0 0 0 4.8 5.5c4.5 0 8.2-11 12.4-11A5.3 5.3 0 0 1 23 12a5.3 5.3 0 0 1-4.8 5.5c-2.2 0-3.6-1.8-5.7-4.7"/>',
  right: '<path d="m8 4 8 8-8 8"/>',
  left: '<path d="m16 4-8 8 8 8"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3ZM17 9l5 6m-5 0 5-6"/>',
  settings:
    '<circle cx="12" cy="12" r="3.4"/><path d="m10 2-.7 2.8L7 6.1l-2.7-.7-2.1 3.5 2 2v2.4l-2 2 2.1 3.5L7 18l2.3 1.3.7 2.7h4l.7-2.7L17 18l2.7.8 2.1-3.5-2-2v-2.4l2-2-2.1-3.5-2.7.7-2.3-1.3L14 2Z"/>',
  gear: '<path d="M8.5 3 2 6.5l2 5 3-1.6V21h10V9.9l3 1.6 2-5L15.5 3a3.5 3.5 0 0 1-7 0Z"/>',
  cup: '<path d="M6 3h12v6c0 5-3 7-6 7s-6-2-6-7ZM6 5H2c0 5 1 7 5 7m11-7h4c0 5-1 7-5 7m-5 4v5m-4 0h8"/>',
  award: '<circle cx="12" cy="15" r="7"/><path d="M9 8 5 2H1l6 9m8-3 4-6h4l-6 9m-5 2v4m-1-3 1-1"/>',
  gamepad:
    '<path d="M7 5h10q3 0 4 4c2.8 10 1 13-4 7H7C2 22 .2 19 3 9q1-4 4-4Z"/><path d="M6 10.5h4M8 8.5v4m7-1h.2m2.6-2H18"/>',
  sun: '<circle cx="12" cy="12" r="4.7"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  snow: '<path d="M12 2v20m-3-18 3 3 3-3M9 20l3-3 3 3M3 7l18 10M3 17 21 7M3 11l4-2-1-4m15 6-4-2 1-4M3 13l4 2-1 4m15-6-4 2 1 4"/>',
  dawn: '<path d="M2 16h20M7 13a5 5 0 0 1 10 0m-5-8V2M3 13H1m22 0h-2M4 5l2 2m12 0 2-2M6 20h12"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  close: '<path d="M5 5 19 19M19 5 5 19"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  lock: '<path d="M6 10h12v11H6ZM8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  shuffle:
    '<path d="M3 6h2c6 0 7 12 13 12h3m-4-4 4 4-4 4M3 18h2c2 0 3-1.4 4.6-3.5M14.5 8C16 6.4 16.8 6 19 6h2m-4-4 4 4-4 4"/>',
  brake: '<path d="m4 8 8 8 8-8"/>',
  flip: '<path d="M7 5a8 8 0 1 1-3 8m-1-9 4 1-1 4"/>',
  marker: '<path d="M20 10c0 4-8 12-8 12S4 14 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
}
export const icon = (name) =>
  `<svg viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
export function addIcons() {
  for (const el of document.querySelectorAll('[data-icon]'))
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon))
  for (const el of document.querySelectorAll('.mode')) el.insertAdjacentHTML('beforeend', icon('right'))
}
