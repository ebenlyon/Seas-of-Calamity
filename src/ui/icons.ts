import type { Cost } from '../engine/types';
import { RES, RES_NAMES } from '../engine/data';
import { h } from './dom';

const svg = (body: string, vb = 24) => `<svg viewBox="0 0 ${vb} ${vb}" aria-hidden="true">${body}</svg>`;

export const ICONS: Record<string, string> = {
  seaweed: svg('<path d="M12 22c-1-4 2-5 1-9s-3-4-1-8c1-2 0-3 0-3" fill="none" stroke="#2f9e55" stroke-width="2.4" stroke-linecap="round"/><path d="M12.6 15c3 .5 5.4-1 6.4-4-3-.4-5.6 1-6.4 4zM12 10.500c-3 .3-5.200-1.200-6-4 3-.3 5.300 1.300 6 4zM12.500 19c-3 .4-5.500-.8-6.500-3.500 3-.5 5.600.8 6.500 3.500zM12.300 6.500c2.200.2 4-1 4.700-3-2.300-.2-4 1-4.700 3z" fill="#4fd07c"/>'),
  coral: svg('<path d="M12 22v-8M12 16c-4 0-6-2-6-6M12 14c4 0 6-2.500 6-7M6 10V6M6 11c-2 0-3-1-3-3M12 14V4M18 9c2 0 3-1 3-3M12 9c-1.800 0-2.800-1-2.800-3" fill="none" stroke="#ff7f6e" stroke-width="2.700" stroke-linecap="round"/><g fill="#ffd7c9"><circle cx="6" cy="5" r="1.500"/><circle cx="3" cy="7.500" r="1.400"/><circle cx="12" cy="3.300" r="1.600"/><circle cx="18" cy="6" r="1.500"/><circle cx="21" cy="5.300" r="1.300"/><circle cx="9.200" cy="5.300" r="1.300"/></g>'),
  rock: svg('<path d="M3.500 16 6 8l5-4.500 6.500 2L21 13l-2.500 7H7z" fill="#4a3f4d" stroke="#2a2230"/><path d="m6 8 5 3 6.500-5.500M11 11l-2 9M11 11l10 2" fill="none" stroke="#ff7a2f" stroke-width="1.700"/><circle cx="11" cy="11" r="1.900" fill="#ffc14a"/>'),
  gold: svg('<circle cx="12" cy="12" r="9" fill="#e2a92c"/><circle cx="12" cy="12" r="9" fill="none" stroke="#8a5f10" stroke-width="1.300"/><circle cx="12" cy="12" r="6.300" fill="#ffd65a"/><path d="M8.500 13.500c1.500-4 4.500-4 7-1.500-2.500 2.700-5 3-7 1.500zm7-1.500 2.200-1.800v3.600z" fill="#a87411"/>'),
  authority: svg('<path d="M12 2.500 15 8l6-1.500-2 9H5L3 6.500 9 8z" fill="#ffd65a" stroke="#8a5f10" stroke-width="1"/><rect x="5" y="16.500" width="14" height="4" rx="1" fill="#e2a92c" stroke="#8a5f10" stroke-width="1"/><circle cx="12" cy="11.500" r="1.900" fill="#e0364f"/>'),
  glow: svg('<circle cx="12" cy="12" r="5" fill="#8ffcff"/><g stroke="#8ffcff" stroke-width="2" stroke-linecap="round"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></g>'),
  move: svg('<path d="M2.500 12c3-5 9-6 14-2l4.500-3.500v11L16.500 14c-5 4-11 3-14-2z" fill="currentColor"/><circle cx="7.500" cy="11" r="1.200" fill="#071826"/>'),
  battle: svg('<path d="M4 3c5 2 7 4 8 7 1-3 3-5 8-7-1 4-2 6-4.500 8L21 17l-3 3-6-6-6 6-3-3 5.500-6C6 9 5 7 4 3z" fill="currentColor"/>'),
  recruit: svg('<circle cx="12" cy="13" r="8" fill="currentColor" opacity=".3"/><circle cx="12" cy="13" r="5.500" fill="currentColor"/><circle cx="10" cy="11.500" r="1.600" fill="#071826"/><path d="M12 1.500v5M9.500 4h5" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  attack: svg('<path d="M12 1.500 15.500 13h-7zM7 13.500h10v2.200H7zM10.800 16h2.400v6h-2.400z" fill="#ff8d7e"/>'),
  defense: svg('<path d="M12 2 20 5v7c0 5-3.500 8-8 10-4.500-2-8-5-8-10V5z" fill="#7fc8f0"/><path d="M12 5v14c3-1.600 5-3.800 5-7V6.800z" fill="#4a92c4"/>'),
  hp: svg('<path d="M12 21C5 15.500 2.500 12 2.500 8.500a4.700 4.700 0 0 1 9.500-1 4.700 4.700 0 0 1 9.500 1C21.500 12 19 15.500 12 21z" fill="#ff5a78"/>'),
  relic: svg('<path d="M7 3h10v2l-2 2v3c3 1 4.500 3.500 4.500 6 0 3.500-3 5.500-7.500 5.500S4.500 19.500 4.500 16c0-2.500 1.500-5 4.500-6V7L7 5z" fill="#57c7b8" stroke="#1f5d58"/><path d="M6 15c4 2 8-2 12 0" fill="none" stroke="#eafff9" stroke-width="1.500"/>'),
  card: svg('<rect x="5" y="2.500" width="14" height="19" rx="2" fill="#efe2c0" stroke="#7a6232"/><path d="M12 7c3 3 3 7 0 10-3-3-3-7 0-10z" fill="#7a6232"/>'),
  back: svg('<rect x="4.500" y="2" width="15" height="20" rx="2" fill="#16465e" stroke="#d9b066" stroke-width="1.400"/><path d="M7.500 12c1.500-2 3-2 4.500 0s3 2 4.500 0M7.500 8c1.500-2 3-2 4.500 0s3 2 4.500 0M7.500 16c1.500-2 3-2 4.500 0s3 2 4.500 0" fill="none" stroke="#7fd0d8" stroke-width="1.300"/>'),
  command: svg('<path d="M3 14c3-7 9-9 14-6l-1-4 6 6-7 4 1-3c-4-2-8-1-10 4z" fill="currentColor"/><path d="M4 20c3-2 5-2 8 0s5 2 8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  tide: svg('<path d="M2 17c4 0 6-3 7-6 2-5 7-7 12-4-4 0-6 2-5 5 1 2 3 3 6 3v5H2z" fill="#7fd0f0"/><path d="M2 20.500h20" stroke="#e9fbff" stroke-width="1.800"/>'),
  brace: svg('<path d="M12 2 20 5v7c0 5-3.500 8-8 10-4.500-2-8-5-8-10V5z" fill="#ffd65a"/><path d="M8 9h8M8 13h8" stroke="#5e4308" stroke-width="2.200" stroke-linecap="round"/>'),
  clear: svg('<path d="M4 20 15 9M13 4l7 7-3 3-7-7zM3 21l3-1-2-2z" fill="currentColor" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round"/>'),
  speed: svg('<path d="M13 2 5 13h6l-1.500 9L19 10h-6.500z" fill="#ffe08a"/>'),
  tile: svg('<path d="M12 2 21 7v10l-9 5-9-5V7z" fill="none" stroke="currentColor" stroke-width="2"/>'),
  clock: svg('<circle cx="12" cy="13" r="8.500" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v5l3.500 2M9 2h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  home: svg('<path d="M3 13 12 5l9 8M6 11.500V20h12v-8.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
  top: svg('<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM12 7.500 16 10v4.500L12 17l-4-2.500V10z" fill="none" stroke="currentColor" stroke-width="1.900"/>'),
  side: svg('<path d="M2 6h5v4h4v4h3v4h8" fill="none" stroke="currentColor" stroke-width="2.300"/>'),
  book: svg('<path d="M3 5c3-1.500 6-1.500 9 1 3-2.500 6-2.500 9-1v14c-3-1.500-6-1.500-9 1-3-2.500-6-2.500-9-1zM12 6v14" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round"/>'),
  log: svg('<path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  sound: svg('<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9c1.500 2 1.500 4 0 6M18.500 6.500c3 3.500 3 7.500 0 11" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round"/>'),
  mute: svg('<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="m16 9 5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  menu: svg('<path d="M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.800 2.800M16.200 16.200 19 19M5 19l2.800-2.800M16.200 7.800 19 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  check: svg('<path d="m4 13 5 5L20 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
};

export const icon = (name: string, cls = '') => h('span.ico', { html: ICONS[name] ?? '', class: cls });

/** A price as little icons, read out in words for screen readers. */
export function price(c: Cost, have?: Record<string, number>): HTMLElement {
  const list = RES.filter(r => c[r]);
  if (!list.length) return h('span.price', null, 'Free');
  return h('span.price', { role: 'img', 'aria-label': list.map(r => `${c[r]} ${RES_NAMES[r]}`).join(', ') },
    list.map(r => h('span', { class: have && have[r] < c[r]! ? 'short' : '', title: RES_NAMES[r] }, String(c[r]), icon(r))));
}
