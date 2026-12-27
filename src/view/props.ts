import * as THREE from 'three';
import { Sculpt, lite, type Vec } from './sculpt';
import { CREATURES, anemone, bits, coralTree } from './creatures';

// Everything that isn't a unit: buildings, tile dressing, leaders, relics and
// the little scenes on the cards.

const TAU = Math.PI * 2;
const S = () => new Sculpt();
const around = (n: number, f: (a: number, i: number) => void, off = 0) => { for (let i = 0; i < n; i++) f(off + (i / n) * TAU, i); };
const unit = (id: string) => CREATURES[id].make();

// --------------------------------------------------------------- buildings

function spawningPool(): Sculpt {
  const s = S();
  around(9, (a, i) => s.rock(0.15 + (i % 3) * 0.03, i % 2 ? '#8b7a5e' : '#a3906e', { at: [Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4], scale: [1, 1.1 + (i % 2) * 0.4, 1] }, i + 1));
  s.rod(0.36, 0.34, 0.14, '#2fd0c4', { at: [0, 0.1, 0], glow: 0.5 }, 20);
  for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.28 * Math.sqrt(i / 16); s.ball(0.06, i % 3 ? '#ffc23c' : '#fff0b0', { at: [Math.cos(a) * r, 0.2 + (i % 2) * 0.03, Math.sin(a) * r], glow: 0.75 }, 9); }
  // Mother Ooloth's mouth, whispering over the pool
  s.arm([[-0.38, 0.1, -0.2], [-0.42, 0.5, -0.22], [-0.2, 0.82, -0.1], [0.0, 0.74, 0]], 0.1, 0.05, '#c9861a').ring(0.1, 0.04, '#ff6f61', { at: [0.05, 0.68, 0.02], rot: [1.1, 0.5, 0] });
  around(8, a => s.cone(0.014, 0.07, '#fff', { at: [0.05 + Math.cos(a) * 0.075, 0.655, 0.03 + Math.sin(a) * 0.075], rot: [Math.PI, 0, 0] }, 4));
  s.put(bits.minnow(), [0.22, 0.4, 0.2], 0.3).put(bits.minnow(), [-0.1, 0.46, 0.3], 0.24, [0, 2, 0]);
  return s;
}
function reefAltar(): Sculpt {
  const s = S();
  s.rod(0.46, 0.42, 0.1, '#c9b49a', { at: [0, 0.05, 0] }, 6).rod(0.36, 0.32, 0.1, '#e0cdb2', { at: [0, 0.15, 0] }, 6);
  for (const z of [-1, 1]) { coralTree(s, [-0.04, 0.18, z * 0.27], 0.55, '#ff6f61', z + 3); s.arm([[0, 0.2, z * 0.27], [0, 0.62, z * 0.29], [0, 0.88, z * 0.12], [0, 0.92, 0]], 0.065, 0.05, '#e4574c'); }
  s.ball([0.05, 0.13, 0.13], '#fff0c2', { at: [0, 0.6, 0], glow: 0.4 }, 14).ball([0.03, 0.07, 0.07], '#ff3f6e', { at: [0.035, 0.6, 0], glow: 1.2 }, 12).ball([0.02, 0.06, 0.02], '#1a0610', { at: [0.06, 0.6, 0] }, 8);
  s.box(0.24, 0.12, 0.3, '#f0e2c8', { at: [0, 0.25, 0] });
  coralTree(s, [0.28, 0.1, 0.18], 0.26, '#ffb35c', 6); coralTree(s, [0.26, 0.1, -0.22], 0.22, '#e84f8a', 8);
  return s;
}
function bloodShrine(): Sculpt {
  const s = S();
  s.rock(0.38, '#2c2a35', { at: [0, 0.06, 0], scale: [1.15, 0.5, 1.15] }, 3);
  // Shark jaws standing upright
  for (const [r, y, up] of [[0.34, 0.52, 1], [0.34, 0.52, -1]] as [number, number, number][]) {
    s.ring(r, 0.045, '#efe4d0', { at: [0, y, 0], rot: [0, Math.PI / 2, up > 0 ? 0 : Math.PI] }, Math.PI);
  }
  around(18, (a, i) => { const d = 0.28; s.cone(0.028, 0.12, '#ffffff', { at: [0, 0.52 + Math.sin(a) * d, Math.cos(a) * d], rot: [a > Math.PI ? 0 : Math.PI, 0, 0], scale: [0.7, 1 + (i % 2) * 0.25, 1] }, 4); });
  s.ball([0.08, 0.13, 0.13], '#ff2340', { at: [0, 0.5, 0], glow: 1.5 }, 14);
  s.arm([[0, 0.4, 0], [0.05, 0.25, 0.04], [0.12, 0.1, 0.0], [0.3, 0.12, 0.14]], 0.04, 0.02, '#c5122e', { glow: 0.8 });
  for (const z of [-1, 1]) s.cone(0.07, 0.42, '#3a3745', { at: [-0.12, 0.3, z * 0.42], rot: [z * 0.2, 0, 0.1] }, 5).cone(0.05, 0.28, '#474352', { at: [0.22, 0.22, z * 0.36], rot: [z * 0.3, 0, -0.2] }, 5);
  return s;
}
function lanternBuoy(): Sculpt {
  const s = S();
  s.rock(0.24, '#30304a', { at: [0, 0.05, 0], scale: [1.4, 0.6, 1.4] }, 4);
  for (let i = 0; i < 5; i++) s.ring(0.04, 0.013, '#8d93a8', { at: [0, 0.2 + i * 0.065, 0], rot: [0, i % 2 ? Math.PI / 2 : 0, 0], scale: [0.7, 1.1, 1] });
  s.ball([0.2, 0.15, 0.2], (_x, y) => (Math.abs(y) < 0.04 ? '#e8e4ff' : '#5b42b8'), { at: [0, 0.58, 0] }, 16);
  around(4, a => s.arm([[Math.cos(a) * 0.12, 0.68, Math.sin(a) * 0.12], [Math.cos(a) * 0.14, 0.88, Math.sin(a) * 0.14], [0, 1.04, 0]], 0.016, 0.016, '#3c2f73'));
  s.ball([0.095, 0.12, 0.095], '#8ffcff', { at: [0, 0.83, 0], glow: 2.6 }, 14).cone(0.1, 0.12, '#3c2f73', { at: [0, 1.08, 0] }, 8).ring(0.03, 0.01, '#8d93a8', { at: [0, 1.17, 0] });
  around(5, a => s.arm([[Math.cos(a) * 0.17, 0.5, Math.sin(a) * 0.17], [Math.cos(a) * 0.22, 0.36, Math.sin(a) * 0.22], [Math.cos(a) * 0.16, 0.24, Math.sin(a) * 0.16]], 0.014, 0.005, '#c9b6ff', { sway: 0.025, glow: 0.4 }));
  return s;
}
export const BUILDINGS: Record<string, () => Sculpt> = { tidepool: spawningPool, reef: reefAltar, current: bloodShrine, lantern: lanternBuoy };

// ------------------------------------------------------------ tile dressing

function kelp(seed = 1): Sculpt {
  const s = S();
  for (let i = 0; i < 4; i++) {
    const a = seed + i * 1.7, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09, h = 0.45 + 0.25 * ((i * 3 + seed) % 4) / 3;
    s.arm([[x, 0, z], [x + 0.04, h * 0.4, z + 0.03], [x - 0.03, h * 0.75, z - 0.02], [x + 0.03, h, z]], 0.02, 0.006, '#2f8f4e', { sway: (_x, y) => y * 0.09 }, 8, 5);
    for (let k = 1; k < 5; k++) s.fin([[0, 0], [0.07, 0.05], [0.15, 0.02], [0.07, -0.02]], k % 2 ? '#48b866' : '#3aa057', { at: [x, (k / 5) * h, z], rot: [0, a + k * 2.3, 0.4], sway: (k / 5) * h * 0.09, thick: 0.008 });
  }
  return s;
}
function corals(seed = 1): Sculpt {
  const s = S(), c = ['#f58aa8', '#f7b267', '#b78af0', '#ff7f6e'];
  coralTree(s, [0, 0, 0], 0.32, c[seed % 4], seed);
  s.ball([0.1, 0.07, 0.1], c[(seed + 1) % 4], { at: [0.16, 0.04, 0.08] }, 10);
  s.fin([[0, 0], [0.12, 0.12], [0.1, 0.26], [-0.02, 0.3], [-0.12, 0.22], [-0.1, 0.08]], c[(seed + 2) % 4], { at: [-0.16, 0.0, 0.05], rot: [0, seed, 0], sway: (_x, y) => y * 0.03 });
  return s;
}
function shells(): Sculpt {
  return S().put(bits.starfish('#f29b4b', '#ffe0b0'), [0, 0, 0], 0.22).cone(0.05, 0.13, '#fbe3cf', { at: [0.18, 0.04, 0.1], rot: [0, 0, 1.3] }, 8).ball([0.06, 0.03, 0.05], '#ffd3dd', { at: [-0.14, 0.02, 0.14] }, 8);
}
function vent(): Sculpt {
  const s = S();
  for (const [x, z, h] of [[0, 0, 0.42], [0.14, 0.07, 0.28], [-0.1, 0.11, 0.22]]) s.rod(0.09, 0.045, h, (_x, y) => (y > h * 0.36 ? '#ff7a2f' : '#3a3038'), { at: [x, h / 2, z] }, 7).ball(0.035, '#ffb03a', { at: [x, h, z], glow: 1.8 }, 8);
  s.rock(0.12, '#2f2932', { at: [0.02, 0.02, -0.12] }, 7);
  return s;
}
function glowcaps(seed = 1): Sculpt {
  const s = S();
  for (let i = 0; i < 5; i++) { const a = seed + i * 1.4, r = 0.05 + i * 0.03, h = 0.1 + ((i * 5 + seed) % 4) * 0.05; s.arm([[Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * r * 1.2, h, Math.sin(a) * r * 1.2]], 0.012, 0.01, '#5b6fb8', {}, 3, 5).ball([0.04, 0.022, 0.04], i % 2 ? '#6ff0ff' : '#b28bff', { at: [Math.cos(a) * r * 1.2, h, Math.sin(a) * r * 1.2], glow: 1.4 }, 9); }
  return s;
}
function abyssSpire(seed = 1): Sculpt {
  const s = S();
  s.cone(0.12, 0.7, '#191427', { at: [0, 0.33, 0], rot: [0.08, seed, 0.1] }, 5).cone(0.08, 0.42, '#221b36', { at: [0.13, 0.2, 0.06], rot: [0, 0, -0.25] }, 5);
  for (let i = 0; i < 4; i++) s.ball(0.02, '#ff5fae', { at: [Math.cos(i * 2) * 0.09, 0.14 + i * 0.11, Math.sin(i * 2) * 0.08], glow: 2 }, 6);
  return s;
}
function ruin(): Sculpt {
  const s = S(), st = '#cdbb95', dk = '#a3906b';
  const pillar = (x: number, z: number, h: number, tilt = 0) => {
    s.box(0.17, 0.05, 0.17, dk, { at: [x, 0.03, z] }).rod(0.06, 0.055, h, (_x, y) => (Math.sin(y * 60) > 0.92 ? dk : st), { at: [x, 0.05 + h / 2, z], rot: [0, 0, tilt] }, 9);
    if (!tilt) s.box(0.16, 0.05, 0.16, st, { at: [x, 0.08 + h, z] });
  };
  pillar(-0.42, -0.4, 0.66); pillar(0.02, -0.55, 0.66); pillar(0.5, -0.32, 0.38, 0.05); pillar(-0.56, 0.12, 0.3);
  s.box(0.62, 0.08, 0.17, st, { at: [-0.2, 0.79, -0.47], rot: [0, 0.33, 0] });
  s.rod(0.055, 0.055, 0.42, st, { at: [0.42, 0.06, 0.42], rot: [0, 0.6, Math.PI / 2] }, 9).box(0.14, 0.1, 0.12, dk, { at: [-0.42, 0.05, 0.46], rot: [0.2, 0.5, 0.1] });
  // Drowned goddess' eye set in the lintel
  s.ball([0.05, 0.05, 0.05], '#7ff0ff', { at: [-0.2, 0.79, -0.38], glow: 1.6 }, 10);
  for (let i = 0; i < 4; i++) s.arm([[-0.4 + i * 0.13, 0.76, -0.4 - i * 0.02], [-0.4 + i * 0.13, 0.6 - i * 0.05, -0.38 - i * 0.02]], 0.012, 0.004, '#4aa868', { sway: 0.012 }, 4, 5);
  return s;
}
function cache(): Sculpt {
  const s = S();
  s.box(0.34, 0.16, 0.22, '#7a4b2a', { at: [0, 0.1, 0] });
  s.add(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12, 1, false, 0, Math.PI), '#8d5932', { at: [0, 0.18, 0], rot: [0, 0, Math.PI / 2] });
  for (const x of [-0.12, 0.12]) s.box(0.035, 0.17, 0.235, '#e0b345', { at: [x, 0.1, 0] }).add(new THREE.CylinderGeometry(0.118, 0.118, 0.035, 12, 1, false, 0, Math.PI), '#e0b345', { at: [x, 0.18, 0], rot: [0, 0, Math.PI / 2] });
  s.box(0.06, 0.08, 0.03, '#ffd84a', { at: [0, 0.17, 0.115], glow: 0.6 });
  s.arm([[0.1, 0.0, 0.15], [0.2, 0.1, 0.16], [0.13, 0.24, 0.12], [0.0, 0.3, 0.02]], 0.022, 0.008, '#6f58c9', { sway: 0.01 });
  return s;
}
function livingCoral(seed = 1): Sculpt {
  const s = S(), reds = ['#ff6f61', '#ff8d5c', '#e84f8a', '#ffb35c'];
  around(6, (a, i) => { const r = 0.62 + (i % 2) * 0.1; coralTree(s, [Math.cos(a) * r, 0, Math.sin(a) * r], 0.3 + (i % 3) * 0.07, reds[(i + seed) % 4], i + seed, 0.18); }, seed);
  around(7, (a, i) => s.ball([0.08, 0.05, 0.08], reds[(i + 1) % 4], { at: [Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], glow: 0.15 }, 8), seed + 0.4);
  return s;
}
export const TILE: Record<string, (seed?: number) => Sculpt> = {
  kelp, corals, shells, vent, glowcaps, abyssSpire, ruin, cache, livingCoral,
  anemone: () => anemone(S(), [0, 0, 0], 0.17),
};

// ----------------------------------------------------------------- leaders

function mouth(s: Sculpt, at: Vec, r: number, dir: Vec, lip = '#ff6f7d'): void {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize());
  const e = new THREE.Euler().setFromQuaternion(q), put = (x: number, y: number, z: number): Vec => { const v = new THREE.Vector3(x, y, z).applyQuaternion(q); return [at[0] + v.x, at[1] + v.y, at[2] + v.z]; };
  s.ball([r, r * 0.72, r * 0.3], '#3a0614', { at, rot: [e.x, e.y, e.z] }, 12);
  s.ring(r, r * 0.24, lip, { at: put(0, 0, r * 0.12), rot: [e.x, e.y, e.z], scale: [1, 0.74, 1] });
  for (let i = 0; i < 7; i++) for (const up of [1, -1]) {
    const a = (i / 6 - 0.5) * 2.2, p = put(Math.sin(a) * r * 0.78, up * Math.cos(a) * r * 0.46, r * 0.2);
    s.box(r * 0.15, r * 0.24, r * 0.08, '#fffbe8', { at: p, rot: [e.x, e.y, e.z] });
  }
}
function ooloth(): Sculpt {
  const s = S();
  s.ball([0.95, 1.05, 0.85], (x, y) => (Math.sin(x * 7) * Math.sin(y * 6) > 0.3 ? '#e8a52a' : '#c9801a'), { at: [0, 0.1, 0] }, 26);
  const spots: [number, number, number, number][] = [[0, 0.02, 0.86, 0.34], [-0.52, 0.5, 0.62, 0.2], [0.55, 0.46, 0.6, 0.2], [0.62, -0.3, 0.55, 0.17], [-0.62, -0.28, 0.56, 0.18], [0.05, 0.82, 0.48, 0.17], [-0.1, -0.62, 0.62, 0.16], [0.86, 0.12, 0.2, 0.15], [-0.86, 0.14, 0.24, 0.15]];
  for (const [x, y, z, r] of spots) mouth(s, [x, y + 0.08, z], r, [x * 0.8, y * 0.7, z]);
  for (const [x, y, r] of [[-0.24, 0.52, 0.11], [0.26, 0.55, 0.13], [0, 0.42, 0.07]]) s.ball(r, '#fff6cf', { at: [x, y + 0.1, 0.72] }, 12).ball(r * 0.5, '#2a1404', { at: [x, y + 0.1, 0.72 + r * 0.72] }, 8);
  around(13, (a, i) => s.arm([[Math.cos(a) * 0.6, -0.7, Math.sin(a) * 0.5], [Math.cos(a) * 0.95, -1.05, Math.sin(a) * 0.75], [Math.cos(a) * (1.1 + (i % 3) * 0.1), -1.3 + (i % 2) * 0.25, Math.sin(a) * 0.95]], 0.13, 0.03, i % 2 ? '#e8a52a' : '#b56f12'));
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 1.25 + 0.25 * Math.sin(i * 3); s.put(bits.minnow(), [Math.cos(a) * r, 0.1 + Math.sin(i * 1.7) * 1.0, Math.sin(a) * r * 0.8], 0.24, [0, -a + Math.PI / 2, 0]); }
  return s;
}
function vhalketh(): Sculpt {
  const s = S(), reds = ['#ff6f61', '#e84f8a', '#ff9d5c', '#c93f5f'];
  s.rock(0.78, (x, y) => (Math.sin(x * 9) * Math.cos(y * 11) > 0.4 ? '#d8574f' : '#a83a48'), { at: [0, 0, 0], scale: [0.95, 1.15, 0.85] }, 2);
  s.ball([0.42, 0.2, 0.3], '#8d2c3e', { at: [0, 0.34, 0.5] }, 14);
  for (const x of [-0.27, 0.27]) s.ball([0.17, 0.12, 0.1], '#ffeeb0', { at: [x, 0.2, 0.66], glow: 0.7 }, 12).ball([0.05, 0.1, 0.05], '#2a0612', { at: [x, 0.2, 0.75] }, 8);
  s.ball([0.1, 0.08, 0.06], '#ffeeb0', { at: [0, 0.48, 0.74], glow: 0.7 }, 10).ball([0.03, 0.065, 0.03], '#2a0612', { at: [0, 0.48, 0.79] }, 8);
  s.ball([0.32, 0.09, 0.12], '#3a0a18', { at: [0, -0.3, 0.62] }, 12);
  for (let i = 0; i < 8; i++) s.cone(0.032, 0.15, '#fff1dd', { at: [-0.25 + i * 0.07, -0.25 - (i % 2) * 0.09, 0.71], rot: [i % 2 ? 0 : Math.PI, 0, 0] }, 5);
  for (let i = 0; i < 11; i++) { const a = -0.3 + (i / 10) * (Math.PI + 0.6); coralTree(s, [Math.cos(a) * 0.62, 0.35 + Math.sin(a) * 0.38, -0.05 + 0.18 * Math.sin(i * 2)], 0.75 + 0.22 * Math.sin(a), reds[i % 4], i + 1, 0.1); }
  around(9, (a, i) => coralTree(s, [Math.cos(a) * 0.62, -0.95, Math.sin(a) * 0.45 + 0.1], 0.45, reds[(i + 1) % 4], i + 5, 0.1));
  anemone(s, [0.55, -0.62, 0.55], 0.17); anemone(s, [-0.58, -0.6, 0.52], 0.15, '#9be8ff', '#ffffff');
  return s;
}
function orrac(): Sculpt {
  const s = S();
  // No body: only teeth, a crown and a red current.
  for (let k = 0; k < 3; k++) {
    const pts: Vec[] = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, a = k * 2.1 + t * 7.2, r = 0.25 + t * 0.95; pts.push([Math.cos(a) * r, 0.35 - t * 1.35 + 0.1 * Math.sin(a * 2), Math.sin(a) * r * 0.55 - 0.15]); }
    s.arm(pts, 0.2, 0.03, ['#b3122e', '#e0364f', '#7a0c22'][k], { glow: 0.35 }, 44, 9);
  }
  for (const [r, y, z, n, h] of [[0.62, 0.18, 0.25, 22, 0.26], [0.44, 0.18, 0.12, 16, 0.2]] as [number, number, number, number, number][]) {
    s.ring(r, 0.06, '#8d1c30', { at: [0, y, z], scale: [1, 0.78, 1] });
    around(n, (a, i) => s.cone(0.045, h + (i % 2) * 0.05, '#fffaf0', { at: [Math.cos(a) * (r - 0.12), y + Math.sin(a) * (r - 0.12) * 0.78, z + 0.05], rot: [0, 0, a + Math.PI / 2] }, 5));
  }
  s.ball([0.34, 0.27, 0.1], '#1a0208', { at: [0, 0.18, 0.02] }, 14);
  for (const x of [-0.12, 0.12]) s.ball([0.055, 0.035, 0.04], '#ffdf5c', { at: [x, 0.24, 0.12], glow: 2.6 }, 10);
  s.rod(0.4, 0.44, 0.16, '#ffcf3f', { at: [0, 0.86, 0.1], glow: 0.15 }, 20);
  around(8, (a, i) => s.cone(0.07, 0.28 + (i % 2) * 0.12, '#ffcf3f', { at: [Math.cos(a) * 0.4, 1.05, 0.1 + Math.sin(a) * 0.4], glow: 0.15 }, 6).ball(0.05, '#ff3350', { at: [Math.cos(a) * 0.43, 0.86, 0.1 + Math.sin(a) * 0.43], glow: 1 }, 8));
  for (let i = 0; i < 5; i++) s.put(bits.needlefish(), [Math.cos(i * 1.4) * 1.0, -0.2 - i * 0.16, Math.sin(i * 1.4) * 0.5], 0.3, [0, -i * 1.4, 0]);
  return s;
}
function ishuun(): Sculpt {
  const s = S();
  s.ball(0.36, '#dffcff', { at: [0, 0.55, 0.45], glow: 2.2 }, 20);
  around(12, (a, i) => s.cone(0.035, 0.3 + (i % 2) * 0.2, '#9ff6ff', { at: [Math.cos(a) * (0.52 + (i % 2) * 0.08), 0.55 + Math.sin(a) * (0.52 + (i % 2) * 0.08), 0.45], rot: [0, 0, a - Math.PI / 2], glow: 1.4 }, 4));
  s.arm([[0, 0.9, 0.42], [-0.12, 1.35, 0.1], [-0.35, 1.05, -0.45], [-0.3, 0.4, -0.6]], 0.05, 0.16, '#3b2a6b');
  // The shape beneath the light
  s.ball([1.05, 0.62, 0.7], (x, y) => (Math.sin(x * 8) * Math.sin(y * 9) > 0.5 ? '#38275f' : '#231944'), { at: [0, -0.35, -0.35] }, 24);
  s.ball([0.86, 0.36, 0.5], '#0b0618', { at: [0, -0.46, 0.05] }, 20);
  for (let i = 0; i < 15; i++) {
    const a = (i / 14 - 0.5) * 2.6, x = Math.sin(a) * 0.82, z = Math.cos(a) * 0.48 + 0.02, h = 0.24 + (i % 3) * 0.1;
    s.cone(0.035, h, '#e9f7ff', { at: [x, -0.16 - h / 2, z], rot: [Math.PI, 0, 0] }, 5).cone(0.035, h * 0.9, '#e9f7ff', { at: [x * 0.96, -0.8 + h * 0.45, z * 0.98] }, 5);
  }
  s.arm([[-0.86, -0.12, 0.1], [-0.5, -0.1, 0.5], [0, -0.08, 0.62], [0.5, -0.1, 0.5], [0.86, -0.12, 0.1]], 0.08, 0.08, '#3b2a6b').arm([[-0.84, -0.8, 0.05], [-0.45, -0.84, 0.46], [0, -0.86, 0.58], [0.45, -0.84, 0.46], [0.84, -0.8, 0.05]], 0.09, 0.09, '#3b2a6b');
  for (const [x, y, r] of [[-0.55, 0.08, 0.07], [0.55, 0.08, 0.07], [-0.36, 0.16, 0.045], [0.36, 0.16, 0.045], [-0.72, 0.0, 0.035], [0.72, 0.0, 0.035]]) s.ball(r, '#c49bff', { at: [x, y, 0.18], glow: 2 }, 10);
  around(7, (a, i) => s.arm([[Math.cos(a) * 0.7, -0.75, -0.3], [Math.cos(a) * 1.0, -1.05, -0.15 + Math.sin(a) * 0.3], [Math.cos(a) * 0.85, -1.35 + (i % 2) * 0.12, Math.sin(a) * 0.4]], 0.09, 0.02, '#2e2158'));
  s.put(bits.jelly('#b79bff', '#eafcff', '#c9b6ff'), [-1.0, 0.65, 0.1], 0.6).put(bits.jelly('#8fd8ff', '#ffffff', '#a8e6ff'), [1.0, 0.45, 0.15], 0.5);
  return s;
}
export const LEADERS: Record<string, () => Sculpt> = { tidepool: ooloth, reef: vhalketh, current: orrac, lantern: ishuun };

// ------------------------------------------------------------------ relics

const barnacles = (s: Sculpt, pts: Vec[], r = 0.045) => pts.forEach((p, i) => s.rod(r, r * 0.6, r * 0.9, '#e8e2d2', { at: p, rot: [i, 0, i * 2] }, 7).rod(r * 0.45, r * 0.45, r, '#5a5348', { at: p, rot: [i, 0, i * 2] }, 6));

export const RELIC_ART: Record<string, () => Sculpt> = {
  halberd: () => {
    const s = S().rod(0.035, 0.035, 1.9, '#6f5138', { at: [0, 0, 0] }).cone(0.05, 0.36, '#d8e2e6', { at: [0, 1.1, 0] }, 6);
    s.fin([[0, 0.18], [0.2, 0.3], [0.44, 0.26], [0.5, 0], [0.44, -0.26], [0.2, -0.3], [0, -0.16]], (x) => (x > 0.38 ? '#eef6f8' : '#6fa39c'), { at: [0.02, 0.72, 0], thick: 0.05 }).plate([[0, 0.1], [-0.36, 0.0], [0, -0.1]], '#6fa39c', { at: [-0.02, 0.72, 0], thick: 0.05 });
    s.ring(0.06, 0.025, '#d9a93b', { at: [0, 0.48, 0], rot: [Math.PI / 2, 0, 0] });
    barnacles(s, [[0.18, 0.84, 0.03], [0.1, 0.6, 0.04], [0.26, 0.7, 0.035], [0.02, 0.2, 0.04], [-0.02, -0.4, 0.04], [0.03, -0.55, 0.03]]);
    return s.arm([[0.03, -0.9, 0], [0.09, -0.5, 0.06], [-0.07, -0.1, 0.05], [0.06, 0.3, 0.05]], 0.02, 0.008, '#3fa066');
  },
  shield: () => {
    const s = S().ball([0.8, 0.95, 0.26], (x, y) => { const h = Math.abs(((x * 2.6 + 40) % 1) - 0.5) < 0.07 || Math.abs((((x * 1.3 + y * 2.25) + 40) % 1) - 0.5) < 0.07 || Math.abs((((x * 1.3 - y * 2.25) + 40) % 1) - 0.5) < 0.07; return h ? '#28492c' : '#6f9a45'; }, {}, 34);
    s.ring(0.8, 0.07, '#c9a04a', { scale: [1, 1.18, 1] }).ball([0.14, 0.14, 0.1], '#e6c56a', { at: [0, 0, 0.26] });
    barnacles(s, [[0.4, 0.5, 0.2], [0.5, 0.38, 0.17], [-0.5, -0.45, 0.14], [-0.38, -0.6, 0.14]], 0.07);
    return s;
  },
  conch: () => {
    const s = S();
    for (let i = 0; i < 40; i++) { const t = i / 39, a = t * TAU * 3.2, r = 0.42 * Math.pow(1 - t, 1.1) + 0.03, d = 0.2 * (1 - t); s.ball([r, r, r], i % 4 < 2 ? '#ffe2c9' : '#f2a27e', { at: [-0.35 + t * 1.25, Math.sin(a) * d, Math.cos(a) * d] }, 12); }
    s.fin([[0, 0.38], [-0.42, 0.42], [-0.72, 0.1], [-0.5, -0.36], [0, -0.4], [0.2, 0]], '#ff8f88', { at: [-0.38, -0.05, 0.28], rot: [0.15, 0.35, 0], thick: 0.06 });
    return s.rod(0.07, 0.09, 0.12, '#d9a93b', { at: [0.94, 0, 0], rot: [0, 0, Math.PI / 2] });
  },
  drum: () => {
    const s = S().rod(0.5, 0.62, 0.85, (_x, y) => (Math.abs(y) < 0.05 ? '#e0b345' : '#1f6f86'), {}, 20).rod(0.6, 0.6, 0.05, '#f3e6c6', { at: [0, 0.44, 0] }, 24).ring(0.61, 0.045, '#e0b345', { at: [0, 0.43, 0], rot: [Math.PI / 2, 0, 0] }).ring(0.51, 0.045, '#e0b345', { at: [0, -0.42, 0], rot: [Math.PI / 2, 0, 0] });
    around(12, (a, i) => s.arm([[Math.cos(a) * 0.62, 0.4, Math.sin(a) * 0.62], [Math.cos(a + (i % 2 ? 0.26 : -0.26)) * 0.52, -0.4, Math.sin(a + (i % 2 ? 0.26 : -0.26)) * 0.52]], 0.014, 0.014, '#f3e6c6', {}, 3, 5));
    s.arm([[-0.3, 0.72, 0.3], [0.32, 0.56, 0.1]], 0.035, 0.03, '#efe4d0').ball(0.1, '#e0364f', { at: [0.36, 0.55, 0.09] }).arm([[0.55, 0.85, -0.2], [0.05, 0.6, -0.1]], 0.035, 0.03, '#efe4d0').ball(0.1, '#e0364f', { at: [0.01, 0.58, -0.09] });
    return s;
  },
  chariot: () => {
    const s = S();
    for (const z of [-1, 1]) { s.ring(0.4, 0.05, '#a8793b', { at: [-0.15, 0.4, z * 0.42] }); around(8, a => s.arm([[-0.15, 0.4, z * 0.42], [-0.15 + Math.cos(a) * 0.38, 0.4 + Math.sin(a) * 0.38, z * 0.42]], 0.02, 0.02, '#8a5f2c', {}, 2, 5)); s.ball(0.08, '#ffd84a', { at: [-0.15, 0.4, z * 0.45] }); }
    s.box(0.62, 0.06, 0.62, '#8a5f2c', { at: [-0.12, 0.46, 0] });
    s.add(new THREE.CylinderGeometry(0.36, 0.33, 0.5, 18, 1, true, -Math.PI * 0.5, Math.PI), (_x, y) => (y > 0.18 ? '#ffd84a' : '#2f8f8a'), { at: [-0.08, 0.74, 0], rot: [0, Math.PI / 2, 0] });
    s.arm([[0.2, 0.48, 0], [0.7, 0.46, 0], [1.0, 0.66, 0]], 0.03, 0.025, '#a8793b');
    coralTree(s, [-0.32, 0.48, 0.12], 0.34, '#ff6f61', 3);
    return s.put(bits.minnow('#7fd0e8', '#ffffff', '#4aa3c9'), [0.7, 0.86, 0.12], 0.4).rock(0.16, '#c9b48a', { at: [0.2, 0.06, 0.2] }, 3).rock(0.2, '#b8a277', { at: [-0.5, 0.05, -0.2] }, 5);
  },
  chalice: () => {
    const s = S().rod(0.34, 0.12, 0.08, '#e8b93a', { at: [0, 0.04, 0] }, 18).rod(0.06, 0.06, 0.5, '#e8b93a', { at: [0, 0.3, 0] }).ball(0.12, '#ffd96a', { at: [0, 0.32, 0] });
    s.add(new THREE.SphereGeometry(0.42, 22, 12, 0, TAU, Math.PI * 0.42, Math.PI * 0.58), '#e8b93a', { at: [0, 0.92, 0] }).ring(0.41, 0.035, '#ffe08a', { at: [0, 1.02, 0], rot: [Math.PI / 2, 0, 0] });
    s.ball([0.38, 0.05, 0.38], '#38d3d8', { at: [0, 1.0, 0], glow: 0.5 }).ball(0.17, '#fdf4ff', { at: [0.02, 1.1, 0], glow: 0.5 }, 18);
    around(6, (a, i) => s.ball(0.055, i % 2 ? '#ff3f6e' : '#4fd0ff', { at: [Math.cos(a) * 0.4, 0.86, Math.sin(a) * 0.4], glow: 0.7 }, 8));
    return s;
  },
  claw: () => {
    const s = S().rod(0.1, 0.13, 0.5, '#6f5138', { at: [0, -0.55, 0] }).ring(0.13, 0.04, '#d9a93b', { at: [0, -0.3, 0], rot: [Math.PI / 2, 0, 0] });
    s.ball([0.34, 0.38, 0.22], '#e2542e', { at: [0, 0.05, 0] }, 18);
    s.arm([[-0.18, 0.2, 0], [-0.52, 0.6, 0], [-0.3, 1.05, 0], [0.02, 1.12, 0]], 0.2, 0.03, '#e2542e', {}, 16, 10).arm([[0.18, 0.2, 0], [0.42, 0.5, 0], [0.32, 0.86, 0], [0.08, 0.98, 0]], 0.15, 0.03, '#f0703f', {}, 16, 10);
    for (let i = 0; i < 4; i++) s.cone(0.04, 0.1, '#ffe2c9', { at: [-0.31 + i * 0.05, 0.56 + i * 0.12, 0], rot: [0, 0, -1.4] }, 5);
    s.arm([[0.14, -0.3, 0.1], [0.4, -0.5, 0.1], [0.3, -0.8, 0.12], [0.5, -0.95, 0.1]], 0.015, 0.012, '#efe4d0');
    return s.ball(0.07, '#ffd84a', { at: [0.02, 0.82, 0.05], glow: 0.7 });
  },
  treatise: () => {
    const s = S();
    for (const z of [-1, 1]) s.box(0.05, 1.0, 0.72, '#5b2f7a', { at: [z * 0.0 - 0.04, 0, z * 0.36], rot: [0, z * 0.42, 0] });
    for (const z of [-1, 1]) for (let i = 0; i < 4; i++) s.box(0.02, 0.92, 0.64, '#f7edd2', { at: [0.02 + i * 0.025, 0, z * (0.34 - i * 0.004)], rot: [0, z * (0.42 - i * 0.07), 0] });
    for (const z of [-1, 1]) for (let i = 0; i < 6; i++) s.box(0.012, 0.03, 0.4 - (i % 3) * 0.08, '#3d4a6b', { at: [0.17 + 0.02, 0.32 - i * 0.12, z * 0.34], rot: [0, z * 0.2, 0] });
    s.ball([0.02, 0.09, 0.09], '#38d3d8', { at: [0.21, -0.02, 0.34], glow: 1.4 }, 10);
    s.arm([[-0.1, -0.5, -0.5], [0.24, -0.3, -0.62], [0.2, 0.2, -0.5], [0.3, 0.42, -0.2]], 0.05, 0.015, '#3f8f7a').arm([[-0.1, 0.5, 0.5], [0.24, 0.46, 0.5], [0.3, 0.2, 0.62]], 0.045, 0.015, '#3f8f7a');
    return s;
  },
  statue: () => {
    const s = S(), st = '#dfe6e2', dk = '#a9b8b2';
    s.box(0.7, 0.16, 0.7, dk, { at: [0, 0.08, 0] }).rod(0.28, 0.17, 0.85, (_x, y) => (Math.sin(y * 34) > 0.7 ? dk : st), { at: [0, 0.58, 0] }, 14).ball([0.2, 0.24, 0.17], st, { at: [0, 1.08, 0] }).ball([0.13, 0.16, 0.13], st, { at: [0, 1.42, 0] });
    for (const z of [-1, 1]) s.arm([[0, 1.2, z * 0.18], [0.08, 1.36, z * 0.36], [0.02, 1.68, z * 0.3]], 0.06, 0.04, st);
    around(7, a => s.arm([[-0.02, 1.52, 0], [-0.08 + Math.cos(a) * 0.12, 1.62, Math.sin(a) * 0.16], [-0.16 + Math.cos(a) * 0.12, 1.36, Math.sin(a) * 0.24]], 0.035, 0.012, dk));
    s.ring(0.2, 0.03, '#ffd84a', { at: [0, 1.78, 0], rot: [Math.PI / 2, 0, 0], glow: 0.8 }).ball(0.03, '#7ff0ff', { at: [0.12, 1.44, 0.05], glow: 2 }, 8).ball(0.03, '#7ff0ff', { at: [0.12, 1.44, -0.05], glow: 2 }, 8);
    barnacles(s, [[0.24, 0.3, 0.1], [0.22, 0.42, 0.14], [0.1, 0.24, 0.27]], 0.05);
    return s;
  },
  bell: () => {
    const s = S().add(new THREE.SphereGeometry(0.55, 24, 12, 0, TAU, 0, Math.PI * 0.5), '#c98f3a', { at: [0, 0.35, 0] }).rod(0.6, 0.55, 0.7, (_x, y) => (Math.abs(y) < 0.05 ? '#8a5f22' : '#c98f3a'), { at: [0, 0.0, 0] }, 24).ring(0.6, 0.05, '#8a5f22', { at: [0, -0.35, 0], rot: [Math.PI / 2, 0, 0] });
    for (const a of [0.0, 0.9, -0.9]) s.ring(0.16, 0.04, '#8a5f22', { at: [Math.sin(a) * 0.57, 0.12, Math.cos(a) * 0.57], rot: [0, a, 0] }).ball([0.14, 0.14, 0.04], '#9ff3ff', { at: [Math.sin(a) * 0.56, 0.12, Math.cos(a) * 0.56], rot: [0, a, 0], glow: 0.9 });
    around(14, a => s.ball(0.025, '#ffdc8f', { at: [Math.cos(a) * 0.6, -0.22, Math.sin(a) * 0.6] }, 6));
    return s.ring(0.09, 0.03, '#8a5f22', { at: [0, 0.98, 0] }).arm([[0, 1.05, 0], [0.05, 1.3, 0], [-0.03, 1.55, 0]], 0.025, 0.025, '#efe4d0');
  },
};

// ------------------------------------------------------------ card scenes

const ringOf = (s: Sculpt, make: () => Sculpt, n: number, r: number, k: number, y = 0, tilt = 0) => { const m = lite(make, 0.7); around(n, (a, i) => s.put(m, [Math.cos(a) * r, y + Math.sin(a * 2 + i) * 0.06 + Math.sin(a) * tilt, Math.sin(a) * r], k, [0, -a - Math.PI / 2, 0])); return s; };
const arrow = (s: Sculpt, from: Vec, to: Vec, color: string, r = 0.05) => {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
  return s.arm([from, a.clone().lerp(b, 0.5).toArray() as Vec, to], r * 0.4, r, color, { glow: 0.5 }).cone(r * 2.3, r * 4.4, color, { at: b.clone().addScaledVector(d, r * 1.6).toArray() as Vec, rot: [e.x, e.y, e.z], glow: 0.5 });
};
const swirl = (s: Sculpt, r: number, h: number, color: string, turns = 2.5, n = 3, thick = 0.07) => { for (let k = 0; k < n; k++) { const p: Vec[] = []; for (let i = 0; i <= 12; i++) { const t = i / 12, a = (k / n) * TAU + t * turns * TAU / 2; p.push([Math.cos(a) * r * (0.2 + t * 0.8), -h / 2 + t * h, Math.sin(a) * r * (0.2 + t * 0.8)]); } s.arm(p, 0.02, thick, color, { glow: 0.4 }, 30, 6); } return s; };
const reefTile = (s: Sculpt, at: Vec, k = 1, seed = 1, color = '#e7c9a0') => { s.rod(0.5 * k, 0.5 * k, 0.12 * k, color, { at: [at[0], at[1], at[2]] }, 6); return s.put(TILE.livingCoral(seed), [at[0], at[1] + 0.06 * k, at[2]], 0.55 * k); };
const orb = (s: Sculpt, at: Vec, r: number, c: string) => s.ball(r, c, { at, glow: 2 }, 14);
const cardBack = (s: Sculpt, at: Vec, rot: Vec, c: string, icon: string) => s.box(0.5, 0.72, 0.03, '#f3e6c6', { at, rot }).box(0.44, 0.66, 0.036, c, { at, rot }).ball([0.12, 0.12, 0.03], icon, { at, rot, glow: 0.8 }, 12);

export const CARD_ART: Record<string, () => Sculpt> = {
  // Swarming Tidepool
  pools: () => { const s = S().put(spawningPool(), [0, 0, 0], 1.1); around(7, (a, i) => s.arm([[Math.cos(a) * 0.45, 0.2, Math.sin(a) * 0.45], [Math.cos(a) * 0.68, 0.18, Math.sin(a) * 0.68], [Math.cos(a) * 0.8, -0.1, Math.sin(a) * 0.8]], 0.08, 0.05, '#2fd0c4', { glow: 0.5 }).put(bits.minnow(), [Math.cos(a) * 0.95, 0.12 + (i % 3) * 0.16, Math.sin(a) * 0.95], 0.34, [0, -a, 0.3])); return s; },
  lungs: () => { const s = S(); for (const z of [-1, 1]) s.ball([0.28, 0.5, 0.26], '#ff8fa3', { at: [0, 0, z * 0.3] }, 18).ball([0.2, 0.24, 0.2], '#ffb3c0', { at: [0.02, -0.3, z * 0.34] }, 14).arm([[0, 0.62, 0], [0, 0.4, z * 0.14], [0, 0.1, z * 0.3]], 0.06, 0.03, '#ffe1e6'); s.rod(0.07, 0.07, 0.4, '#ffe1e6', { at: [0, 0.78, 0] }); return ringOf(s, bits.minnow, 7, 0.85, 0.42, 0, 0.2); },
  schools: () => { const s = S(), m = bits.minnow(); for (let i = 0; i < 19; i++) { const r = Math.floor((-1 + Math.sqrt(1 + 8 * i)) / 2), k = i - (r * (r + 1)) / 2; s.put(m, [0.9 - r * 0.38, Math.sin(i) * 0.06, (k - r / 2) * 0.34], 0.5); } return s; },
  mouths: () => { const s = S().ball([0.7, 0.62, 0.6], '#c9801a', {}, 20); for (const [x, y, z, r] of [[0, 0.0, 0.6, 0.26], [-0.45, 0.28, 0.42, 0.17], [0.46, 0.26, 0.42, 0.17], [0.4, -0.34, 0.4, 0.14], [-0.42, -0.3, 0.42, 0.15], [0, 0.46, 0.38, 0.13]]) mouth(s, [x, y, z], r, [x, y, z]); return s.put(bits.shrimp('#7fb0ff'), [0.05, 0.02, 0.98], 0.35, [0, -0.6, 0]); },
  voice: () => { const s = S(); mouth(s, [-0.7, 0, 0], 0.34, [1, 0, 0.35]); s.ball([0.36, 0.42, 0.42], '#c9801a', { at: [-0.98, 0, -0.1] }, 16); for (let i = 1; i < 5; i++) s.ring(0.16 + i * 0.15, 0.022, '#ffe08a', { at: [-0.62 + i * 0.24, 0, 0.05 + i * 0.05], rot: [0, 1.25, 0], glow: 0.9 }); for (let i = 0; i < 6; i++) s.put(bits.minnow(), [0.55 + (i % 3) * 0.28, 0.4 - (i % 2) * 0.55 - (i > 3 ? 0.2 : 0), (i % 3 - 1) * 0.3], 0.36); return s; },
  baitball: () => { const s = S(), m = bits.sardine(); for (let i = 0; i < 60; i++) { const y = 1 - (i / 59) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; s.put(m, [Math.cos(a) * r * 0.62, y * 0.6, Math.sin(a) * r * 0.62], 0.3, [0, -a - Math.PI / 2, y * 0.4]); } return s.ball(0.42, '#ffcf4d', { glow: 0.8 }); },
  split: () => { const s = S(), m = bits.minnow(); [[1, 0.5], [1, -0.5], [-1, 0.5], [-1, -0.5]].forEach(([dx, dz]) => { const a = Math.atan2(dz, dx); for (let i = 0; i < 4; i++) s.put(m, [dx * (0.3 + i * 0.22), 0.1 * Math.sin(i * 2), dz * (0.3 + i * 0.4)], 0.36, [0, -a, 0]); }); return s.ball(0.12, '#ffe08a', { glow: 1.6 }); },
  eggraft: () => { const s = S(); for (let i = 0; i < 9; i++) s.arm([[-0.7, -0.12, -0.5 + i * 0.125], [0, -0.08, -0.5 + i * 0.125], [0.7, -0.12, -0.5 + i * 0.125]], 0.055, 0.05, i % 2 ? '#3f8f4f' : '#58b065'); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.5 * Math.sqrt(i / 26); s.ball(0.1, '#ffd35c', { at: [Math.cos(a) * r * 1.1, 0.04 + 0.12 * (1 - r * 1.6), Math.sin(a) * r], glow: 0.55 }, 10).ball(0.035, '#3a2408', { at: [Math.cos(a) * r * 1.1, 0.12 + 0.12 * (1 - r * 1.6), Math.sin(a) * r + 0.03] }, 6); } return s; },
  redtide: () => { const s = swirl(S(), 0.95, 0.5, '#c5203a', 3, 5, 0.11); return s.put(bits.shark({ top: '#8d99a8', belly: '#f2f4f5' }), [0, 0.12, 0], 0.75, [0.2, 0.4, 0.35]); },
  // Living Reef
  polyps: () => {
    const s = S();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = i ? 0.5 : 0, x = Math.cos(a) * r, z = Math.sin(a) * r, h = i ? 0.4 + (i % 3) * 0.14 : 0.8;
      s.arm([[x * 0.5, 0, z * 0.5], [x * 0.9, h * 0.6, z * 0.9], [x, h, z]], 0.13, 0.09, '#e84f8a').ball([0.13, 0.07, 0.13], '#ffcf6b', { at: [x, h, z], glow: 0.6 }, 12);
      around(9, b => s.arm([[x + Math.cos(b) * 0.09, h, z + Math.sin(b) * 0.09], [x + Math.cos(b) * 0.23, h + 0.09, z + Math.sin(b) * 0.23], [x + Math.cos(b) * 0.31, h - 0.03, z + Math.sin(b) * 0.31]], 0.035, 0.02, '#ff9fc0', {}, 5, 6).ball(0.032, '#fff2c0', { at: [x + Math.cos(b) * 0.31, h - 0.03, z + Math.sin(b) * 0.31], glow: 0.5 }, 7));
    }
    return s;
  },
  tunnels: () => { const s = S(); for (let i = 0; i < 3; i++) s.ring(0.5 - i * 0.02, 0.13, ['#ff6f61', '#d9574c', '#b0423f'][i], { at: [-i * 0.34, 0.1, 0], rot: [0, Math.PI / 2, 0] }); s.ball([0.06, 0.42, 0.42], '#190a14', { at: [-0.85, 0.1, 0] }); coralTree(s, [0.02, 0.55, 0.15], 0.35, '#ffb35c', 2); coralTree(s, [0.02, 0.5, -0.3], 0.3, '#e84f8a', 4); return s.put(bits.clownfish(), [0.42, 0.06, 0], 0.7); },
  stinging: () => { const s = S(); anemone(s, [0, 0, 0], 0.42); anemone(s, [0.62, -0.05, 0.3], 0.26, '#b48cff', '#e6fffb'); anemone(s, [-0.6, -0.05, 0.25], 0.28, '#ff9f6b', '#fff0a8'); for (let i = 0; i < 9; i++) s.cone(0.02, 0.2, '#fff6a8', { at: [Math.cos(i * 0.7) * 0.75, 0.95 + Math.sin(i * 2) * 0.14, Math.sin(i * 0.7) * 0.4], rot: [0, 0, -Math.cos(i * 0.7) * 1.2], glow: 1.6 }, 4); return s; },
  roots: () => { const s = S(); coralTree(s, [0, 0.1, 0], 0.9, '#ff6f61', 3); s.rock(0.42, '#6d5a63', { at: [0, -0.1, 0], scale: [1.2, 0.5, 1] }, 4); around(8, (a, i) => s.arm([[Math.cos(a) * 0.12, 0.08, Math.sin(a) * 0.12], [Math.cos(a) * 0.45, -0.25, Math.sin(a) * 0.4], [Math.cos(a) * 0.62, -0.75 - (i % 3) * 0.12, Math.sin(a) * 0.5]], 0.085, 0.015, '#c9483f')); return s; },
  wakes: () => S().put(vhalketh(), [0, 0, 0], 0.8),
  spur: () => { const s = S(); reefTile(s, [-0.5, -0.1, 0], 0.9, 1); reefTile(s, [0.55, -0.1, 0.05], 0.7, 3); return arrow(s, [-0.35, 0.55, 0.1], [0.35, 0.5, 0.1], '#ffe08a', 0.055); },
  bloom: () => { const s = reefTile(S(), [0, -0.1, 0], 1.2, 2); return anemone(s, [0, 0, 0], 0.32); },
  bleach: () => { const s = S(); coralTree(s, [-0.35, 0, 0], 0.95, '#f3efe6', 2); coralTree(s, [0.05, 0, -0.25], 0.6, '#e3ddd0', 5); for (let i = 0; i < 3; i++) s.rod(0.13, 0.13, 0.05, '#ffd84a', { at: [0.55 + i * 0.03, 0.06 + i * 0.055, 0.2], glow: 0.3 }, 14); coralTree(s, [0.5, 0, -0.2], 0.4, '#ff6f61', 3); return s; },
  creep: () => { const s = reefTile(S(), [0.5, -0.1, -0.1], 0.9, 2); return s.put(bits.urchin(), [-0.55, 0, 0.2], 1.0).put(bits.urchin('#c23a5a', '#ffd1a8'), [-0.12, 0, 0.35], 0.8).put(unit('mason'), [0.15, 0, -0.35], 0.6); },
  // The Current
  hunters: () => { const s = S(); s.put(unit('hammerhead'), [0.1, 0.25, 0.1], 0.85, [0, 0.2, 0.05]).put(unit('sailfin'), [-0.3, -0.25, 0.35], 0.7).put(bits.shark({ top: '#8d99a8', belly: '#fff' }), [-0.35, 0.05, -0.45], 0.6); return s; },
  scent: () => { const s = S().put(bits.shark({ top: '#8d99a8', belly: '#fff' }), [-0.55, 0.1, 0], 0.85); for (let k = 0; k < 3; k++) s.arm([[0.95, -0.15 + k * 0.14, 0.1], [0.6, 0.1 - k * 0.06, 0.05 * k], [0.3, -0.06 + k * 0.1, 0], [0.0, 0.05 + k * 0.03, 0]], 0.1, 0.015, '#d11f3a', { glow: 0.5 }); return s.ball([0.14, 0.18, 0.14], '#ff2340', { at: [1.0, 0, 0.1], glow: 0.9 }); },
  riders: () => { const s = S(); for (let k = 0; k < 4; k++) s.arm([[-1, -0.35 + k * 0.2, -0.3 + k * 0.2], [-0.3, -0.25 + k * 0.22, -0.2 + k * 0.15], [0.4, -0.4 + k * 0.2, -0.3 + k * 0.2], [1.05, -0.25 + k * 0.2, -0.2 + k * 0.17]], 0.03, 0.07, k % 2 ? '#7fd8ff' : '#e9fbff', { glow: 0.6 }); return s.put(unit('courier'), [0.1, 0.2, 0.15], 0.85, [0, 0, 0.1]).put(unit('sailfin'), [-0.4, -0.1, -0.3], 0.55); },
  noshore: () => { const s = swirl(S(), 0.85, 1.2, '#4a5fd0', 3, 4, 0.08); return s.put(unit('reaver'), [0.05, 0.12, 0.15], 0.85, [0, 0.2, -0.35]); },
  secondbite: () => { const s = S(); for (const [x, k] of [[-0.42, 0.8], [0.35, 1.05]]) { for (const up of [1, -1]) { s.ring(0.42 * k, 0.05, '#b5495c', { at: [x, 0, 0], rot: [up * 0.35, 0, up > 0 ? 0 : Math.PI] }, Math.PI); for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9) * Math.PI; s.cone(0.05 * k, 0.2 * k, '#fff', { at: [x + Math.cos(a) * 0.36 * k, up * Math.sin(a) * 0.32 * k, 0.03], rot: [0, 0, up > 0 ? a + Math.PI / 2 : -a - Math.PI / 2 + Math.PI] }, 4); } } } return s; },
  lunge: () => { const s = S().put(unit('sailfin'), [0.1, 0, 0], 1.15, [0, 0, 0.18]); for (let i = 0; i < 6; i++) s.arm([[-1.1, -0.45 + i * 0.12, 0.2 - i * 0.08], [-0.5, -0.32 + i * 0.12, 0.2 - i * 0.08]], 0.005, 0.02, '#e9fbff', { glow: 1 }, 3, 5); return s; },
  cutrun: () => { const s = S().put(unit('courier'), [0.3, 0.12, 0], 0.95, [0, 0, 0.15]); for (let i = 0; i < 3; i++) s.arm([[-0.9, 0.35 - i * 0.22, 0.05], [-0.6, 0.0 - i * 0.18, 0.08], [-0.75, -0.35 - i * 0.12, 0.05]], 0.045, 0.01, '#ff2340', { glow: 1 }); return arrow(s, [-0.2, -0.45, 0.2], [0.7, -0.35, 0.2], '#e9fbff', 0.04); },
  undertow: () => { const s = swirl(S(), 0.8, 0.9, '#3aa6d8', 2.6, 4, 0.09); s.put(bits.minnow('#9fb3c0', '#fff', '#7f94a3'), [0, 0.1, 0.25], 0.65, [0.6, 0.4, -1.1]); return arrow(s, [0.75, 0.55, 0.1], [0.75, -0.45, 0.1], '#ff5a6e', 0.05); },
  maelstrom: () => { const s = S(); for (let k = 0; k < 5; k++) { const p: Vec[] = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = (k / 5) * TAU + t * 5; p.push([Math.cos(a) * (0.08 + t * 1.0), -0.7 + t * 0.9, Math.sin(a) * (0.08 + t * 1.0)]); } s.arm(p, 0.02, 0.1, k % 2 ? '#bff1ff' : '#2f8fc4', { glow: 0.35 }, 34, 6); } return s.put(bits.sardine(), [0.55, 0.12, 0.3], 0.45, [0, 2, 0]).put(bits.sardine(), [-0.45, 0.05, 0.4], 0.4, [0, 0.6, 0]); },
  // Midnight Lantern
  shadow: () => { const s = S().put(lanternBuoy(), [-0.55, -0.5, 0], 1.0); s.arm([[-0.4, 0.3, 0], [0.1, 0.1, 0.1], [0.6, -0.1, 0.1], [1.05, -0.35, 0.05]], 0.03, 0.22, '#5b42b8', { glow: 0.45 }); for (let i = 0; i < 4; i++) s.arm([[0.95, -0.35, 0.05], [1.12, -0.3 - i * 0.12, 0.1 + i * 0.05], [1.25, -0.25 - i * 0.2, 0.05]], 0.05, 0.01, '#5b42b8', { glow: 0.45 }); return s; },
  falsedawn: () => { const s = S(); s.ball(0.42, '#fff3b0', { at: [0, 0.05, -0.1], glow: 1.6 }, 22); around(12, (a, i) => s.cone(0.05, 0.3, '#ffcf5c', { at: [Math.cos(a) * 0.65, 0.05 + Math.sin(a) * 0.65, -0.1], rot: [0, 0, a - Math.PI / 2], glow: 1.1 + (i % 2) * 0.4 }, 4)); for (let i = 0; i < 10; i++) { const x = -0.55 + i * 0.122; s.cone(0.04, 0.28, '#f1ecff', { at: [x, -0.44, 0.3], rot: [Math.PI, 0, 0] }, 5).cone(0.04, 0.26, '#f1ecff', { at: [x + 0.06, -0.72, 0.3] }, 5); } return s.arm([[-0.75, -0.28, 0.2], [0, -0.32, 0.34], [0.75, -0.28, 0.2]], 0.07, 0.07, '#3b2a6b').arm([[-0.75, -0.88, 0.2], [0, -0.88, 0.34], [0.75, -0.88, 0.2]], 0.08, 0.08, '#3b2a6b'); },
  blackwater: () => { const s = S(); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.25 + (i % 3) * 0.24; s.ball([0.36, 0.26, 0.32], i % 2 ? '#1c1638' : '#2c2352', { at: [Math.cos(a) * r, Math.sin(i * 1.9) * 0.25, Math.sin(a) * r * 0.7] }, 14); } for (const [x, y, k] of [[0.1, 0.12, 0.08], [0.36, 0.14, 0.08], [-0.5, -0.12, 0.05], [-0.34, -0.1, 0.05]]) orb(s, [x, y, 0.52], k, '#8ffcff'); return s; },
  candle: () => { const s = S().rod(0.2, 0.18, 0.85, '#f4ead0', { at: [0, 0, 0] }, 14); for (let i = 0; i < 5; i++) s.ball([0.05, 0.13 + (i % 3) * 0.05, 0.05], '#fff8e6', { at: [Math.cos(i * 1.3) * 0.18, 0.28 - (i % 2) * 0.05, Math.sin(i * 1.3) * 0.18] }, 8); s.ball([0.09, 0.2, 0.09], '#8ffcff', { at: [0, 0.66, 0], glow: 2.4 }, 12).rod(0.42, 0.3, 0.09, '#7d6a3a', { at: [0, -0.46, 0] }, 16); for (const x of [-0.7, 0.72]) s.put(bits.minnow('#8fa3b0', '#dfe9ee', '#74889a'), [x, -0.2, 0.1], 0.5, [0, x > 0 ? 0 : 0, Math.PI]); return s; },
  drowned: () => { const s = S(); for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.4, z = -Math.abs(i - 2) * 0.16; s.ball([0.15, 0.18, 0.14], '#bfe6ea', { at: [x, 0.2, z] }, 14).ball([0.045, 0.075, 0.03], '#0b1a26', { at: [x, 0.12, z + 0.13] }, 8); for (const d of [-1, 1]) s.ball(0.028, '#8ffcff', { at: [x + d * 0.055, 0.24, z + 0.125], glow: 2 }, 6); s.cone(0.24, 0.62, '#5a4b9c', { at: [x, -0.24, z] }, 12); } return s; },
  glimmer: () => { const s = S(); orb(s, [0.3, -0.45, 0.1], 0.16, '#8ffcff'); s.arm([[0.32, -0.35, 0.1], [0.5, 0.2, 0], [0.2, 0.7, -0.1]], 0.02, 0.05, '#6d4f80'); s.put(bits.minnow(), [-0.35, 0.3, 0.1], 0.8, [0, 0, -0.8]); return arrow(s, [-0.65, 0.1, 0.2], [-0.35, -0.55, 0.2], '#c9b6ff', 0.04); },
  dim: () => { const s = S(); cardBack(s, [-0.42, 0, 0], [0, 0.25, 0.12], '#3b2a6b', '#8ffcff'); cardBack(s, [0.12, 0.05, 0.12], [0, 0, 0], '#3b2a6b', '#8ffcff'); s.ball([0.36, 0.22, 0.12], '#efe9ff', { at: [0.62, 0.35, 0.3] }, 16).ball([0.14, 0.17, 0.08], '#7f5cff', { at: [0.62, 0.35, 0.4], glow: 1 }, 12).ball([0.04, 0.13, 0.05], '#0a0516', { at: [0.62, 0.35, 0.47] }, 8); return s; },
  sleepers: () => { const s = S().put(bits.shark({ top: '#8d99a8', belly: '#fff', eye: '#8d99a8' }), [0, -0.25, 0], 0.9, [0.9, 0, -0.1]); for (let i = 0; i < 3; i++) { const k = 0.1 + i * 0.05, x = 0.35 + i * 0.22, y = 0.25 + i * 0.26; s.box(k * 2, k * 0.42, 0.05, '#c9b6ff', { at: [x, y + k, 0], glow: 0.9 }).box(k * 2, k * 0.42, 0.05, '#c9b6ff', { at: [x, y - k, 0], glow: 0.9 }).box(k * 2.3, k * 0.42, 0.05, '#c9b6ff', { at: [x, y, 0], rot: [0, 0, 0.85], glow: 0.9 }); } return s; },
  midnight: () => { const s = S(); s.ball(0.46, '#dcd3ff', { at: [0, 0.35, -0.3], glow: 0.7 }, 22).ball(0.42, '#140c2c', { at: [0.17, 0.44, -0.12] }, 20); for (let i = 0; i < 7; i++) s.arm([[-0.9 + i * 0.3, -0.9, 0.1], [-0.8 + i * 0.27, -0.45, 0.2], [-0.62 + i * 0.21, -0.1 + (i % 2) * 0.14, 0.12]], 0.1, 0.012, '#2e2158'); return s.put(bits.clownfish(), [0.02, -0.18, 0.3], 0.55, [0, 0, -0.9]); },
};
for (const id of ['slugnurse', 'queen', 'giant', 'keeper', 'manta', 'cathedral', 'needle', 'courier', 'hammerhead', 'fallenstar', 'sirenbell', 'deacon']) CARD_ART[id] = CREATURES[id].make;

/** Camera angle [yaw, pitch] for figures that read better from elsewhere. */
export const ANGLES: Record<string, [number, number]> = {
  manta: [0.75, 0.7], fallenstar: [0.5, 0.75], schools: [0.3, 0.75], split: [0.3, 0.8], redtide: [0.3, 0.6], maelstrom: [0.4, 0.65], eggraft: [0.45, 0.5], tidepool: [0.15, 0.05], reef: [0.15, 0.05], current: [0.12, 0.05], lantern: [0.12, 0.0],
  spur: [0.2, 0.4], bloom: [0.3, 0.35], noshore: [0.3, 0.35], undertow: [0.2, 0.3], secondbite: [0, 0.05], giant: [0.25, 0.1], treatise: [1.1, 0.15], shield: [0.35, 0.1], drowned: [0.1, 0.1], halberd: [0.1, 0.05],
};
