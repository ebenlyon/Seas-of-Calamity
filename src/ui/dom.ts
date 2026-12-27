type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, any>;

type Name<T extends string> = T extends `${infer K}.${string}` ? K : T;
type El<T extends string> = Name<T> extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[Name<T>] : HTMLElement;

/** Tiny element builder: h('button.big', { onclick }, 'Go') */
export function h<T extends string>(tag: T, props?: Props | null, ...kids: Child[]): El<T> {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div') as any;
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, String(b));
    else if (k.startsWith('on')) el[k] = v;
    else if (k === 'html') el.innerHTML = v; // only ever called with our own icon markup
    else if (k === 'class') el.className += ` ${v}`;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}
function add(el: Node, kids: Child[]) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const fill = (el: Element, ...kids: Child[]) => { el.replaceChildren(); add(el, kids); return el; };
export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export const store = {
  get<T>(k: string, or: T): T { try { const v = localStorage.getItem(`soc.${k}`); return v === null ? or : JSON.parse(v); } catch { return or; } },
  set(k: string, v: unknown) { try { localStorage.setItem(`soc.${k}`, JSON.stringify(v)); } catch { /* private mode: play on without saving */ } },
  drop(k: string) { try { localStorage.removeItem(`soc.${k}`); } catch { /* same */ } },
};
