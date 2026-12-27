import { h } from './dom';
import { play } from './sound';

/** A window over the game. Closes with its button, Escape or a click outside. */
export function modal(title: string, body: any, o: { wide?: boolean; onClose?: () => void; foot?: any } = {}) {
  const back = document.activeElement as HTMLElement | null;
  const close = () => { if (!cover.isConnected) return; cover.remove(); removeEventListener('keydown', key); o.onClose?.(); back?.focus?.(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && cover === [...document.querySelectorAll('.modal')].at(-1)) close(); };
  const x = h('button.close', { 'aria-label': 'Close', onclick: () => { play.tap(); close(); } }, '×');
  const box = h('div.window', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, class: o.wide ? 'wide' : '' }, h('header', null, h('h2', null, title), x), h('div.window-body', null, body), o.foot ? h('footer', null, o.foot) : null);
  const cover = h('div.cover.modal', { onclick: (e: MouseEvent) => { if (e.target === cover) close(); } }, box);
  document.querySelector('#app')!.append(cover);
  addEventListener('keydown', key);
  x.focus();
  return { close, box, cover };
}

/** Tab buttons over a body that is drawn when its tab is opened. */
export function tabs(list: [string, () => any][], first = 0) {
  const body = h('div.tab-body'), bar = h('div.tabs', { role: 'tablist' });
  const go = (i: number) => {
    [...bar.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', `${k === i}`); });
    body.replaceChildren(...[list[i][1]()].flat().filter(Boolean));
    body.scrollTop = 0;
  };
  list.forEach(([name], i) => bar.append(h('button', { role: 'tab', onclick: () => { play.tap(); go(i); } }, name)));
  go(first);
  return h('div.tabbed', null, bar, body);
}
