// Page used by scripts/export.mjs: lays out every card at print size and
// turns every model into a .glb file on request.
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '../src/ui/style.css';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { CARDS, FACTION_IDS, FACTIONS, ORDER_NAMES, ORDER_TEXT, RELICS, UNITS, unitsOf } from '../src/engine/data';
import type { OrderKind } from '../src/engine/types';
import { pending, setSharpness } from '../src/ui/art';
import { cardView, relicView, tint, unitView } from '../src/ui/cards';
import { h } from '../src/ui/dom';
import { icon } from '../src/ui/icons';
import { CREATURES } from '../src/view/creatures';
import { BUILDINGS, LEADERS, RELIC_ART, TILE } from '../src/view/props';
import type { Sculpt } from '../src/view/sculpt';

setSharpness(3);
const host = document.querySelector('#cards')!;
const add = (file: string, el: HTMLElement) => { el.dataset.file = file; host.append(el); };
for (const c of Object.values(CARDS)) add(`shop/${c.faction}/${c.id}`, cardView(c.id));
for (const f of FACTION_IDS) for (const u of unitsOf(f)) if (!u.shop) add(`units/${f}/${u.step}-${u.id}`, unitView(u.id));
for (const r of Object.keys(RELICS)) add(`relics/${r}`, relicView(r));
for (const k of Object.keys(ORDER_NAMES) as OrderKind[]) add(`orders/${k}`, h('div.card.big', null, icon(k), h('h2', null, ORDER_NAMES[k]), h('p', null, ORDER_TEXT[k])));
for (const f of FACTION_IDS) add(`backs/${f}`, h('div.card.big', { style: { ...tint(f), 'border-color': FACTIONS[f].color } }, icon('back'), h('h2', null, FACTIONS[f].name)));

const models: Record<string, () => Sculpt> = {};
for (const id of Object.keys(CREATURES)) models[`creatures/${UNITS[id].faction}/${id}`] = CREATURES[id].make;
for (const f of FACTION_IDS) { models[`leaders/${f}`] = LEADERS[f]; models[`buildings/${f}`] = BUILDINGS[f]; }
for (const r of Object.keys(RELIC_ART)) models[`relics/${r}`] = RELIC_ART[r];
for (const t of Object.keys(TILE)) models[`scenery/${t}`] = () => TILE[t](1);

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 });
async function glb(name: string): Promise<string> {
  let g = models[name]().build();
  // The swim shader's own data means nothing to other programs.
  for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
  g = mergeVertices(g.index ? g.toNonIndexed() : g, 1e-4);
  const from = g.attributes.color, color = new Uint8Array(from.count * 4);
  for (let i = 0; i < from.count; i++) color.set([from.getX(i), from.getY(i), from.getZ(i), 1].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)), i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name.split('/').at(-1)!;
  const bytes = new Uint8Array(await new GLTFExporter().parseAsync(mesh, { binary: true }) as ArrayBuffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
Object.assign(window, { modelNames: Object.keys(models), glb });

await document.fonts.ready;
// Shrink long texts a little at a time until each card fits.
for (const el of host.querySelectorAll<HTMLElement>('.card')) {
  const text = el.querySelector<HTMLElement>('.card-text');
  for (let size = 17; text && size >= 12 && el.scrollHeight > el.clientHeight; size -= 0.5) { text.style.fontSize = `${size}px`; text.style.lineHeight = '1.15'; }
}
const wait = () => { if (pending()) setTimeout(wait, 100); else setTimeout(() => { document.title = 'ready'; }, 300); };
wait();
