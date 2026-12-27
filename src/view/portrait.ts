import * as THREE from 'three';
import { figureMaterial, type Sculpt } from './sculpt';

// Renders figures into still pictures for cards, buttons and portraits.

let renderer: THREE.WebGLRenderer | null = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
const time = { value: 1.2 };
const material = figureMaterial(time);
const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
let ready = false;

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  scene.add(mesh);
  scene.add(new THREE.HemisphereLight('#d6f6ff', '#28406a', 1.5));
  const key = new THREE.DirectionalLight('#fff4dc', 2.1); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight('#59d4ff', 1.3); rim.position.set(-4, 2, -4); scene.add(rim);
  ready = true;
}

export interface Shot { w: number; h: number; yaw?: number; pitch?: number; zoom?: number; bg?: [string, string] | null }

export function snap(s: Sculpt, o: Shot): HTMLCanvasElement {
  if (!ready) init();
  const r = renderer!, g = s.build();
  mesh.geometry = g;
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3()), yaw = o.yaw ?? 0.48, pitch = o.pitch ?? 0.22;
  camera.aspect = o.w / o.h;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  // Fit the box as seen from this angle.
  camera.position.copy(c).add(dir);
  camera.lookAt(c);
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse, v = new THREE.Vector3(), b = g.boundingBox!;
  let hx = 0, hy = 0, hz = 0;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 7) {
    v.fromBufferAttribute(p, i).sub(c).add(camera.position).applyMatrix4(inv);
    hx = Math.max(hx, Math.abs(v.x)); hy = Math.max(hy, Math.abs(v.y)); hz = Math.max(hz, v.z);
  }
  void b;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const d = Math.max(hy / t, hx / (t * camera.aspect)) * 1.12 / (o.zoom ?? 1) + hz;
  camera.position.copy(c).addScaledVector(dir, d);
  camera.lookAt(c);
  camera.updateProjectionMatrix();
  r.setSize(o.w, o.h, false);
  r.setClearColor(0, 0);
  r.render(scene, camera);
  const out = document.createElement('canvas');
  out.width = o.w; out.height = o.h;
  const x = out.getContext('2d')!;
  if (o.bg) {
    const gr = x.createRadialGradient(o.w * 0.5, o.h * 0.32, 0, o.w * 0.5, o.h * 0.5, Math.max(o.w, o.h) * 0.72);
    gr.addColorStop(0, o.bg[0]); gr.addColorStop(1, o.bg[1]);
    x.fillStyle = gr; x.fillRect(0, 0, o.w, o.h);
  }
  x.drawImage(r.domElement, 0, 0);
  g.dispose();
  return out;
}

/** A figure on a slowly turning stand, for the creature gallery. */
export class Turntable {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private clock = { value: 0 };
  private mesh = new THREE.Mesh(new THREE.BufferGeometry(), figureMaterial(this.clock));
  private spin = 0.5;
  private tilt = 0.2;
  private held = false;
  private alive = true;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene.add(this.mesh, new THREE.HemisphereLight('#d6f6ff', '#28406a', 1.5));
    const key = new THREE.DirectionalLight('#fff4dc', 2.1); key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight('#59d4ff', 1.3); rim.position.set(-4, 2, -4);
    this.scene.add(key, rim);
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', e => { this.held = true; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointerup', () => { this.held = false; });
    canvas.addEventListener('pointercancel', () => { this.held = false; });
    canvas.addEventListener('pointermove', e => {
      if (!this.held) return;
      this.spin -= e.movementX * 0.01;
      this.tilt = THREE.MathUtils.clamp(this.tilt + e.movementY * 0.006, -0.3, 1.2);
    });
    let last = performance.now();
    const loop = (t: number) => {
      if (!this.alive) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      this.clock.value += dt;
      if (!this.held) this.spin += dt * 0.45;
      this.draw(canvas);
    };
    requestAnimationFrame(loop);
  }

  show(s: Sculpt) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = s.build();
    this.mesh.geometry.computeBoundingSphere();
    this.spin = 0.2;
    this.tilt = 0.2;
  }

  private draw(canvas: HTMLCanvasElement) {
    const b = this.mesh.geometry.boundingSphere, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!b || !w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const d = b.radius / Math.sin(THREE.MathUtils.degToRad(15)) / Math.min(1, w / h) * 0.92;
    this.camera.position.set(Math.sin(this.spin) * Math.cos(this.tilt), Math.sin(this.tilt), Math.cos(this.spin) * Math.cos(this.tilt)).multiplyScalar(d).add(b.center);
    this.camera.lookAt(b.center);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  stop() { this.alive = false; this.mesh.geometry.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
