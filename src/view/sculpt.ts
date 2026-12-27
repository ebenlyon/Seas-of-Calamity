import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A small sculpting kit. Every figure is built from simple parts and merged
// into one mesh. Two extra numbers ride along on each vertex: how much it
// glows, and how much it sways when the creature swims.

export type Vec = [number, number, number];
export type Paint = string | ((x: number, y: number, z: number) => string);
export interface PartOpts { at?: Vec; rot?: Vec; scale?: Vec | number; glow?: number; sway?: number | ((x: number, y: number, z: number) => number) }

const tmp = new THREE.Color();

export class Sculpt {
  /** Lower this while sculpting small background figures to save triangles. */
  static detail = 1;
  parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, paint: Paint, o: PartOpts = {}): this {
    let geo = g.index ? g.toNonIndexed() : g;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const local = geo.attributes.position.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))),
      typeof o.scale === 'number' ? new THREE.Vector3(o.scale, o.scale, o.scale) : new THREE.Vector3(...(o.scale ?? [1, 1, 1])),
    );
    geo.applyMatrix4(m);
    const p = geo.attributes.position, n = p.count;
    const color = new Float32Array(n * 3), fx = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      tmp.set(typeof paint === 'string' ? paint : paint(local.getX(i), local.getY(i), local.getZ(i)));
      color[i * 3] = tmp.r; color[i * 3 + 1] = tmp.g; color[i * 3 + 2] = tmp.b;
      fx[i * 2] = o.glow ?? 0;
      fx[i * 2 + 1] = typeof o.sway === 'function' ? o.sway(p.getX(i), p.getY(i), p.getZ(i)) : o.sway ?? 0;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('fx', new THREE.BufferAttribute(fx, 2));
    this.parts.push(geo);
    return this;
  }

  /** Copy another sculpture in, moved and scaled. */
  put(other: Sculpt, at: Vec = [0, 0, 0], scale = 1, rot: Vec = [0, 0, 0]): this {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(scale, scale, scale));
    for (const g of other.parts) {
      const c = g.clone().applyMatrix4(m), fx = c.attributes.fx as THREE.BufferAttribute;
      for (let i = 0; i < fx.count; i++) fx.setY(i, fx.getY(i) * scale);
      this.parts.push(c);
    }
    return this;
  }

  /** Swimming sway: grows from the middle of the body to the tail. */
  swim(amount = 0.09, from = 0.15): this {
    for (const g of this.parts) {
      const p = g.attributes.position, fx = g.attributes.fx as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const t = Math.max(0, from - p.getX(i));
        fx.setY(i, fx.getY(i) + t * t * amount * 4);
      }
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    g.computeBoundingSphere();
    return g;
  }

  // ---- parts

  ball(r: number | Vec, paint: Paint, o: PartOpts = {}, detail = 14): this {
    const s: Vec = typeof r === 'number' ? [r, r, r] : r;
    const d = Math.max(5, Math.round(detail * Sculpt.detail));
    const g = new THREE.SphereGeometry(1, d, Math.max(4, Math.round(d * 0.7)));
    g.scale(...s);
    return this.add(g, paint, o);
  }
  cone(r: number, h: number, paint: Paint, o: PartOpts = {}, sides = 10): this { return this.add(new THREE.ConeGeometry(r, h, sides), paint, o); }
  rod(r0: number, r1: number, h: number, paint: Paint, o: PartOpts = {}, sides = 10): this { return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), paint, o); }
  box(w: number, h: number, d: number, paint: Paint, o: PartOpts = {}): this { return this.add(new THREE.BoxGeometry(w, h, d), paint, o); }
  ring(r: number, t: number, paint: Paint, o: PartOpts = {}, arc = Math.PI * 2): this { return this.add(new THREE.TorusGeometry(r, t, 8, 28, arc), paint, o); }
  rock(r: number, paint: Paint, o: PartOpts = {}, seed = 1): this {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.16 * Math.sin(x * 9.1 / r + seed * 3.7) * Math.cos(z * 7.3 / r + seed) + 0.1 * Math.sin(y * 8 / r + seed * 2);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return this.add(g, paint, o);
  }

  /** A body turned around the x axis. Points are [x, height, width?]; top and belly get their own color. */
  body(profile: [number, number, number?][], top: string, belly: string, o: PartOpts & { bend?: (x: number) => number; paint?: (x: number, a: number) => string | null; soft?: number } = {}): this {
    const seg = Math.max(7, Math.round(16 * Sculpt.detail)), pts = spline(profile), pos: number[] = [], idx: number[] = [], col: string[] = [];
    const cTop = new THREE.Color(top), cBelly = new THREE.Color(belly), c = new THREE.Color();
    for (const [x, h, w] of pts) for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, y = Math.sin(a);
      pos.push(x, y * h + (o.bend?.(x) ?? 0), Math.cos(a) * w);
      const own = o.paint?.(x, y);
      const soft = o.soft ?? 0.45, t = THREE.MathUtils.smoothstep(y, -soft, soft);
      col.push(own ?? `#${c.copy(cBelly).lerp(cTop, t).getHexString()}`);
    }
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + (j + 1) % seg, d = a + seg, e = b + seg;
      idx.push(a, b, d, b, e, d);
    }
    // Caps
    for (const [row, flip] of [[0, false], [n - 1, true]] as [number, boolean][]) {
      const [x] = pts[row], k = pos.length / 3;
      pos.push(x, o.bend?.(x) ?? 0, 0);
      col.push(col[row * seg]);
      for (let j = 0; j < seg; j++) { const a = row * seg + j, b = row * seg + (j + 1) % seg; idx.push(...(flip ? [k, a, b] : [k, b, a])); }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const lookup = idx.map(i => col[i]);
    let v = 0;
    return this.add(g, () => lookup[v++], o);
  }

  /** A thin fin from a 2D outline in the x-y plane. */
  fin(points: [number, number][], paint: Paint, o: PartOpts & { thick?: number } = {}): this {
    const s = new THREE.Shape();
    s.moveTo(...points[0]);
    s.splineThru(points.slice(1).concat([points[0]]).map(([x, y]) => new THREE.Vector2(x, y)));
    const t = o.thick ?? 0.018;
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, -t / 2);
    return this.add(g, paint, o);
  }
  /** A thin plate with straight edges. */
  plate(points: [number, number][], paint: Paint, o: PartOpts & { thick?: number } = {}): this {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), t = o.thick ?? 0.02;
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
    g.translate(0, 0, -t / 2);
    return this.add(g, paint, o);
  }

  /** A tapering tentacle, stalk or antenna through the given points. */
  arm(points: Vec[], r0: number, r1: number, paint: Paint, o: PartOpts = {}, seg = 12, sides = 7): this {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, seg, 1, sides, false), p = g.attributes.position, c = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) {
      curve.getPointAt(i / seg, c);
      const r = r0 + (r1 - r0) * (i / seg);
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r);
      }
    }
    g.computeVertexNormals();
    this.add(g, paint, o);
    return this;
  }

  eye(at: Vec, r: number, side = 1, iris = '#10131c', white = '#fdfbf2'): this {
    this.ball(r, white, { at }, 10);
    this.ball(r * 0.62, iris, { at: [at[0] + r * 0.28, at[1] + r * 0.05, at[2] + side * r * 0.52] }, 8);
    return this.ball(r * 0.2, '#ffffff', { at: [at[0] + r * 0.45, at[1] + r * 0.4, at[2] + side * r * 0.98], glow: 0.5 }, 6);
  }
  eyes(x: number, y: number, z: number, r: number, iris?: string, white?: string): this {
    return this.eye([x, y, z], r, 1, iris, white).eye([x, y, -z], r, -1, iris, white);
  }
  /** Mirror-image fins on both sides, swept back. */
  pectorals(points: [number, number][], paint: Paint, at: Vec, tilt = 0.7, o: PartOpts = {}): this {
    this.fin(points, paint, { ...o, at, rot: [Math.PI / 2 - tilt, 0, 0] });
    return this.fin(points, paint, { ...o, at: [at[0], at[1], -at[2]], rot: [-Math.PI / 2 + tilt, 0, 0], scale: [1, 1, 1] });
  }
}

/** Sculpt with fewer triangles, for figures that appear many times or very small. */
export function lite<T>(f: () => T, detail = 0.5): T {
  const old = Sculpt.detail;
  Sculpt.detail = Math.min(old, detail);
  try { return f(); } finally { Sculpt.detail = old; }
}

/** Smooth a coarse [x, h, w] profile into more rings. */
function spline(p: [number, number, number?][]): Vec[] {
  const c = new THREE.CatmullRomCurve3(p.map(([x, h, w]) => new THREE.Vector3(x, h, w ?? h * 0.62)), false, 'centripetal');
  return c.getPoints(Math.max(6, Math.round(p.length * 5 * Sculpt.detail))).map(v => [v.x, Math.max(0.002, v.y), Math.max(0.002, v.z)] as Vec);
}

/** One material for every figure on the board. */
export function figureMaterial(time: { value: number }, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, ...extra });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 fx; varying float vGlow; uniform float uTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = fx.x;
        float ph = modelMatrix[3].x * 2.7 + modelMatrix[3].z * 1.9;
        #ifdef USE_INSTANCING
        ph += instanceMatrix[3].x * 2.7 + instanceMatrix[3].z * 1.9;
        #endif
        transformed.z += sin(uTime * 5.0 + ph + position.x * 5.0 + position.y * 2.0) * fx.y;
        transformed.x += cos(uTime * 2.1 + ph + position.y * 4.0) * fx.y * 0.35;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vGlow; uniform float uTime;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * min(vGlow, 1.3) * (0.62 + 0.16 * sin(uTime * 2.4));`)
      .replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6);
        outgoingLight += rim * vec3(0.06, 0.2, 0.28);
        #include <opaque_fragment>`);
  };
  return m;
}
