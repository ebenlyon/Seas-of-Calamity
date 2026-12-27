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
