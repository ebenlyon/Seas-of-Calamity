import * as THREE from 'three';
import { Sculpt, lite, type Paint, type Vec } from './sculpt';

// Every creature faces +x with +y up and is about one unit long. Swimmers are
// centered on the origin; crawlers stand on y = 0.

export interface Creature { make: () => Sculpt; crawls?: boolean; size: number; /** How high a swimmer floats above its base. */ lift?: number }

const TAU = Math.PI * 2;
const S = () => new Sculpt();
const around = (n: number, f: (a: number, i: number) => void, off = 0) => { for (let i = 0; i < n; i++) f(off + (i / n) * TAU, i); };

const FORK: [number, number][] = [[0, 0.02], [-0.16, 0.2], [-0.24, 0.24], [-0.14, 0], [-0.24, -0.24], [-0.16, -0.2], [0, -0.02]];
const FAN: [number, number][] = [[0, 0.04], [-0.12, 0.15], [-0.24, 0.12], [-0.26, 0], [-0.24, -0.12], [-0.12, -0.15], [0, -0.04]];

function minnow(top = '#e9a51f', belly = '#fff3c4', fin = '#ffcf4d'): Sculpt {
  return S()
    .body([[-0.42, 0.03], [-0.25, 0.07], [0.05, 0.15], [0.3, 0.12], [0.44, 0.03]], top, belly, { paint: (_x, y) => (Math.abs(y - 0.12) < 0.14 ? '#5fd0e8' : null) })
    .fin(FORK, fin, { at: [-0.4, 0, 0] })
    .fin([[-0.12, 0], [-0.02, 0.13], [0.08, 0.1], [0.1, 0]], fin, { at: [-0.02, 0.13, 0] })
    .fin([[-0.1, 0], [-0.08, -0.1], [0.02, -0.08], [0.06, 0]], fin, { at: [-0.06, -0.11, 0] })
    .eyes(0.3, 0.035, 0.065, 0.045)
    .swim(0.12);
}

function brood(): Sculpt {
  const s = S(), a = lite(() => minnow(), 0.6), b = lite(() => minnow('#f4bd3c', '#fff6d2', '#ffd970'), 0.5);
  s.put(a, [0.16, 0.02, 0.02], 0.82).put(b, [-0.2, 0.2, 0.16], 0.6).put(b, [-0.16, -0.16, -0.2], 0.62).put(a, [-0.36, 0.05, -0.12], 0.5).put(b, [0.02, 0.24, -0.2], 0.46);
  return s;
}

function shellhost(): Sculpt {
  const s = S();
  // Spiral shell
  for (let i = 0; i < 26; i++) {
    const t = i / 25, a = t * TAU * 2.1, r = 0.3 * (1 - t * 0.78), d = 0.17 * (1 - t);
    s.ball([r, r, r * 0.95], i % 3 ? '#f7dfae' : '#d97b3c', { at: [-0.2 - Math.cos(a) * d - t * 0.1, 0.38 + Math.sin(a) * d + t * 0.18, (t - 0.1) * 0.42] }, 12);
  }
  s.cone(0.05, 0.16, '#d97b3c', { at: [-0.36, 0.66, 0.4], rot: [0.9, 0, 0.3] });
  s.ball([0.2, 0.15, 0.18], '#e2542e', { at: [0.14, 0.2, 0] });
  for (const z of [-1, 1]) {
    s.arm([[0.2, 0.3, z * 0.07], [0.27, 0.42, z * 0.09], [0.32, 0.47, z * 0.09]], 0.022, 0.018, '#e2542e');
    s.eye([0.33, 0.5, z * 0.09], 0.055, z);
    for (let k = 0; k < 3; k++) s.arm([[0.1 - k * 0.09, 0.16, z * 0.12], [0.14 - k * 0.14, 0.24, z * 0.32], [0.16 - k * 0.18, 0.0, z * 0.44]], 0.035, 0.012, k % 2 ? '#f0703f' : '#d94a28');
    const big = z > 0 ? 1.25 : 0.85;
    s.arm([[0.22, 0.18, z * 0.12], [0.36, 0.16, z * 0.24], [0.46, 0.18, z * 0.2]], 0.045, 0.045, '#e2542e');
    s.ball([0.14 * big, 0.09 * big, 0.08 * big], '#f0703f', { at: [0.56, 0.2, z * 0.18] });
    s.cone(0.05 * big, 0.17 * big, '#ffb48a', { at: [0.69, 0.25, z * 0.18], rot: [0, 0, -1.35] });
    s.cone(0.04 * big, 0.14 * big, '#ffb48a', { at: [0.68, 0.16, z * 0.18], rot: [0, 0, -1.8] });
    s.arm([[0.26, 0.24, z * 0.04], [0.48, 0.42, z * 0.1], [0.62, 0.62, z * 0.18]], 0.01, 0.004, '#ffd0a8', { sway: 0.01 });
  }
  // Tiny minnows shelter by the shell
  s.put(minnow(), [-0.1, 0.84, -0.12], 0.2).put(minnow(), [-0.42, 0.78, 0.1], 0.17);
  return s;
}

function sardine(): Sculpt {
  return S()
    .body([[-0.44, 0.03], [-0.25, 0.07], [0.05, 0.13], [0.32, 0.1], [0.48, 0.025]], '#3f7fae', '#f2fbff', {
      soft: 0.2, paint: (x, y) => (y > 0.0 && y < 0.24 && Math.sin(x * 46) > 0.55 ? '#1f4668' : y < 0.05 && y > -0.35 ? '#d9eef7' : null),
    })
    .fin(FORK, '#ffd45e', { at: [-0.42, 0, 0] })
    .fin([[-0.08, 0], [-0.02, 0.12], [0.06, 0.09], [0.1, 0]], '#8fc2dd', { at: [0, 0.11, 0] })
    .eyes(0.34, 0.03, 0.052, 0.04, '#0d1b2a').swim(0.12);
}
function shoal(): Sculpt {
  const s = S(), a = lite(sardine, 0.55);
  const spots: [number, number, number, number][] = [[0.3, 0.04, 0, 0.62], [0.02, 0.24, 0.18, 0.55], [0.04, -0.14, -0.2, 0.56], [-0.24, 0.05, 0.24, 0.52], [-0.3, 0.22, -0.12, 0.5], [-0.34, -0.18, 0.06, 0.48], [0.08, 0.05, 0.34, 0.45]];
  for (const [x, y, z, k] of spots) s.put(a, [x, y, z], k);
  return s;
}

function choir(): Sculpt {
  const s = S();
  s.body([[-0.62, 0.02, 0.02], [-0.45, 0.13, 0.13], [-0.1, 0.17, 0.17], [0.12, 0.13, 0.13]], '#7b3fb8', '#c58bea', { paint: (x, y) => (Math.sin(x * 60) * Math.sin(y * 9) > 0.8 ? '#8ffcff' : null) });
  for (const z of [-1, 1]) s.fin([[0, 0], [-0.1, 0.22], [-0.26, 0.2], [-0.3, 0]], '#a868dd', { at: [-0.3, 0.02, z * 0.05], rot: [z * 1.25, 0, 0], sway: 0.02 });
  s.ball([0.13, 0.12, 0.13], '#8f55cc', { at: [0.18, 0, 0] }).eyes(0.2, 0.01, 0.11, 0.065, '#1b0f33', '#d6fbff');
  around(8, (a, i) => {
    const y = Math.sin(a) * 0.08, z = Math.cos(a) * 0.08;
    s.arm([[0.26, y, z], [0.42, y * 1.8, z * 1.8], [0.56, y * 2.4 - 0.03, z * 2.6]], 0.026, 0.006, '#a868dd', { sway: 0.02 });
    s.ball(0.022, '#7ff6ff', { at: [0.57, y * 2.4 - 0.03, z * 2.6], glow: 1.4 }, 8);
    s.ball(0.02, '#7ff6ff', { at: [-0.5 + i * 0.075, 0.1 + 0.05 * Math.sin(i), (i % 2 ? 1 : -1) * 0.1], glow: 1.4 }, 6);
  });
  return s;
}

function greatshoal(): Sculpt {
  // A colossal fish whose body is made of minnows.
  const s = S(), [a, b, c] = lite(() => [minnow(), sardine(), minnow('#ff9f2e', '#ffe9b0', '#ffc04a')], 0.3);
  const h = (x: number) => (x > -0.45 ? 0.34 * Math.sqrt(Math.max(0, 1 - ((x - 0.12) / 0.68) ** 2)) : 0.08);
  for (let i = 0; i < 74; i++) {
    const t = i / 74, x = -0.52 + t * 1.24, an = i * 2.39996, r = h(x);
    s.put(i % 5 === 0 ? b : i % 3 ? a : c, [x, Math.sin(an) * r, Math.cos(an) * r * 0.62], 0.23 + 0.05 * Math.sin(i * 5), [0, 0, Math.sin(i) * 0.12]);
  }
  // Tail: a crescent of fish, three deep
  for (let i = 0; i < 39; i++) {
    const t = Math.floor(i / 3) / 12 * 2 - 1, k = i % 3;
    s.put(k ? a : c, [-0.6 - Math.abs(t) * 0.26 - k * 0.07 * (1 - Math.abs(t) * 0.5), t * 0.42, (k - 1) * 0.05], 0.21, [0, 0, -t * 0.9]);
  }
  for (let i = 0; i < 9; i++) s.put(c, [-0.18 + i * 0.05, 0.36 + Math.sin((i / 8) * Math.PI) * 0.14, 0], 0.18, [0, 0, 0.4]);
  s.ball([0.3, 0.22, 0.14], '#b26a08', { at: [0.1, 0, 0] });
  for (const z of [-1, 1]) s.eye([0.5, 0.1, z * 0.17], 0.085, z, '#401d00', '#ffe27a');
  return s;
}

function slugnurse(): Sculpt {
  const s = S();
  s.body([[-0.55, 0.02, 0.05], [-0.35, 0.1, 0.17], [0.05, 0.17, 0.2], [0.35, 0.13, 0.15], [0.5, 0.04, 0.07]], '#ff7fb0', '#fff1e0', { at: [0, 0.13, 0], paint: (x, y) => (y > 0.55 && Math.sin(x * 26) > 0.45 ? '#ffe45c' : null) });
  s.fin([[0.5, 0], [0.3, 0.2], [0, 0.24], [-0.35, 0.18], [-0.58, 0]], '#ffd6ec', { at: [0, 0.08, 0], rot: [-Math.PI / 2, 0, 0], thick: 0.03, sway: 0.012 })
    .fin([[0.5, 0], [0.3, -0.2], [0, -0.24], [-0.35, -0.18], [-0.58, 0]], '#ffd6ec', { at: [0, 0.08, 0], rot: [-Math.PI / 2, 0, 0], thick: 0.03, sway: 0.012 });
  for (let i = 0; i < 18; i++) {
    const x = -0.42 + (i % 9) * 0.075, z = (i < 9 ? 1 : -1) * 0.07;
    s.cone(0.03, 0.17, i % 2 ? '#8a5cff' : '#ffb21f', { at: [x, 0.33 + 0.02 * Math.sin(i), z], rot: [z * 4, 0, 0.25], sway: 0.012 }, 6);
  }
  for (const z of [-1, 1]) {
    s.arm([[0.4, 0.2, z * 0.06], [0.48, 0.33, z * 0.08], [0.56, 0.4, z * 0.1]], 0.028, 0.02, '#8a5cff', { sway: 0.01 }).ball(0.034, '#ffe45c', { at: [0.56, 0.41, z * 0.1] }, 8);
    s.eye([0.48, 0.16, z * 0.06], 0.035, z);
  }
  s.box(0.05, 0.02, 0.16, '#ffffff', { at: [0.08, 0.315, 0] }).box(0.16, 0.02, 0.05, '#ffffff', { at: [0.08, 0.316, 0] });
  return s;
}

function queen(): Sculpt {
  const s = S()
    .body([[-0.44, 0.05], [-0.25, 0.12], [0.05, 0.25], [0.32, 0.19], [0.5, 0.04]], '#ff9d1c', '#fff6cf', { paint: (_x, y) => (Math.abs(y - 0.1) < 0.12 ? '#ff5d8f' : null) })
    .fin([[0, 0.03], [-0.2, 0.32], [-0.44, 0.36], [-0.26, 0.06], [-0.4, -0.34], [-0.2, -0.3], [0, -0.03]], '#ff7a59', { at: [-0.4, 0, 0] })
    .fin([[-0.26, 0], [-0.24, 0.22], [0, 0.27], [0.2, 0.1], [0.24, 0]], '#ffc64a', { at: [-0.02, 0.2, 0] })
    .fin([[-0.16, 0], [-0.24, -0.2], [0, -0.14], [0.1, 0]], '#ffc64a', { at: [-0.02, -0.21, 0] })
    .pectorals([[0, 0], [-0.1, 0.16], [-0.24, 0.16], [-0.14, 0]], '#ff7a59', [0.16, -0.05, 0.14])
    .eyes(0.34, 0.06, 0.105, 0.06).swim(0.08);
  s.rod(0.09, 0.1, 0.06, '#ffd84a', { at: [0.3, 0.24, 0], glow: 0.25 });
  around(5, a => { s.cone(0.03, 0.1, '#ffd84a', { at: [0.3 + Math.cos(a) * 0.08, 0.31, Math.sin(a) * 0.08], glow: 0.25 }, 5).ball(0.018, '#ff3f6e', { at: [0.3 + Math.cos(a) * 0.08, 0.37, Math.sin(a) * 0.08], glow: 0.6 }, 6); });
  s.put(minnow(), [-0.24, 0.32, 0.26], 0.26).put(minnow(), [-0.1, -0.24, -0.26], 0.26);
  return s;
}

function sunfish(): Sculpt {
  const spots: Paint = (x, y) => (Math.sin(x * 17 + 1) * Math.cos(y * 19) > 0.55 ? '#dfe9ee' : y < -0.12 ? '#e8eef0' : '#8aa4b4');
  return S()
    .ball([0.5, 0.46, 0.15], spots, {}, 26)
    .ball([0.1, 0.1, 0.07], '#c3d1d8', { at: [0.49, 0.0, 0] })
    .ring(0.045, 0.018, '#6d8290', { at: [0.58, 0, 0], rot: [0, Math.PI / 2, 0] })
    .fin([[0.1, 0], [0.02, 0.42], [-0.1, 0.58], [-0.18, 0.4], [-0.16, 0]], '#6f8b9c', { at: [-0.24, 0.32, 0], thick: 0.04, sway: 0.02 })
    .fin([[0.1, 0], [0.02, -0.42], [-0.1, -0.58], [-0.18, -0.4], [-0.16, 0]], '#6f8b9c', { at: [-0.24, -0.32, 0], thick: 0.04, sway: 0.02 })
    .fin([[0.05, 0.36], [-0.1, 0.32], [-0.13, 0.16], [-0.1, 0], [-0.13, -0.16], [-0.1, -0.32], [0.05, -0.36]], '#5d788a', { at: [-0.42, 0, 0], thick: 0.05, sway: 0.02 })
    .pectorals([[0, 0], [-0.06, 0.12], [-0.18, 0.12], [-0.12, 0]], '#6f8b9c', [0.14, -0.02, 0.14], 0.4)
    .eyes(0.36, 0.1, 0.09, 0.065);
}

// ------------------------------------------------------------- Living Reef

function urchin(c = '#6a2d8f', tip = '#ff8fb1'): Sculpt {
  const s = S().ball(0.2, c, { at: [0, 0.2, 0] }, 14);
  for (let i = 0; i < 44; i++) {
    const y = 1 - (i / 43) * 1.45, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
    s.cone(0.018, 0.22, (_x, yy) => (yy > 0 ? tip : c), { at: [d.x * 0.28, 0.2 + d.y * 0.28, d.z * 0.28], rot: [e.x, e.y, e.z] }, 5);
  }
  return s.eyes(0.17, 0.25, 0.075, 0.05);
}
function shrimp(c = '#ff7a5c'): Sculpt {
  const s = S();
  s.body([[-0.4, 0.04, 0.04], [-0.2, 0.09, 0.08], [0.08, 0.12, 0.1], [0.3, 0.07, 0.07], [0.42, 0.015, 0.015]], c, '#ffe0cc', { bend: x => -x * x * 0.9, paint: x => (Math.sin(x * 42) > 0.6 ? '#fff2e6' : null) });
  s.fin(FAN, '#ffb199', { at: [-0.38, -0.13, 0], rot: [Math.PI / 2, 0, 0.5], scale: 0.8 });
  for (const z of [-1, 1]) {
    for (let i = 0; i < 4; i++) s.arm([[0.14 - i * 0.09, -0.08, z * 0.05], [0.17 - i * 0.09, -0.2, z * 0.12]], 0.013, 0.006, c);
    s.arm([[0.34, -0.06, z * 0.03], [0.5, 0.14, z * 0.1], [0.3, 0.34, z * 0.2]], 0.01, 0.004, '#ffcbb8', { sway: 0.012 });
    s.eye([0.32, 0.0, z * 0.07], 0.038, z);
  }
  return s;
}
function polyp(): Sculpt {
  const s = S().put(urchin(), [-0.1, 0, 0.08], 1.05).put(shrimp(), [0.3, 0.24, -0.2], 0.72, [0, -0.3, 0]).put(urchin('#c23a5a', '#ffd1a8'), [-0.32, 0, -0.26], 0.6);
  return s;
}

function mason(): Sculpt {
  const s = S();
  const seg = ['#1fb58a', '#25c9b0', '#2ea7e0', '#5a7df0', '#8b5cf0'];
  for (let i = 0; i < 8; i++) s.ball([0.13, 0.12 - i * 0.004, 0.15 - i * 0.004], (_x, y) => (y > 0.02 ? seg[i % 5] : '#ffb347'), { at: [-0.08 - i * 0.085, 0.24 - i * 0.012, 0] }, 12);
  s.fin(FAN, (x, y) => (Math.abs(y) > 0.08 ? '#ff4f7b' : x < -0.18 ? '#ffd23f' : '#2ea7e0'), { at: [-0.72, 0.15, 0], rot: [Math.PI / 2, 0, 0], scale: 1.35, thick: 0.03 });
  s.body([[-0.1, 0.13, 0.14], [0.08, 0.16, 0.15], [0.24, 0.12, 0.12], [0.32, 0.04, 0.05]], '#17a37a', '#ffcf6b', { at: [0, 0.31, 0] });
  for (const z of [-1, 1]) {
    s.arm([[0.24, 0.38, z * 0.05], [0.3, 0.47, z * 0.08]], 0.02, 0.02, '#ff8a3c').ball([0.05, 0.06, 0.05], '#a9f0ff', { at: [0.31, 0.51, z * 0.09], glow: 0.2 }, 10).box(0.105, 0.014, 0.106, '#2b1b52', { at: [0.31, 0.51, z * 0.09] });
    // Hammer claws
    s.arm([[0.16, 0.24, z * 0.12], [0.32, 0.14, z * 0.17], [0.42, 0.24, z * 0.15]], 0.04, 0.035, '#ff8a3c').ball([0.1, 0.085, 0.075], '#ff3b30', { at: [0.47, 0.27, z * 0.14] }).ball([0.05, 0.05, 0.05], '#fff1d6', { at: [0.55, 0.27, z * 0.14] });
    for (let i = 0; i < 4; i++) s.arm([[0.1 - i * 0.12, 0.2, z * 0.1], [0.12 - i * 0.12, 0.13, z * 0.24], [0.12 - i * 0.12, 0, z * 0.28]], 0.02, 0.009, i % 2 ? '#ff8a3c' : '#ffd23f');
    s.arm([[0.3, 0.33, z * 0.03], [0.5, 0.46, z * 0.09], [0.56, 0.68, z * 0.2]], 0.011, 0.004, '#ff4f7b', { sway: 0.012 });
    s.fin([[0, 0], [0.12, 0.1], [0.2, 0.02], [0.1, -0.05]], '#ffd23f', { at: [0.28, 0.34, z * 0.1], rot: [z * 1.0, 0, 0] });
  }
  return s;
}

function gardener(): Sculpt {
  return S()
    .body([[-0.42, 0.07], [-0.2, 0.17], [0.08, 0.25], [0.32, 0.2], [0.46, 0.09]], '#1fb7a6', '#ffd17a', {
      soft: 0.7, paint: (x, y) => (Math.sin(x * 40) * Math.sin(y * 7 + 1) > 0.72 ? '#ff6fa3' : x > 0.36 ? '#ffe08a' : null),
    })
    .fin([[0, 0.06], [-0.18, 0.2], [-0.32, 0.25], [-0.24, 0], [-0.32, -0.25], [-0.18, -0.2], [0, -0.06]], (_x, y) => (Math.abs(y) > 0.14 ? '#ff6fa3' : '#ffd23f'), { at: [-0.4, 0, 0] })
    .fin([[-0.34, 0], [-0.3, 0.12], [0, 0.15], [0.2, 0.1], [0.26, 0]], '#ff8f5a', { at: [-0.02, 0.2, 0] })
    .fin([[-0.24, 0], [-0.22, -0.12], [0, -0.1], [0.08, 0]], '#ff8f5a', { at: [-0.06, -0.2, 0] })
    .pectorals([[0, 0], [-0.04, 0.16], [-0.2, 0.18], [-0.12, 0]], '#ffd23f', [0.16, -0.03, 0.14], 0.5, { sway: 0.02 })
    .ball([0.075, 0.045, 0.07], '#fff8ea', { at: [0.46, 0.035, 0] }).ball([0.065, 0.04, 0.06], '#fff8ea', { at: [0.455, -0.045, 0] })
    .eyes(0.3, 0.09, 0.115, 0.055, '#2b1030').swim(0.07);
}

function nautilus(): Sculpt {
  const s = S();
  for (let i = 0; i < 30; i++) {
    const t = i / 29, a = -0.4 + t * TAU * 1.05, r = 0.32 * Math.pow(1 - t * 0.86, 1.05), d = 0.24 * (1 - t * 0.9);
    s.ball([r, r, r * 0.68], (_x, y) => (i % 4 < 2 && y > -r * 0.35 ? '#c9512f' : '#fff4e0'), { at: [-0.16 + Math.cos(a) * d * 0.8, 0.02 + Math.sin(a) * d, 0] }, 14);
  }
  s.ball([0.13, 0.17, 0.14], '#f7e6d0', { at: [0.2, -0.06, 0] }).fin([[0, 0], [0.24, 0.1], [0.3, 0.24], [0.02, 0.3]], '#d9683f', { at: [0.02, 0.04, 0], thick: 0.2 });
  s.eyes(0.22, 0.0, 0.12, 0.06, '#3a1604', '#fff7c9');
  for (let i = 0; i < 16; i++) {
    const y = -0.2 + (i % 4) * 0.05, z = (Math.floor(i / 4) - 1.5) * 0.055;
    s.arm([[0.28, y, z], [0.42, y - 0.03, z * 1.8], [0.54 + (i % 3) * 0.03, y - 0.1 + (i % 2) * 0.07, z * 2.3]], 0.018, 0.006, i % 2 ? '#ffb48f' : '#f39a7c', { sway: 0.018 });
  }
  // Coral crown
  coralTree(s, [-0.2, 0.32, 0], 0.32, '#ff6f61', 3);
  return s;
}

/** Branching coral, used on creatures, buildings and tiles alike. */
export function coralTree(s: Sculpt, at: Vec, h: number, color: string, seed = 1, glow = 0): Sculpt {
  const tip = new THREE.Color(color).lerp(new THREE.Color('#fff2dd'), 0.6).getStyle();
  const branch = (p: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number, k: number) => {
    const q = p.clone().addScaledVector(dir, len);
    const mid = p.clone().lerp(q, 0.5).add(new THREE.Vector3(Math.sin(k * 5) * len * 0.12, 0, Math.cos(k * 7) * len * 0.12));
    s.arm([p.toArray() as Vec, mid.toArray() as Vec, q.toArray() as Vec], r, r * 0.72, depth ? color : tip, { glow }, 4, 6);
    if (!depth) { s.ball(r * 1.05, tip, { at: q.toArray() as Vec, glow }, 7); return; }
    for (let i = 0; i < 3 - (depth === 1 ? 1 : 0); i++) {
      const a = k * 2.1 + i * 2.2, d = dir.clone().add(new THREE.Vector3(Math.cos(a) * 0.75, 0.25, Math.sin(a) * 0.75)).normalize();
      branch(q, d, len * 0.68, r * 0.72, depth - 1, k * 1.7 + i + 1);
    }
  };
  branch(new THREE.Vector3(...at), new THREE.Vector3(0, 1, 0), h * 0.42, h * 0.11, 2, seed);
  return s;
}

function bonewhale(): Sculpt {
  const s = S(), bone = '#f3ead2', dark = '#c9b894';
  // Spine
  for (let i = 0; i < 17; i++) {
    const t = i / 16, x = 0.22 - t * 0.98, y = 0.1 - t * t * 0.1, r = 0.055 * (1 - t * 0.55);
    s.ball([r, r, r], i % 2 ? bone : dark, { at: [x, y, 0] }, 8).cone(r * 0.6, r * 2.8, bone, { at: [x, y + r * 1.7, 0], rot: [0, 0, 0.4] }, 5);
  }
  for (let i = 0; i < 8; i++) {
    const x = 0.12 - i * 0.075, k = Math.sin(((i + 2) / 10) * Math.PI) * 0.34;
    for (const z of [-1, 1]) s.arm([[x, 0.1, z * 0.02], [x - 0.02, 0.08, z * k * 0.8], [x - 0.05, -0.12, z * k * 0.95], [x - 0.02, -0.28, z * k * 0.35]], 0.02, 0.011, bone);
  }
  // Skull
  s.body([[0.16, 0.12, 0.13], [0.32, 0.17, 0.18], [0.55, 0.1, 0.13], [0.86, 0.035, 0.06]], bone, dark, { at: [0, 0.1, 0], bend: x => -(x - 0.2) * 0.1 });
  for (const z of [-1, 1]) {
    s.arm([[0.24, -0.02, z * 0.16], [0.5, -0.13, z * 0.17], [0.86, -0.06, z * 0.04]], 0.034, 0.02, bone);
    s.ball([0.055, 0.05, 0.03], '#1a0f14', { at: [0.36, 0.13, z * 0.165] }, 10).ball(0.025, '#ff6f61', { at: [0.37, 0.13, z * 0.185], glow: 2 }, 8);
    s.arm([[0.12, -0.04, z * 0.16], [0.02, -0.18, z * 0.32], [-0.14, -0.26, z * 0.46]], 0.03, 0.02, bone);
    for (let f = -1; f <= 1; f++) s.arm([[-0.12, -0.25, z * 0.44], [-0.22, -0.28, z * (0.52 + f * 0.05)], [-0.33, -0.3, z * (0.56 + f * 0.1)]], 0.014, 0.007, bone);
    s.arm([[-0.74, 0.0, 0], [-0.86, 0.02, z * 0.12], [-0.92, 0.04, z * 0.3]], 0.026, 0.008, bone);
  }
  const reds = ['#ff6f61', '#ff9d5c', '#e84f8a', '#ffc36b'];
  [[0.3, 0.26, 0.04], [0.02, 0.14, -0.05], [-0.2, 0.12, 0.05], [-0.42, 0.08, -0.03], [0.48, 0.16, -0.06], [-0.6, 0.04, 0.02]].forEach((p, i) => coralTree(s, p as Vec, 0.3 - (i % 3) * 0.05, reds[i % 4], i + 1, 0.12));
  for (let i = 0; i < 7; i++) s.arm([[0.1 - i * 0.09, 0.0, 0.2], [0.1 - i * 0.09, -0.12, 0.24], [0.08 - i * 0.09, -0.26, 0.22]], 0.011, 0.004, '#5fbf7a', { sway: 0.02 });
  return s;
}

export function anemone(s: Sculpt, at: Vec, r: number, color = '#ff8ad8', tip = '#fff0a8'): Sculpt {
  s.rod(r * 0.8, r * 0.95, r * 0.8, '#b3427f', { at: [at[0], at[1] + r * 0.4, at[2]] }, 12);
  for (let ringN = 0; ringN < 3; ringN++) around(5 + ringN * 4, a => {
    const d = r * (0.2 + ringN * 0.32), lean = 0.3 + ringN * 0.45;
    const x = at[0] + Math.cos(a) * d, z = at[2] + Math.sin(a) * d, y = at[1] + r * 0.78, h = r * (1.35 - ringN * 0.18);
    s.arm([[x, y, z], [x + Math.cos(a) * r * lean * 0.4, y + h * 0.6, z + Math.sin(a) * r * lean * 0.4], [x + Math.cos(a) * r * lean, y + h, z + Math.sin(a) * r * lean]], r * 0.1, r * 0.075, color, { sway: r * 0.12 }, 6, 6);
    s.ball(r * 0.1, tip, { at: [x + Math.cos(a) * r * lean, y + h, z + Math.sin(a) * r * lean], glow: 0.55, sway: r * 0.12 }, 7);
  }, ringN * 0.4);
  return s;
}

function clownfish(): Sculpt {
  return S()
    .body([[-0.4, 0.06], [-0.2, 0.15], [0.06, 0.22], [0.3, 0.17], [0.45, 0.05]], '#ff7a14', '#ffa03c', {
      paint: x => {
        for (const [c, w] of [[0.24, 0.045], [-0.03, 0.055], [-0.29, 0.03]]) { const d = Math.abs(x - c); if (d < w) return '#ffffff'; if (d < w + 0.022) return '#1b1206'; }
        return null;
      },
    })
    .fin(FAN, (x, _y) => (x < -0.2 ? '#1b1206' : '#ff8a24'), { at: [-0.38, 0, 0] })
    .fin([[-0.28, 0], [-0.24, 0.13], [-0.08, 0.1], [0.06, 0.15], [0.2, 0]], (_x, y) => (y > 0.1 ? '#1b1206' : '#ff8a24'), { at: [-0.02, 0.17, 0] })
    .fin([[-0.2, 0], [-0.18, -0.12], [-0.02, -0.12], [0.04, 0]], (_x, y) => (y < -0.08 ? '#1b1206' : '#ff8a24'), { at: [-0.06, -0.17, 0] })
    .pectorals([[0, 0], [-0.03, 0.15], [-0.17, 0.17], [-0.13, 0]], (_x, y) => (y > 0.13 ? '#1b1206' : '#ff8a24'), [0.12, -0.05, 0.12], 0.4, { sway: 0.02 })
    .eyes(0.35, 0.055, 0.08, 0.052).swim(0.08);
}
function keeper(): Sculpt { return anemone(S(), [-0.05, -0.44, 0], 0.2).put(clownfish(), [0.05, 0.12, 0], 0.95); }

function manta(): Sculpt {
  const s = S(), top = '#24344f', belly = '#f4f7fb';
  // Wings: a flat diamond bent downward at the tips.
  const g = new THREE.BufferGeometry(), pos: number[] = [], N = 14, M = 9;
  const pt = (i: number, j: number, up: number): Vec => {
    const v = (i / N) * 2 - 1, a = Math.abs(v), chord = 0.62 * Math.pow(1 - a, 0.7) + 0.03, x0 = 0.34 - a * 0.42 + (a > 0.6 ? -(a - 0.6) * 0.3 : 0);
    const u = j / M, x = x0 - u * chord, t = 0.1 * Math.pow(1 - a, 1.5) * Math.sin(Math.PI * Math.min(1, u * 1.05)) + 0.006;
    return [x, up * t + 0.16 * Math.sin(a * 2.4) - a * a * 0.12, v * 0.78];
  };
  for (const up of [1, -1]) for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = pt(i, j, up), b = pt(i + 1, j, up), c = pt(i, j + 1, up), d = pt(i + 1, j + 1, up);
    pos.push(...(up > 0 ? [...a, ...b, ...c, ...b, ...d, ...c] : [...a, ...c, ...b, ...b, ...c, ...d]));
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const half = pos.length / 6;
  let k = 0;
  s.add(g, (x, _y, z) => (k++ < half ? (Math.abs(Math.abs(z) - 0.2) < 0.07 && x > 0.05 ? '#dfe8f2' : top) : belly), { sway: (_x, _y, z) => Math.abs(z) * 0.05 });
  s.arm([[-0.26, 0.02, 0], [-0.6, 0.05, 0], [-1.0, 0.0, 0]], 0.022, 0.004, top, { sway: 0.03 });
  for (const z of [-1, 1]) {
    s.arm([[0.3, 0.02, z * 0.13], [0.44, 0.0, z * 0.13], [0.5, -0.05, z * 0.08]], 0.036, 0.018, top);
    s.eye([0.27, 0.05, z * 0.2], 0.036, z);
  }
  coralTree(s, [-0.05, 0.09, 0.05], 0.17, '#ff6f61', 2).put(S().ball(0.02, '#ffd98a'), [0, 0, 0]);
  coralTree(s, [0.06, 0.09, -0.06], 0.13, '#ffb35c', 4);
  return s;
}

function cathedral(): Sculpt {
  const s = S(), shell = '#e0855a';
  for (const z of [-1, 1]) for (let i = 0; i < 4; i++) {
    const a = (i - 1.5) * 0.52 + 0.1, dx = Math.sin(a), dz = Math.cos(a) * z;
    s.arm([[dx * 0.12, 0.5, dz * 0.12], [dx * 0.42, 0.8, dz * 0.42], [dx * 0.62, 0.42, dz * 0.62], [dx * 0.78, 0, dz * 0.74]], 0.04, 0.012, (_x, y) => (Math.sin(y * 40) > 0.4 ? '#ffd9b0' : shell));
  }
  s.ball([0.24, 0.17, 0.2], shell, { at: [0, 0.52, 0] });
  for (const z of [-1, 1]) {
    s.eye([0.23, 0.56, z * 0.06], 0.035, z);
    s.arm([[0.2, 0.46, z * 0.1], [0.42, 0.36, z * 0.2], [0.5, 0.5, z * 0.14]], 0.035, 0.03, shell).cone(0.035, 0.16, '#ffd9b0', { at: [0.55, 0.57, z * 0.12], rot: [0, 0, -0.5] }, 6);
  }
  // Coral spires and a rose window
  for (const [x, z, h] of [[0, 0, 0.5], [-0.13, 0.1, 0.34], [-0.13, -0.1, 0.34], [0.1, 0.11, 0.28], [0.1, -0.11, 0.28]]) {
    s.rod(0.065, 0.045, h, '#ff6f61', { at: [x, 0.62 + h / 2, z] }, 6).cone(0.06, 0.18, '#ffb3a1', { at: [x, 0.62 + h + 0.08, z] }, 6).ball(0.018, '#fff0a8', { at: [x, 0.8 + h, z], glow: 1.3 }, 6);
  }
  s.ring(0.06, 0.014, '#ffb3a1', { at: [0.065, 0.92, 0], rot: [0, Math.PI / 2, 0] }).ball([0.012, 0.05, 0.05], '#8ff3ff', { at: [0.06, 0.92, 0], glow: 1.3 }, 10);
  return s;
}

// ------------------------------------------------------------- The Current

interface SharkOpts { top: string; belly: string; len?: number; fat?: number; head?: (s: Sculpt) => void; eye?: string; teeth?: boolean; paint?: (x: number, a: number) => string | null; snout?: number }
function shark(o: SharkOpts): Sculpt {
  const L = o.len ?? 1, f = o.fat ?? 1, n = o.snout ?? 0.52;
  const s = S().body([[-0.55 * L, 0.03 * f], [-0.32 * L, 0.08 * f, 0.06 * f], [0, 0.17 * f, 0.13 * f], [0.28, 0.14 * f, 0.13 * f], [n, 0.02]], o.top, o.belly, { soft: 0.22, paint: o.paint });
  s.fin([[0.02, 0.02], [-0.12, 0.24], [-0.24, 0.38], [-0.2, 0.12], [-0.12, 0], [-0.22, -0.2], [-0.08, -0.12], [0.02, -0.02]], o.top, { at: [-0.52 * L, 0.01, 0] })
    .fin([[0.12, 0], [-0.02, 0.2], [-0.1, 0.23], [-0.08, 0.06], [-0.12, 0]], o.top, { at: [0, 0.15 * f, 0] })
    .fin([[0.05, 0], [-0.03, 0.08], [-0.07, 0]], o.top, { at: [-0.34 * L, 0.07 * f, 0] })
    .pectorals([[0.06, 0], [-0.06, 0.24], [-0.17, 0.3], [-0.12, 0.08], [-0.1, 0]], o.top, [0.14, -0.07 * f, 0.09 * f], 0.35);
  for (const z of [-1, 1]) for (let i = 0; i < 4; i++) s.box(0.008, 0.08 * f, 0.004, '#22242c', { at: [0.2 - i * 0.028, 0.0, z * 0.128 * f], rot: [0, 0, 0.12] });
  s.eyes(0.33, 0.045 * f, 0.105 * f, 0.034, '#0a0a0f', o.eye ?? '#f7f1d0');
  if (o.teeth !== false) for (let i = 0; i < 7; i++) {
    const a = (i / 6 - 0.5) * 2.4;
    s.cone(0.013, 0.045, '#ffffff', { at: [0.25 + Math.cos(a) * 0.12, -0.085 * f, Math.sin(a) * 0.085], rot: [Math.PI, 0, 0] }, 4);
  }
  o.head?.(s);
  return s.swim(0.09);
}

function frenzied(): Sculpt {
  const dog = shark({ top: '#8d99a8', belly: '#f2f4f5', fat: 0.8, paint: (x, y) => (y > 0.2 && Math.sin(x * 33) * Math.sin(y * 11) > 0.7 ? '#e9eef2' : null) });
  const bonito = S().body([[-0.42, 0.02], [-0.2, 0.1], [0.08, 0.17], [0.32, 0.12], [0.46, 0.02]], '#c22f49', '#ffe6e2', { soft: 0.15, paint: (x, y) => (y < -0.1 && y > -0.75 && Math.sin((x + y * 0.12) * 60) > 0.75 ? '#8a1f33' : null) })
    .fin(FORK, '#8a1f33', { at: [-0.4, 0, 0], scale: 1.1 }).fin([[-0.05, 0], [-0.03, 0.14], [0.08, 0.1], [0.12, 0]], '#8a1f33', { at: [0.02, 0.15, 0] }).eyes(0.33, 0.03, 0.06, 0.036).swim(0.12);
  const remora = S().body([[-0.45, 0.02], [-0.15, 0.06], [0.2, 0.08], [0.42, 0.04]], '#3b3440', '#a08f9c').box(0.24, 0.02, 0.1, '#ffb8a8', { at: [0.26, 0.085, 0] }).fin(FAN, '#3b3440', { at: [-0.43, 0, 0], scale: 0.7 }).eyes(0.34, 0.0, 0.05, 0.028).swim(0.12);
  return S().put(dog, [0.1, 0.06, 0], 0.86).put(bonito, [-0.18, 0.24, 0.24], 0.52).put(bonito, [-0.12, -0.12, -0.26], 0.5).put(remora, [-0.02, -0.16, 0.12], 0.42);
}

function moray(): Sculpt {
  const s = S(), P: Vec[] = [[-0.62, 0.12, 0.22], [-0.4, 0.14, -0.2], [-0.1, 0.14, 0.2], [0.1, 0.34, 0.0], [0.24, 0.5, 0], [0.42, 0.5, 0]];
  let i = 0;
  s.arm(P, 0.05, 0.105, () => (Math.sin(i++ * 0.61) * Math.cos(i * 0.093) > 0.35 ? '#ffd23f' : '#3f6b2a'), { sway: 0.012 }, 34, 12);
  const f: Vec[] = P.map(([x, y, z]) => [x, y + 0.075, z]);
  s.arm(f, 0.035, 0.05, '#e0364f', { sway: 0.012 }, 30, 4);
  s.body([[0.36, 0.1, 0.09], [0.5, 0.11, 0.09], [0.68, 0.05, 0.05], [0.76, 0.02, 0.025]], '#4d7d33', '#ffd23f', { at: [0, 0.53, 0] });
  s.body([[0.38, 0.06, 0.08], [0.54, 0.05, 0.065], [0.7, 0.02, 0.03]], '#4d7d33', '#ffd23f', { at: [0, 0.42, 0], bend: x => -(x - 0.38) * 0.35 });
  s.ball([0.13, 0.05, 0.05], '#a3122c', { at: [0.54, 0.45, 0] }, 10);
  for (const z of [-1, 1]) {
    for (let k = 0; k < 4; k++) s.cone(0.011, 0.055, '#ffffff', { at: [0.54 + k * 0.05, 0.465, z * (0.05 - k * 0.008)], rot: [Math.PI, 0, 0] }, 4).cone(0.01, 0.045, '#ffffff', { at: [0.52 + k * 0.045, 0.43 - k * 0.012, z * (0.045 - k * 0.006)] }, 4);
    s.eye([0.55, 0.58, z * 0.065], 0.034, z, '#0a0a0f', '#ffef9c');
  }
  s.rock(0.18, '#6d5a63', { at: [-0.34, 0.06, 0.02] }, 2).rock(0.14, '#83707a', { at: [0.1, 0.05, -0.16] }, 5);
  return s;
}

function sailfish(): Sculpt {
  const s = S().body([[-0.5, 0.025], [-0.25, 0.08], [0.06, 0.13], [0.3, 0.1], [0.42, 0.04], [0.8, 0.006]], '#1c3f94', '#eef4ff', { soft: 0.2, paint: (x, y) => (y < 0.35 && y > -0.4 && Math.sin(x * 48) > 0.72 && x < 0.3 ? '#6fb4ff' : null) });
  s.fin([[0.28, 0], [0.24, 0.26], [0.08, 0.44], [-0.08, 0.4], [-0.2, 0.42], [-0.32, 0.22], [-0.34, 0]], (x, y) => (Math.sin(x * 60) > 0.55 ? '#101f52' : y > 0.3 ? '#e0364f' : '#3b62d6'), { at: [0, 0.1, 0], sway: 0.018 });
  s.fin([[0, 0.02], [-0.1, 0.28], [-0.22, 0.42], [-0.14, 0], [-0.22, -0.42], [-0.1, -0.28], [0, -0.02]], '#1c3f94', { at: [-0.47, 0, 0] })
    .fin([[0.05, 0], [-0.02, -0.12], [-0.1, 0]], '#1c3f94', { at: [-0.2, -0.08, 0] })
    .pectorals([[0, 0], [-0.1, 0.13], [-0.24, 0.16], [-0.12, 0.02]], '#e0364f', [0.2, -0.05, 0.07], 0.2)
    .eyes(0.36, 0.025, 0.05, 0.036);
  // A herald's pennant on the bill
  s.plate([[0, 0], [-0.17, 0.035], [-0.12, 0.075], [-0.17, 0.12], [0, 0.13]], '#e0364f', { at: [0.62, 0.0, 0], sway: 0.012 });
  return s.swim(0.07);
}

function goblin(): Sculpt {
  return shark({
    top: '#d98a94', belly: '#ffe1dc', fat: 1.0, snout: 0.44, eye: '#fff5b8', teeth: false,
    head: s => {
      s.plate([[0, -0.03], [0.42, 0.02], [0.4, 0.06], [0, 0.12]], '#c97380', { at: [0.32, 0.03, 0], thick: 0.09 });
      // Jaws thrown forward
      s.body([[0.24, 0.05, 0.08], [0.42, 0.06, 0.075], [0.56, 0.03, 0.05]], '#b5495c', '#8d2d42', { at: [0, -0.09, 0], bend: x => -(x - 0.24) * 0.2 });
      for (const z of [-1, 1]) for (let k = 0; k < 6; k++) {
        s.cone(0.012, 0.08, '#ffffff', { at: [0.38 + k * 0.035, -0.09, z * (0.06 - k * 0.006)], rot: [Math.PI, 0, 0.25] }, 4);
        s.cone(0.011, 0.07, '#ffffff', { at: [0.37 + k * 0.033, -0.13, z * (0.055 - k * 0.005)], rot: [0, 0, -0.25] }, 4);
      }
    },
  });
}

function kraken(): Sculpt {
  const s = S().body([[-0.72, 0.05, 0.05], [-0.45, 0.13, 0.12], [-0.05, 0.25, 0.22], [0.3, 0.28, 0.23], [0.58, 0.27, 0.21], [0.68, 0.17, 0.14]], '#3d4a5c', '#8b98a6', {
    soft: 0.6, paint: (x, y) => (y > -0.4 && Math.sin(x * 38 + y * 9) > 0.93 ? '#e9dfcf' : null),
  });
  s.arm([[0.62, -0.23, 0], [0.4, -0.29, 0], [0.12, -0.23, 0]], 0.025, 0.05, '#c9b8b0');
  for (const z of [-1, 1]) {
    for (let k = 0; k < 8; k++) s.cone(0.013, 0.05, '#ffffff', { at: [0.58 - k * 0.055, -0.235, z * 0.028] }, 5);
    s.eye([0.24, -0.08, z * 0.215], 0.03, z);
    s.fin([[0, 0], [-0.08, 0.16], [-0.2, 0.36], [-0.3, 0.34], [-0.22, 0.06]], '#3d4a5c', { at: [-0.7, 0.02, 0], rot: [z * Math.PI / 2, 0, 0], thick: 0.035 });
    // Sucker scars
    for (let k = 0; k < 3; k++) s.ring(0.04 - k * 0.006, 0.008, '#e9b7ad', { at: [0.5 - k * 0.12, 0.06 + (k % 2) * 0.08, z * (0.215 + k * 0.006)] });
  }
  s.pectorals([[0, 0], [-0.04, 0.16], [-0.16, 0.2], [-0.16, 0]], '#33404f', [0.16, -0.14, 0.19], 0.4).fin([[0.08, 0], [-0.04, 0.07], [-0.12, 0]], '#33404f', { at: [-0.36, 0.13, 0] });
  // Kraken arm trailing from the jaw
  s.arm([[0.42, -0.26, 0.03], [0.5, -0.4, 0.12], [0.36, -0.5, 0.06], [0.2, -0.44, -0.08], [0.12, -0.54, -0.12]], 0.045, 0.012, '#e0364f', { sway: 0.02 }, 18);
  for (let k = 0; k < 6; k++) s.ball(0.014, '#ffd0c9', { at: [0.48 - k * 0.05, -0.43 - Math.sin(k) * 0.05, 0.12 - k * 0.035] }, 6);
  s.arm([[-0.1, 0.24, -0.1], [-0.12, 0.44, -0.12]], 0.012, 0.012, '#8a5a34').cone(0.03, 0.08, '#cfd8df', { at: [-0.1, 0.22, -0.1], rot: [Math.PI, 0, 0] }, 6);
  return s.swim(0.05);
}

function needlefish(): Sculpt {
  const one = S().body([[-0.5, 0.012], [-0.2, 0.04], [0.15, 0.05], [0.34, 0.03], [0.7, 0.004]], '#2f8f8a', '#effffb', { soft: 0.2 })
    .fin(FORK, '#2f8f8a', { at: [-0.48, 0, 0], scale: 0.7 }).fin([[-0.08, 0], [-0.05, 0.07], [0.02, 0]], '#e0364f', { at: [-0.3, 0.03, 0] })
    .eyes(0.27, 0.016, 0.026, 0.024).swim(0.14);
  const s = S();
  [[0.05, 0.0, 0], [-0.1, 0.17, 0.16], [-0.08, 0.14, -0.18], [-0.05, -0.15, 0.14], [-0.14, -0.13, -0.14], [-0.2, 0.02, 0.28]].forEach(([x, y, z], i) => s.put(one, [x, y, z], 0.86 - i * 0.04));
  return s;
}

function barracuda(): Sculpt {
  const s = S().body([[-0.55, 0.03], [-0.25, 0.09], [0.1, 0.12], [0.35, 0.09], [0.6, 0.02]], '#5c7688', '#f3f8fa', { soft: 0.25, paint: (x, y) => (y > 0.05 && Math.sin(x * 44) > 0.78 ? '#2d4253' : null) });
  s.body([[0.28, 0.04, 0.05], [0.5, 0.03, 0.035], [0.66, 0.012, 0.015]], '#5c7688', '#f3f8fa', { at: [0, -0.055, 0], bend: x => -(x - 0.28) * 0.12 });
  for (const z of [-1, 1]) for (let k = 0; k < 6; k++) s.cone(0.008, 0.04, '#fff', { at: [0.4 + k * 0.034, -0.03, z * (0.03 - k * 0.003)], rot: [Math.PI, 0, 0] }, 4);
  s.fin([[0, 0.02], [-0.14, 0.2], [-0.28, 0.27], [-0.18, 0], [-0.28, -0.27], [-0.14, -0.2], [0, -0.02]], '#2d4253', { at: [-0.52, 0, 0] })
    .fin([[0.06, 0], [-0.04, 0.12], [-0.1, 0]], '#2d4253', { at: [-0.24, 0.08, 0] }).fin([[0.06, 0], [-0.04, -0.12], [-0.1, 0]], '#2d4253', { at: [-0.24, -0.08, 0] })
    .fin([[0.06, 0], [-0.02, 0.1], [-0.08, 0]], '#2d4253', { at: [0.06, 0.11, 0] })
    .eyes(0.36, 0.04, 0.055, 0.036, '#0a0a0f', '#ffd23f');
  // Courier satchel
  s.box(0.13, 0.09, 0.05, '#a4532d', { at: [0.02, -0.13, 0.0] }).box(0.14, 0.03, 0.055, '#7a3a1c', { at: [0.02, -0.095, 0] }).ball(0.014, '#ffd23f', { at: [0.02, -0.12, 0.03] }, 6).ring(0.115, 0.01, '#7a3a1c', { at: [0.02, 0, 0], rot: [0, Math.PI / 2, 0], scale: [0.72, 1.12, 1] });
  return s.swim(0.09);
}

function hammerhead(): Sculpt {
  return shark({
    top: '#5f7d74', belly: '#eef5ee', fat: 1.05, snout: 0.4, teeth: false,
    head: s => {
      s.ball([0.1, 0.045, 0.36], (_x, y) => (y > -0.01 ? '#5f7d74' : '#eef5ee'), { at: [0.42, 0.02, 0] }, 18);
      for (const z of [-1, 1]) s.ball([0.075, 0.05, 0.05], '#5f7d74', { at: [0.41, 0.02, z * 0.34] }, 10).eye([0.43, 0.03, z * 0.375], 0.03, z);
      for (let i = 0; i < 6; i++) s.cone(0.012, 0.045, '#fff', { at: [0.32, -0.075, (i - 2.5) * 0.026], rot: [Math.PI, 0, 0] }, 4);
      // Raider's harness
      s.ring(0.152, 0.014, '#8a2036', { at: [0.08, 0.0, 0], rot: [0, Math.PI / 2, 0], scale: [0.8, 1.14, 1] }).ball(0.03, '#ffd23f', { at: [0.08, 0.17, 0] }, 8);
    },
  });
}

// -------------------------------------------------------- Midnight Lantern

function jelly(bell: string, inner: string, tent: string, r = 0.26, n = 9, len = 0.55): Sculpt {
  const s = S();
  const g = new THREE.SphereGeometry(r, 18, 10, 0, TAU, 0, Math.PI * 0.56);
  s.add(g, (_x, y) => (y > r * 0.55 ? inner : bell), { glow: 0.45, scale: [1, 0.82, 1] });
  s.ball([r * 0.5, r * 0.28, r * 0.5], inner, { at: [0, r * 0.22, 0], glow: 1.1 }, 10);
  around(n, (a, i) => {
    const c = Math.cos(a) * r * 0.88, d = Math.sin(a) * r * 0.88, l = len * (0.7 + 0.3 * ((i * 7) % 5) / 4);
    s.arm([[c, -0.02, d], [c * 0.92, -l * 0.5, d * 0.92 + 0.03], [c * 0.8, -l, d * 0.8]], 0.013, 0.004, tent, { glow: 0.5, sway: 0.03 }, 8, 5);
  });
  around(4, a => s.arm([[Math.cos(a) * r * 0.25, 0.02, Math.sin(a) * r * 0.25], [Math.cos(a) * r * 0.35, -len * 0.3, Math.sin(a) * r * 0.35], [Math.cos(a) * r * 0.15, -len * 0.62, Math.sin(a) * r * 0.15]], 0.035, 0.01, inner, { glow: 0.4, sway: 0.03 }, 8, 5));
  return s;
}
function acolyte(): Sculpt {
  const squid = S().body([[-0.4, 0.02, 0.02], [-0.2, 0.12, 0.12], [0.1, 0.1, 0.1]], '#c9e6ff', '#ffffff', { glow: 0.35 }).eyes(0.15, 0, 0.07, 0.045, '#3b1f73', '#8ffcff');
  around(6, a => squid.arm([[0.2, Math.sin(a) * 0.04, Math.cos(a) * 0.04], [0.42, Math.sin(a) * 0.1, Math.cos(a) * 0.1]], 0.014, 0.004, '#a98bff', { sway: 0.02, glow: 0.4 }));
  return S().put(jelly('#b79bff', '#eafcff', '#c9b6ff'), [0.08, 0.16, 0], 1).put(jelly('#8fd8ff', '#ffffff', '#a8e6ff', 0.16, 7, 0.36), [-0.32, 0.02, 0.2], 1).put(squid, [-0.22, 0.2, -0.26], 0.6);
}

function cuttlefish(): Sculpt {
  const s = S();
  s.body([[-0.5, 0.03, 0.05], [-0.25, 0.14, 0.19], [0.05, 0.15, 0.19], [0.22, 0.11, 0.13], [0.34, 0.1, 0.11]], '#7a4fc9', '#f0dcff', { paint: (x, y) => (y > 0 && Math.sin(x * 34 + Math.sin(y * 6) * 2) > 0.45 ? '#f1c27d' : null) });
  for (const z of [-1, 1]) {
    const pts: [number, number][] = [[0.2, 0]];
    for (let i = 0; i <= 8; i++) pts.push([0.18 - i * 0.082, 0.09 + (i % 2) * 0.035]);
    pts.push([-0.52, 0]);
    s.fin(pts, '#d7b8ff', { at: [0, 0, z * 0.14], rot: [z * Math.PI / 2, 0, 0], sway: 0.03, thick: 0.012 });
    s.ball([0.06, 0.055, 0.035], '#ffe58a', { at: [0.26, 0.05, z * 0.1], glow: 0.35 }, 10).box(0.075, 0.016, 0.02, '#170a2b', { at: [0.265, 0.05, z * 0.13] });
  }
  for (let i = 0; i < 8; i++) {
    const z = (i % 4 - 1.5) * 0.045, y = i < 4 ? 0.03 : -0.04;
    s.arm([[0.32, y, z], [0.46, y - 0.02, z * 1.5], [0.58, y - 0.1 + (i % 3) * 0.03, z * 1.7]], 0.028, 0.008, i % 2 ? '#9a6fe0' : '#7a4fc9', { sway: 0.016 });
  }
  // Veil
  s.fin([[0.08, 0], [0.02, 0.16], [-0.18, 0.24], [-0.44, 0.16], [-0.6, 0.0], [-0.3, 0.06]], '#c9f7ff', { at: [0.16, 0.1, 0], sway: 0.03, glow: 0.35, thick: 0.01 });
  return s;
}

function vampire(): Sculpt {
  const s = S();
  s.ball([0.22, 0.24, 0.22], '#6d1230', { at: [0, 0.24, 0] }, 16);
  for (const z of [-1, 1]) {
    s.fin([[0, 0], [0.06, 0.12], [0.2, 0.14], [0.16, -0.02]], '#a51f49', { at: [-0.03, 0.4, z * 0.1], rot: [z * 0.9, z * -1.2, 0.3], sway: 0.02 });
    s.ball(0.075, '#7fe4ff', { at: [0.17, 0.24, z * 0.12], glow: 1.0 }, 12).ball(0.04, '#0a1030', { at: [0.225, 0.245, z * 0.145] }, 8);
  }
  // Cloak: webbed arms
  const g = new THREE.BufferGeometry(), pos: number[] = [], N = 40, M = 7;
  const pt = (i: number, j: number): Vec => {
    const a = (i / N) * TAU, t = j / M, scallop = 0.5 + 0.5 * Math.cos(a * 8), r = 0.13 + t * 0.36 + t * t * 0.06 * scallop;
    return [Math.cos(a) * r, 0.14 - t * 0.42 * (0.78 + 0.22 * scallop) - t * t * 0.06, Math.sin(a) * r];
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = pt(i, j), b = pt(i + 1, j), c = pt(i, j + 1), d = pt(i + 1, j + 1); pos.push(...a, ...c, ...b, ...b, ...c, ...d); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  s.add(g, (_x, y) => (y < -0.1 ? '#2b0716' : '#7d1738'), { sway: (_x, y) => Math.max(0, -y) * 0.05 });
  around(8, a => {
    for (let k = 1; k < 4; k++) s.cone(0.012, 0.05, '#ffb3c4', { at: [Math.cos(a) * (0.16 + k * 0.1), 0.05 - k * 0.1, Math.sin(a) * (0.16 + k * 0.1)], rot: [0, 0, 0] }, 4);
    s.ball(0.02, '#8ffcff', { at: [Math.cos(a) * 0.56, -0.36, Math.sin(a) * 0.56], glow: 1.8 }, 7);
  });
  return s;
}

function angler(): Sculpt {
  const s = S().body([[-0.42, 0.05, 0.04], [-0.24, 0.17, 0.12], [0.02, 0.32, 0.24], [0.26, 0.3, 0.24], [0.38, 0.2, 0.17]], '#3a2a52', '#6d4f80', { paint: (x, y) => (Math.sin(x * 31 + 2) * Math.sin(y * 13) > 0.85 ? '#5d4775' : null) });
  s.ball([0.14, 0.16, 0.19], '#1a0712', { at: [0.31, -0.03, 0] }, 14);
  s.body([[0.02, 0.09, 0.2], [0.24, 0.09, 0.22], [0.46, 0.05, 0.13]], '#4a3666', '#6d4f80', { at: [0, -0.24, 0], bend: x => x * 0.12 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.5, x = 0.24 + Math.cos(a) * 0.17, z = Math.sin(a) * 0.17, h = 0.11 + (i % 2) * 0.07;
    s.cone(0.015, h, '#f2f6e8', { at: [x, 0.13 - h / 2, z], rot: [Math.PI, 0, 0] }, 5).cone(0.015, h * 0.95, '#f2f6e8', { at: [x + 0.035, -0.17 + h / 2, z * 0.95] }, 5);
  }
  s.fin(FAN, '#574070', { at: [-0.4, 0, 0], scale: 1.15 }).fin([[-0.14, 0], [-0.12, 0.13], [0.02, 0.1], [0.06, 0]], '#574070', { at: [-0.18, 0.2, 0] })
    .pectorals([[0, 0], [-0.03, 0.14], [-0.16, 0.16], [-0.12, 0]], '#574070', [-0.02, -0.1, 0.21], 0.3, { sway: 0.02 })
    .eyes(0.24, 0.2, 0.15, 0.045, '#0a0a0f', '#c8f5ff');
  s.arm([[0.12, 0.3, 0], [0.24, 0.56, 0], [0.5, 0.62, 0], [0.6, 0.46, 0]], 0.022, 0.01, '#6d4f80', { sway: 0.012 }).ball(0.075, '#8ffcff', { at: [0.61, 0.41, 0], glow: 2.6, sway: 0.012 }, 12);
  around(6, a => s.cone(0.012, 0.08, '#e6ffff', { at: [0.61 + Math.cos(a) * 0.07, 0.41 + Math.sin(a) * 0.07, 0], rot: [0, 0, a - Math.PI / 2], glow: 1.5, sway: 0.012 }, 4));
  return s.swim(0.06);
}

function gulper(): Sculpt {
  const s = S();
  s.arm([[-0.9, 0.3, 0.3], [-0.78, 0.0, -0.18], [-0.46, -0.08, 0.16], [-0.16, 0.02, 0.0], [0.08, 0.06, 0]], 0.008, 0.11, '#1c1730', { sway: 0.025 }, 34, 10);
  // Vast hinged mouth
  s.body([[-0.05, 0.1, 0.1], [0.2, 0.14, 0.17], [0.5, 0.09, 0.15], [0.7, 0.03, 0.07]], '#241d3d', '#43306b', { at: [0, 0.16, 0], bend: x => x * 0.24 });
  const g = new THREE.SphereGeometry(0.36, 22, 12, 0, TAU, Math.PI * 0.42, Math.PI * 0.58);
  s.add(g, (_x, y) => (y > 0.0 ? '#6a3fa8' : '#2a2047'), { at: [0.3, 0.0, 0], scale: [1.05, 0.98, 0.66], rot: [0, 0, -0.12], sway: 0.01 });
  s.ball([0.3, 0.03, 0.19], '#0c0716', { at: [0.32, 0.06, 0] }, 16).ball([0.09, 0.05, 0.09], '#8ffcff', { at: [0.28, -0.02, 0], glow: 1.8 }, 12);
  around(18, a => s.cone(0.012, 0.055, '#e8e2ff', { at: [0.31 + Math.cos(a) * 0.35, 0.1, Math.sin(a) * 0.22] }, 4));
  s.eyes(0.54, 0.35, 0.09, 0.03, '#0a0a0f', '#8ffcff');
  s.ball(0.045, '#ff5fae', { at: [-0.91, 0.32, 0.31], glow: 2.4 }, 10);
  for (let i = 0; i < 9; i++) s.ball(0.013, '#8ffcff', { at: [0.0 - i * 0.075, 0.16 - i * 0.012, Math.sin(i * 0.9) * 0.05 + 0.04], glow: 1.8 }, 6);
  // Oracle's third eye
  s.ball([0.03, 0.05, 0.05], '#ffe58a', { at: [0.46, 0.355, 0], glow: 1.4 }, 10);
  return s;
}

function starfish(c = '#e2559b', d = '#ffd1ea'): Sculpt {
  const s = S();
  around(5, a => {
    const x = Math.cos(a), z = Math.sin(a);
    s.arm([[0, 0.1, 0], [x * 0.26, 0.1, z * 0.26], [x * 0.52, 0.05, z * 0.52]], 0.15, 0.035, c, { scale: [1, 0.72, 1] }, 10, 9);
    for (let k = 1; k < 6; k++) s.ball(0.03 - k * 0.003, d, { at: [x * k * 0.085, 0.165 - k * 0.013, z * k * 0.085], glow: 0.3 }, 7);
  });
  s.ball([0.17, 0.1, 0.17], c, { at: [0, 0.1, 0] }, 14).ball(0.045, '#8ffcff', { at: [0, 0.2, 0], glow: 1.6 }, 10);
  return s.eyes(0.12, 0.19, 0.05, 0.032);
}

function siren(): Sculpt {
  const s = S(), r = 0.36;
  s.add(new THREE.SphereGeometry(r, 24, 10, 0, TAU, 0, Math.PI * 0.5), (_x, y) => (y > r * 0.6 ? '#ffd27a' : y > r * 0.25 ? '#ff7a4d' : '#d63a52'), { at: [0, 0.18, 0], scale: [1, 0.66, 1], glow: 0.55 });
  around(8, a => s.ball([0.12, 0.05, 0.12], '#d63a52', { at: [Math.cos(a) * r * 0.88, 0.17, Math.sin(a) * r * 0.88], glow: 0.4 }, 10));
  for (let i = 0; i < 54; i++) {
    const a = i * 2.39996, q = r * (0.25 + 0.72 * Math.sqrt((i % 27) / 27)), l = 0.55 + 0.45 * ((i * 13) % 7) / 6;
    s.arm([[Math.cos(a) * q, 0.14, Math.sin(a) * q], [Math.cos(a) * q * 1.02, 0.14 - l * 0.5, Math.sin(a) * q * 1.02 + 0.03], [Math.cos(a) * q * 0.8, 0.14 - l, Math.sin(a) * q * 0.8]], 0.013, 0.004, i % 3 ? '#ffb469' : '#ff6b7f', { glow: 0.4, sway: 0.035 }, 7, 4);
  }
  s.ball([0.15, 0.09, 0.15], '#fff0c2', { at: [0, 0.2, 0], glow: 1.6 }, 12);
  return s;
}

function dumbo(): Sculpt {
  const s = S();
  s.ball([0.25, 0.28, 0.25], '#ff9d7a', { at: [0, 0.16, 0] }, 18);
  for (const z of [-1, 1]) {
    s.fin([[0, -0.05], [0.04, 0.12], [0.18, 0.22], [0.3, 0.14], [0.26, -0.02], [0.12, -0.08]], '#ffb99c', { at: [-0.02, 0.24, z * 0.2], rot: [0, -z * 1.35, 0.25], thick: 0.03, sway: 0.03 });
    s.eye([0.2, 0.13, z * 0.12], 0.06, z, '#1a0f2b');
  }
  around(8, a => s.arm([[Math.cos(a) * 0.13, -0.04, Math.sin(a) * 0.13], [Math.cos(a) * 0.28, -0.16, Math.sin(a) * 0.28], [Math.cos(a) * 0.38, -0.13, Math.sin(a) * 0.38]], 0.055, 0.014, '#ff8a66', { sway: 0.015 }));
  // Deacon's collar and censer
  s.ring(0.19, 0.03, '#f4f0ff', { at: [0, -0.01, 0], rot: [Math.PI / 2, 0, 0] });
  s.arm([[0.34, -0.12, 0.12], [0.36, -0.26, 0.12]], 0.008, 0.008, '#ffd84a').ball(0.05, '#8ffcff', { at: [0.36, -0.31, 0.12], glow: 2.2 }, 10).ring(0.052, 0.01, '#ffd84a', { at: [0.36, -0.31, 0.12], rot: [Math.PI / 2, 0, 0] });
  return s;
}

export const CREATURES: Record<string, Creature> = {
  brood: { make: brood, size: 1.0 }, shellhost: { make: shellhost, crawls: true, size: 1.05 }, shoal: { make: shoal, size: 1.2 }, choir: { make: choir, size: 1.25 },
  greatshoal: { make: greatshoal, size: 1.9, lift: 0.15 }, slugnurse: { make: slugnurse, crawls: true, size: 1.1 }, queen: { make: queen, size: 1.15 }, giant: { make: sunfish, size: 1.35, lift: 0.12 },
  polyp: { make: polyp, crawls: true, size: 1.05 }, mason: { make: mason, crawls: true, size: 1.15 }, gardener: { make: gardener, size: 1.15 }, nautilus: { make: nautilus, size: 1.25 },
  bonewhale: { make: bonewhale, size: 1.75, lift: 0.12 }, keeper: { make: keeper, size: 1.15 }, manta: { make: manta, size: 1.2 }, cathedral: { make: cathedral, crawls: true, size: 1.0 },
  frenzied: { make: frenzied, size: 1.05 }, lurker: { make: moray, crawls: true, size: 1.05 }, sailfin: { make: sailfish, size: 1.3 }, reaver: { make: goblin, size: 1.4 },
  kraken: { make: kraken, size: 1.8, lift: 0.18 }, needle: { make: needlefish, size: 1.15 }, courier: { make: barracuda, size: 1.35 }, hammerhead: { make: hammerhead, size: 1.45 },
  acolyte: { make: acolyte, size: 1.05, lift: 0.14 }, cuttle: { make: cuttlefish, size: 1.15 }, velvet: { make: vampire, size: 1.0, lift: 0.14 }, angler: { make: angler, size: 1.25 },
  gulper: { make: gulper, size: 1.7, lift: 0.18 }, fallenstar: { make: starfish, crawls: true, size: 1.05 }, sirenbell: { make: siren, size: 1.05, lift: 0.3 }, deacon: { make: dumbo, size: 1.1, lift: 0.12 },
};
export const bits = { minnow, sardine, urchin, shrimp, clownfish, starfish, jelly, shark, needlefish, moray };
