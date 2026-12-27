import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FACTIONS, UNITS } from '../engine/data';
import type { GameEvent, Hex, Space, State, Unit } from '../engine/types';
import { CREATURES } from './creatures';
import { BUILDINGS, TILE } from './props';
import { Sculpt, figureMaterial, lite } from './sculpt';

const W = Math.sqrt(3), STEP = 1.0;
export const DEPTH_COLORS = ['', '#ffe08a', '#ff9bb0', '#4fe3c4', '#8b9bff', '#d07bff'];
const FLOOR_COLORS = ['', '#ecd49a', '#e8a08c', '#3f9d8c', '#37468f', '#1d1438'];
const depthY = (d: number) => -(d - 1) * STEP;
const hexPos = (h: Hex) => new THREE.Vector3(h.x * W, depthY(h.tier), h.r * 1.5);

export interface Marker extends Space { color?: string; label?: string; strong?: boolean }

interface Figure {
  mesh: THREE.Mesh; base: THREE.Mesh; stem: THREE.Line; ring: THREE.Mesh; tag: THREE.Sprite | null; tagText: string;
  pos: THREE.Vector3; yaw: number; scale: number; lift: number; floor: number; hover: boolean; bob: number; gone: number; flash: number; row: number; lunge: THREE.Vector3;
}

/** The undersea board: terrain, figures, highlights and camera. */
export class BoardView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 320);
  controls: OrbitControls;
  onPick: (sp: Space | null, unit: number | null) => void = () => {};
  onHover: (sp: Space | null, unit: number | null, x: number, y: number) => void = () => {};
  /** Set false to stop drawing (used while testing). */
  running = true;
  speed = 1;

  private time = { value: 0 };
  private last = 0;
  private mat = figureMaterial(this.time);
  private geos = new Map<string, THREE.BufferGeometry>();
  private figures = new Map<number, Figure>();
  private rows: THREE.Group[] = [];
  private terrain: THREE.Mesh[] = [];
  private pieces = new Map<string, THREE.Mesh>();
  private markers = new THREE.Group();
  private layer = new THREE.Group();
  private bursts: { p: THREE.Points; v: Float32Array; t: number }[] = [];
  private s: State | null = null;
  private selected = new Set<number>();
  private goal: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private slice = false;
  private ray = new THREE.Raycaster();
  private down = { x: 0, y: 0, t: 0 };
  private baseGeo = new THREE.CylinderGeometry(0.3, 0.33, 0.07, 28);
  private ringGeo = new THREE.TorusGeometry(0.33, 0.022, 6, 36);
  private hexRing = ringShape(0.93, 0.8);
  private hexDisc = new THREE.ShapeGeometry(hexShape(0.8));
  private ownerMats: THREE.MeshStandardMaterial[] = [];
  private rayMat!: THREE.ShaderMaterial;
  private terrainMat!: THREE.MeshStandardMaterial;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.renderer.domElement);
    this.hexRing.rotateX(-Math.PI / 2);
    this.hexDisc.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(Math.PI / 2);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 5, maxDistance: 34, maxPolarAngle: 1.5, minPolarAngle: 0.05, zoomSpeed: 0.8, panSpeed: 0.8 });
    this.controls.addEventListener('start', () => { this.goal = null; });
    this.ocean();
    this.scene.add(this.markers, this.layer);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', e => { this.down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    el.addEventListener('pointerup', e => {
      if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6 || e.button !== 0) return;
      const hit = this.hit(e.clientX, e.clientY);
      this.onPick(hit.space, hit.unit);
    });
    el.addEventListener('pointermove', e => {
      if (e.buttons || e.pointerType === 'touch') return;
      const hit = this.hit(e.clientX, e.clientY);
      this.hoverMarker(hit.marker);
      el.style.cursor = hit.marker ? 'pointer' : '';
      this.onHover(hit.space, hit.unit, e.clientX, e.clientY);
    });
    el.addEventListener('pointerleave', () => this.onHover(null, null, 0, 0));
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.view('home', true);
    let before = performance.now();
    const loop = () => {
      requestAnimationFrame(loop);
      const now = performance.now();
      if (this.running) { this.tune(now - before); this.draw(); }
      before = now;
    };
    loop();
  }

  private slow = 0;
  private quality = 2;
  /** On slow machines, first draw fewer pixels, then drop the shadows. */
  private tune(ms: number) {
    if (!this.quality || document.hidden || ms > 400) return;
    this.slow = Math.max(0, this.slow + (ms > 30 ? 1 : -1));
    if (this.slow < 70) return;
    this.slow = 0;
    this.quality--;
    if (this.quality === 1) this.renderer.setPixelRatio(1);
    else {
      this.renderer.shadowMap.enabled = false;
      this.scene.traverse(o => { if (o instanceof THREE.DirectionalLight) o.castShadow = false; });
    }
  }

  private inset = { left: 0, right: 0, top: 0, bottom: 0 };
  /** How much further back the camera stands so the board fits the free part of the screen. */
  private fit = 1;
  /** Tell the board which edges are covered by panels, in pixels. */
  setInsets(i: { left: number; right: number; top: number; bottom: number }) { this.inset = i; this.resize(); }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), i = this.inset;
    const fw = Math.max(80, w - i.left - i.right), fh = Math.max(80, h - i.top - i.bottom), was = this.fit;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, (i.right - i.left) / 2, (i.bottom - i.top) / 2, w, h);
    this.camera.updateProjectionMatrix();
    this.fit = (h / fh) * Math.max(1, 1.2 / (fw / fh));
    this.controls.maxDistance = 34 * this.fit;
    (this.scene.fog as THREE.FogExp2).density = 0.0125 / this.fit;
    const off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(this.fit / was);
    this.camera.position.copy(this.controls.target).add(off);
    if (this.goal) this.goal.pos.sub(this.goal.look).multiplyScalar(this.fit / was).add(this.goal.look);
  }

  // ------------------------------------------------------------- scenery

  private ocean() {
    const sc = this.scene;
    sc.fog = new THREE.FogExp2('#0a3a58', 0.0125);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 p; void main(){ float t = clamp(p.y*0.5+0.5,0.0,1.0);
        vec3 c = mix(vec3(0.008,0.03,0.075), vec3(0.02,0.16,0.27), smoothstep(0.0,0.5,t));
        c = mix(c, vec3(0.16,0.62,0.74), smoothstep(0.55,1.0,t)); gl_FragColor = vec4(c,1.0); }`,
    }));
    sc.add(dome);
    sc.add(new THREE.HemisphereLight('#bff2ff', '#22365e', 1.35));
    const sun = new THREE.DirectionalLight('#fff2d2', 2.3);
    sun.position.set(7, 16, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    sc.add(sun);
    const deep = new THREE.PointLight('#9a6bff', 14, 7, 1.6);
    deep.position.set(0, -2.6, 0);
    sc.add(deep);

    // Shafts of light
    this.rayMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: this.time },
      vertexShader: 'varying vec2 u; varying float k; uniform float uTime; void main(){ u = uv; k = 0.5+0.5*sin(uTime*0.35+modelMatrix[3].x*1.7); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 u; varying float k; void main(){ float a = smoothstep(0.0,0.5,u.x)*smoothstep(1.0,0.5,u.x)*smoothstep(0.0,0.9,u.y); gl_FragColor = vec4(0.55,0.95,1.0, a*0.05*(0.35+k)); }',
    });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4 + (i % 3), 20), this.rayMat);
      m.position.set(-11 + i * 2.7, 4, -7 + (i * 5) % 9);
      m.rotation.set(0, i * 0.5, -0.32);
      sc.add(m);
    }
    // Drifting specks
    const n = 420, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 34; p[i * 3 + 1] = Math.random() * 14 - 6; p[i * 3 + 2] = (Math.random() - 0.5) * 34; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    sc.add(new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: this.time },
      vertexShader: 'uniform float uTime; void main(){ vec3 q = position; q.y = mod(q.y + uTime*0.12 + 6.0, 14.0) - 6.0; q.x += sin(uTime*0.3+position.z)*0.4; vec4 v = modelViewMatrix*vec4(q,1.0); gl_PointSize = 34.0/ -v.z; gl_Position = projectionMatrix*v; }',
      fragmentShader: 'void main(){ float d = length(gl_PointCoord-0.5); gl_FragColor = vec4(0.75,0.95,1.0, smoothstep(0.5,0.1,d)*0.35); }',
    })));
    // Sea bed around the board
    const bed = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#17394f', roughness: 1 }));
    bed.position.y = -6.4;
    bed.receiveShadow = true;
    sc.add(bed);
  }

  /** Build the stepped seafloor once the map is known. */
  private build(s: State) {
    for (const r of this.rows) this.scene.remove(r);
    this.rows = []; this.terrain = [];
    this.pieces.clear();
    this.terrainMat = terrainMaterial(this.time);
    for (let r = -5; r <= 5; r++) {
      const group = new THREE.Group(), hexes = s.hexes.filter(h => h.r === r);
      const m = new THREE.Mesh(terrainGeometry(hexes), this.terrainMat);
      m.userData.hexes = hexes.map(h => h.id);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      this.terrain.push(m);
      // Dressing, kept to the edges so units stay readable.
      const deco = new Sculpt();
      for (const h of hexes) {
        const p = hexPos(h), seed = h.id;
        const spots = [0, 1, 2, 3, 4, 5].map(k => (k * 60 + 30) * Math.PI / 180);
        const place = (kind: string, k: number, scale: number, d = 0.72) => { const a = spots[(seed + k) % 6]; deco.put(lite(() => TILE[kind](seed + k), 0.6), [p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d], scale, [0, seed * 1.3 + k, 0]); };
        if (h.ruin) deco.put(TILE.ruin(), [p.x, p.y, p.z], 0.92, [0, h.id * 0.8, 0]);
        else if (h.tier === 1) { place('kelp', 0, 0.85); if (seed % 2) place('shells', 3, 0.9, 0.62); else place('kelp', 2, 0.6); }
        else if (h.tier === 2) { place('corals', 0, 0.72); place('corals', 2 + (seed % 2), 0.55); if (seed % 3 === 0) place('kelp', 4, 0.6); }
        else if (h.tier === 3) { place('kelp', 1, 1.05); if (seed % 2) place('corals', 4, 0.45); }
        else if (h.tier === 4) { place('glowcaps', 0, 1); place(seed % 2 ? 'vent' : 'glowcaps', 3, 0.85); }
        else { place('abyssSpire', 1, 0.95); place('vent', 4, 0.7); }
      }
      const d = new THREE.Mesh(deco.build(), this.mat);
      d.castShadow = d.receiveShadow = true;
      group.add(d);
      this.rows.push(group);
      this.scene.add(group);
    }
    this.ownerMats = s.players.map(p => new THREE.MeshStandardMaterial({ color: FACTIONS[p.faction].color, roughness: 0.4, metalness: 0.25, emissive: FACTIONS[p.faction].color, emissiveIntensity: 0.18 }));
  }

  private geo(key: string, make: () => Sculpt): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) { g = make().build(); this.geos.set(key, g); }
    return g;
  }

  // ---------------------------------------------------------------- state

  /** Match the board to the state. Figures glide to their new places. */
  sync(s: State, snap = false) {
    if (!this.s || this.s.seed !== s.seed || this.s.players.length !== s.players.length || !this.rows.length) {
      for (const f of this.figures.values()) this.drop(f);
      this.figures.clear();
      this.build(s);
      snap = true;
    }
    this.s = s;
    this.syncPieces(s);
    // Group units by space
    const spaces = new Map<number, Unit[]>();
    for (const u of s.units) { const k = u.hex * 8 + u.depth; if (!spaces.has(k)) spaces.set(k, []); spaces.get(k)!.push(u); }
    const alive = new Set<number>();
    for (const list of spaces.values()) {
      list.sort((a, b) => a.owner - b.owner || UNITS[b.def].step - UNITS[a.def].step || a.id - b.id);
      const h = s.hexes[list[0].hex], hover = list[0].depth < h.tier, c = hexPos(h);
      const crowded = h.building !== null || h.ruin;
      const places = layout(list.length, crowded && !hover);
      list.forEach((u, i) => {
        alive.add(u.id);
        const f = this.figures.get(u.id) ?? this.figure(u, s, snap);
        const cr = CREATURES[u.def], [px, pz, k] = places[i];
        f.scale = k * cr.size;
        f.lift = cr.crawls ? 0.04 : (0.25 + (cr.lift ?? 0) * 0.6) * (k / 0.5);
        f.hover = hover;
        f.row = h.r + 5;
        f.floor = c.y;
        const p = new THREE.Vector3(c.x + px, depthY(u.depth) + (hover ? 0.06 : 0.0), c.z + pz);
        if (f.pos.distanceToSquared(p) > 0.4) f.yaw = Math.atan2(-(p.z - f.pos.z), p.x - f.pos.x);
        f.pos.copy(p);
        f.base.scale.setScalar(k * 1.2);
        f.ring.scale.setScalar(k * 1.35);
        f.ring.visible = hover;
        f.base.visible = !hover;
        f.stem.visible = hover;
        const max = UNITS[u.def].hp, text = u.hp < max ? `${u.hp}/${max}` : u.depth > UNITS[u.def].range && u.stuck < s.round ? '' : '';
        if (text !== f.tagText) { if (f.tag) { this.scene.remove(f.tag); f.tag = null; } f.tagText = text; if (text) { f.tag = label(`♥ ${text}`, '#ff6f7d'); this.scene.add(f.tag); } }
        if (snap) { f.mesh.position.copy(p).add(new THREE.Vector3(0, f.lift, 0)); f.mesh.scale.setScalar(f.scale); }
      });
    }
    for (const [id, f] of this.figures) if (!alive.has(id) && !f.gone) f.gone = 0.001;
    this.applySlice();
  }

  private figure(u: Unit, s: State, snap: boolean): Figure {
    const mesh = new THREE.Mesh(this.geo(u.def, CREATURES[u.def].make), this.mat);
    mesh.castShadow = true;
    const base = new THREE.Mesh(this.baseGeo, this.ownerMats[u.owner]);
    base.receiveShadow = true;
    const ring = new THREE.Mesh(this.ringGeo, this.ownerMats[u.owner]);
    const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: FACTIONS[s.players[u.owner].faction].accent, transparent: true, opacity: 0.4 }));
    for (const o of [mesh, base, ring]) o.userData.unit = u.id;
    const h = s.hexes[u.hex], c = hexPos(h);
    const pos = new THREE.Vector3(c.x, depthY(u.depth), c.z);
    mesh.position.copy(pos);
    mesh.scale.setScalar(snap ? 0.5 : 0.01);
    const f: Figure = { mesh, base, ring, stem, tag: null, tagText: '', pos, yaw: Math.atan2(c.z, -c.x), scale: 0.5, lift: 0.25, floor: c.y, hover: false, bob: Math.random() * 6, gone: 0, flash: 0, row: h.r + 5, lunge: new THREE.Vector3() };
    mesh.rotation.y = f.yaw;
    this.scene.add(mesh, base, ring, stem);
    this.figures.set(u.id, f);
    return f;
  }
  private drop(f: Figure) {
    this.scene.remove(f.mesh, f.base, f.ring, f.stem);
    f.stem.geometry.dispose();
    if (f.tag) this.scene.remove(f.tag);
  }

  private syncPieces(s: State) {
    const want = new Map<string, () => THREE.Mesh>();
    for (const h of s.hexes) {
      const p = hexPos(h), row = this.rows[h.r + 5];
      const add = (key: string, geo: string, make: () => Sculpt, x: number, z: number, k: number, yaw = 0) => want.set(`${key}:${h.id}`, () => {
        const m = new THREE.Mesh(this.geo(geo, make), this.mat);
        m.position.set(p.x + x, p.y, p.z + z);
        m.scale.setScalar(k);
        m.rotation.y = yaw;
        m.castShadow = m.receiveShadow = true;
        row.add(m);
        return m;
      });
      if (h.building !== null) { const f = s.players[h.building].faction; add(`b-${f}`, `building-${f}`, BUILDINGS[f], 0, -0.42, 0.62, -0.7); }
      if (h.coral) add('coral', `coral-${h.id % 4}`, () => lite(() => TILE.livingCoral(h.id % 4), 0.7), 0, 0, 1, h.id);
      if (h.anemone) add('anemone', 'anemone', TILE.anemone, 0.42, -0.34, 1.1);
      if (h.cache) add('cache', 'cache', TILE.cache, 0.36, -0.42, 0.95, -0.4);
      if (h.mark !== null) add(`mark-${h.mark}`, `mark-${s.players[h.mark].faction}`, () => marker(FACTIONS[s.players[h.mark!].faction].color), 0.45, 0.42, 1);
    }
    for (const [k, m] of this.pieces) if (!want.has(k)) { m.parent?.remove(m); this.pieces.delete(k); }
    for (const [k, make] of want) if (!this.pieces.has(k)) this.pieces.set(k, make());
  }

  // ----------------------------------------------------------- highlights

  mark(list: Marker[]) {
    for (const g of this.markers.children) for (const o of g.children) {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
    }
    this.markers.clear();
    if (!this.s) return;
    for (const m of list) {
      const h = this.s.hexes[m.hex], p = hexPos(h), hover = m.depth < h.tier, color = m.color ?? DEPTH_COLORS[m.depth];
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.hexRing, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const disc = new THREE.Mesh(this.hexDisc, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: m.strong ? 0.42 : 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      ring.renderOrder = 3; disc.renderOrder = 2;
      g.position.set(p.x, depthY(m.depth) + (hover ? 0.0 : 0.05), p.z);
      if (hover) g.scale.setScalar(0.86);
      disc.userData.space = { hex: m.hex, depth: m.depth };
      disc.userData.base = m.strong ? 0.42 : 0.2;
      g.add(ring, disc);
      if (m.label) {
        const tag = badge(m.label, color);
        tag.position.set(0, 0.95, 0.1);
        g.add(tag);
      }
      g.userData.row = h.r + 5;
      this.markers.add(g);
    }
    this.applySlice();
  }
  private hoverMarker(o: THREE.Object3D | null) {
    for (const g of this.markers.children) {
      const d = g.children[1] as THREE.Mesh;
      (d.material as THREE.MeshBasicMaterial).opacity = d === o ? 0.62 : d.userData.base;
    }
  }
  select(ids: number[]) { this.selected = new Set(ids); }

  /** Show every space at one depth, or nothing. */
  showLayer(depth: number | null) {
    this.layer.clear();
    if (!depth || !this.s) return;
    for (const h of this.s.hexes) {
      if (h.tier < depth) continue;
      const m = new THREE.Mesh(this.hexRing, new THREE.MeshBasicMaterial({ color: DEPTH_COLORS[depth], transparent: true, opacity: h.tier === depth ? 0.9 : 0.4, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const p = hexPos(h);
      m.position.set(p.x, depthY(depth) + 0.04, p.z);
      m.userData.row = h.r + 5;
      this.layer.add(m);
    }
    this.applySlice();
  }

  // --------------------------------------------------------------- camera

  view(kind: 'home' | 'top' | 'side', now = false) {
    this.slice = kind === 'side';
    const v = kind === 'top' ? [[0, 23.5, 0.4], [0, -1.6, 0]] : kind === 'side' ? [[0, 0.6, 18.5], [0, -1.7, 0]] : [[0, 15.6, 13.6], [0, -1.9, 0.6]];
    const look = new THREE.Vector3(...(v[1] as [number, number, number]));
    this.goal = { look, pos: new THREE.Vector3(...(v[0] as [number, number, number])).sub(look).multiplyScalar(this.fit).add(look) };
    if (now) { this.camera.position.copy(this.goal.pos); this.controls.target.copy(this.goal.look); this.goal = null; this.controls.update(); }
    this.applySlice();
  }
  get sliced() { return this.slice; }
  focus(hex: number) {
    if (!this.s || this.slice) return;
    const p = hexPos(this.s.hexes[hex]), off = this.camera.position.clone().sub(this.controls.target);
    const look = p.clone().lerp(new THREE.Vector3(0, -1.9, 1), 0.45);
    if (off.length() > 15 * this.fit) off.setLength(15 * this.fit);
    this.goal = { look, pos: look.clone().add(off) };
  }
  /** Side view hides the front half, so the steps of the seafloor show in profile. */
  private applySlice() {
    this.rows.forEach((g, i) => { g.visible = !this.slice || i <= 5; });
    for (const g of [...this.markers.children, ...this.layer.children]) g.visible = !this.slice || g.userData.row <= 5;
  }

  screen(sp: Space): { x: number; y: number } {
    const h = this.s!.hexes[sp.hex], p = new THREE.Vector3(h.x * W, depthY(sp.depth) + 0.5, h.r * 1.5).project(this.camera), r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  }

  private hit(x: number, y: number): { space: Space | null; unit: number | null; marker: THREE.Object3D | null } {
    const none = { space: null, unit: null, marker: null };
    if (!this.s) return none;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    const discs = this.markers.children.filter(g => g.visible).map(g => g.children[1]);
    const m = this.ray.intersectObjects(discs, false)[0];
    const ground = this.ray.intersectObjects(this.terrain.filter((_, i) => this.rows[i].visible), false)[0];
    // Cheap unit test: nearest figure center to the ray.
    let unit: number | null = null, best = 0.34, away = Infinity;
    const q = new THREE.Vector3();
    for (const [id, f] of this.figures) {
      if (f.gone || (this.slice && f.row > 5)) continue;
      q.copy(f.mesh.position);
      const d = this.ray.ray.distanceToPoint(q), t = q.distanceTo(this.camera.position);
      if (d < best * Math.max(0.6, f.scale / 0.5) && t < away + 0.6 && (!ground || t < ground.distance + 0.8)) { best = d; unit = id; away = t; }
    }
    const u = unit === null ? null : this.s.units.find(z => z.id === unit)!;
    if (m && (!ground || m.distance < ground.distance + 0.2)) return { space: m.object.userData.space, unit: u && u.hex === m.object.userData.space.hex && u.depth === m.object.userData.space.depth ? unit : null, marker: m.object };
    if (u) return { space: { hex: u.hex, depth: u.depth }, unit, marker: null };
    if (!ground) return none;
    const mesh = ground.object as THREE.Mesh, id = mesh.userData.hexes[mesh.geometry.attributes.aHex.getX(ground.face!.a)];
    return { space: { hex: id, depth: this.s.hexes[id].tier }, unit: null, marker: null };
  }

  // ------------------------------------------------------------ animation

  burst(sp: Space, color: string, n = 26) {
    if (!this.s) return;
    const h = this.s.hexes[sp.hex], p = new Float32Array(n * 3), v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i * 3] = h.x * W; p[i * 3 + 1] = depthY(sp.depth) + 0.3; p[i * 3 + 2] = h.r * 1.5;
      const a = Math.random() * 6.28, k = 0.5 + Math.random() * 1.4;
      v[i * 3] = Math.cos(a) * k; v[i * 3 + 1] = 0.5 + Math.random() * 1.8; v[i * 3 + 2] = Math.sin(a) * k;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 0.13, transparent: true, depthWrite: false, map: dot(), alphaTest: 0.01 }));
    this.scene.add(pts);
    this.bursts.push({ p: pts, v, t: 0 });
  }

  /** Small physical reactions to what just happened. */
  react(e: GameEvent) {
    if (!this.s) return;
    if (e.t === 'damage') { const f = this.figures.get(e.unit); if (f) f.flash = 1; this.burst(e.at, '#ffd0d6', 10); }
    if (e.t === 'remove') this.burst(e.at, FACTIONS[this.s.players[e.owner].faction].accent, 30);
    if (e.t === 'spawn') { const u = this.s.units.find(x => x.id === e.unit); if (u) this.burst(u, '#e9fbff', 12); }
    if (e.t === 'piece') this.burst({ hex: e.hex, depth: this.s.hexes[e.hex].tier }, e.gone ? '#ffb0a0' : '#fff0b0', 24);
    if (e.t === 'battle') {
      const at = e.report.at, c = hexPos(this.s.hexes[at.hex]);
      for (const u of this.s.units) if (u.hex === at.hex && Math.abs(u.depth - at.depth) <= 1 && (u.owner === e.report.att.p || u.owner === e.report.def.p)) {
        const f = this.figures.get(u.id);
        if (f) f.lunge.set(c.x - f.pos.x, 0.2, c.z - f.pos.z).multiplyScalar(0.8);
      }
    }
  }

  draw() {
    const now = performance.now() / 1000, dt = Math.min(0.05, now - this.last);
    this.last = now;
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Advance animations by dt seconds. */
  step(dt: number) {
    this.time.value += dt;
    const t = this.time.value, ease = 1 - Math.exp(-dt * 7 * this.speed), v = new THREE.Vector3();
    if (this.goal) {
      const k = 1 - Math.exp(-dt * 4);
      this.camera.position.lerp(this.goal.pos, k);
      this.controls.target.lerp(this.goal.look, k);
      if (this.camera.position.distanceTo(this.goal.pos) < 0.02) this.goal = null;
    }
    this.controls.update();
    for (const [id, f] of this.figures) {
      const vis = !this.slice || f.row <= 5, sel = this.selected.has(id);
      if (f.gone) {
        f.gone += dt * 1.6;
        f.mesh.scale.setScalar(Math.max(0.001, f.scale * (1 - f.gone)));
        f.mesh.position.y -= dt * 0.8;
        f.mesh.rotation.z += dt * 3;
        f.base.visible = f.ring.visible = f.stem.visible = false;
        if (f.gone >= 1) { this.drop(f); this.figures.delete(id); }
        continue;
      }
      const bob = Math.sin(t * 1.6 + f.bob) * (f.lift > 0.1 ? 0.035 : 0);
      v.copy(f.pos); v.y += f.lift + bob + (sel ? 0.16 : 0);
      v.add(f.lunge);
      f.lunge.multiplyScalar(Math.exp(-dt * 5));
      f.mesh.position.lerp(v, ease);
      f.mesh.scale.setScalar(THREE.MathUtils.lerp(f.mesh.scale.x, f.scale * (sel ? 1.12 : 1) * (1 + f.flash * 0.3), ease));
      f.flash *= Math.exp(-dt * 6);
      const dy = Math.atan2(Math.sin(f.yaw - f.mesh.rotation.y), Math.cos(f.yaw - f.mesh.rotation.y));
      f.mesh.rotation.y += dy * ease;
      const y = f.hover ? f.mesh.position.y - f.lift * 0.75 : f.pos.y + 0.035;
      f.base.position.set(f.mesh.position.x, Math.max(y, f.pos.y + 0.035), f.mesh.position.z);
      f.ring.position.set(f.mesh.position.x, y, f.mesh.position.z);
      f.stem.position.copy(f.ring.position);
      f.stem.scale.y = Math.max(0.01, y - f.floor);
      f.mesh.visible = vis;
      f.base.visible = vis && !f.hover;
      f.ring.visible = f.stem.visible = vis && f.hover;
      if (f.tag) { f.tag.position.copy(f.mesh.position).add(v.set(0, 0.42, 0)); f.tag.visible = vis; }
    }
    const pulse = 0.72 + 0.28 * Math.sin(t * 4);
    for (const g of this.markers.children) ((g.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = pulse;
    for (const b of this.bursts) {
      b.t += dt;
      const p = b.p.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + b.v[i * 3] * dt * (1 - b.t), p.getY(i) + b.v[i * 3 + 1] * dt, p.getZ(i) + b.v[i * 3 + 2] * dt * (1 - b.t));
      p.needsUpdate = true;
      (b.p.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - b.t);
    }
    this.bursts = this.bursts.filter(b => { if (b.t < 1) return true; this.scene.remove(b.p); b.p.geometry.dispose(); return false; });
  }
}

// ---------------------------------------------------------------- helpers

/** Where n figures stand in a hex: x, z and scale. */
function layout(n: number, crowded: boolean): [number, number, number][] {
  const oz = crowded ? 0.24 : 0;
  if (n === 1) return [[0, crowded ? 0.3 : 0.05, 0.76]];
  if (n === 2) return [[-0.36, oz, 0.62], [0.36, oz, 0.62]];
  if (n === 3) return [[-0.38, 0.22 + oz * 0.6, 0.56], [0.38, 0.22 + oz * 0.6, 0.56], [0, crowded ? -0.02 : -0.34, 0.56]];
  const rows = n <= 4 ? [2, 2] : n === 5 ? [2, 3] : n === 6 ? [3, 3] : n === 7 ? [2, 3, 2] : n === 8 ? [3, 2, 3] : n === 9 ? [3, 3, 3] : n === 10 ? [3, 4, 3] : n === 11 ? [4, 4, 3] : [4, 4, 4];
  const k = n <= 4 ? 0.52 : n <= 6 ? 0.46 : 0.36, gz = rows.length === 2 ? 0.6 : 0.45, out: [number, number, number][] = [];
  rows.forEach((c, r) => { const gx = c >= 4 ? 0.38 : c === 3 ? 0.52 : 0.64; for (let i = 0; i < c; i++) out.push([(i - (c - 1) / 2) * gx, (r - (rows.length - 1) / 2) * gz + oz * 0.55, k]); });
  return out;
}

function hexShape(r: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 6; i++) { const a = (i * 60 + 30) * Math.PI / 180; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath();
  return s;
}
function ringShape(r0: number, r1: number) { const s = hexShape(r0); s.holes.push(hexShape(r1)); return new THREE.ShapeGeometry(s); }

let dotTex: THREE.Texture | null = null;
function dot() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 2, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return (dotTex = new THREE.CanvasTexture(c));
}
function label(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(8,20,34,.88)'; x.beginPath(); x.roundRect(8, 8, 112, 48, 24); x.fill();
  x.fillStyle = color; x.font = 'bold 34px "Alegreya Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 64, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(0.56, 0.28, 1);
  s.renderOrder = 5;
  return s;
}
function badge(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = color; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill();
  x.fillStyle = '#071826'; x.font = 'bold 36px "Alegreya Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 32, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true, fog: false }));
  s.scale.set(0.42, 0.42, 1);
  s.renderOrder = 6;
  return s;
}
function marker(color: string): Sculpt {
  return new Sculpt().rod(0.018, 0.018, 0.75, '#cbb98f', { at: [0, 0.37, 0] }).plate([[0, 0], [0.34, 0.06], [0.24, 0.13], [0.34, 0.22], [0, 0.26]], color, { at: [0.01, 0.46, 0], glow: 0.35, thick: 0.02, sway: (x) => x * 0 + 0.01 });
}

/** Six-sided columns with beveled tops, one mesh per row. */
function terrainGeometry(hexes: Hex[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], id: number[] = [], loc: number[] = [], tier: number[] = [];
  const c = new THREE.Color(), rock = new THREE.Color();
  hexes.forEach((h, i) => {
    const p = hexPos(h), bottom = -6.4, top = p.y;
    const corner = (k: number, r: number, y: number): [number, number, number] => { const a = (k * 60 + 30) * Math.PI / 180; return [p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r]; };
    const push = (v: [number, number, number], color: THREE.Color) => { pos.push(...v); col.push(color.r, color.g, color.b); id.push(i); loc.push(v[0] - p.x, v[2] - p.z); tier.push(h.ruin ? 3.5 : h.tier); };
    const tri = (a: any, b: any, d: any, color: THREE.Color) => { push(a, color); push(b, color); push(d, color); };
    c.set(h.ruin ? '#cbb68c' : FLOOR_COLORS[h.tier]);
    for (let k = 0; k < 6; k++) {
      tri([p.x, top, p.z], corner(k + 1, 0.93, top), corner(k, 0.93, top), c);
      const edge = c.clone().multiplyScalar(0.72);
      tri(corner(k, 0.93, top), corner(k + 1, 0.93, top), corner(k, 1, top - 0.07), edge);
      tri(corner(k + 1, 0.93, top), corner(k + 1, 1, top - 0.07), corner(k, 1, top - 0.07), edge);
      // Rock walls in layers
      const n = Math.ceil((top - bottom) / 0.5);
      for (let q = 0; q < n; q++) {
        const y0 = top - 0.07 - q * 0.5, y1 = Math.max(bottom, y0 - 0.5), d = Math.min(1, Math.max(0, -y0 / 5));
        rock.set(q === 0 ? FLOOR_COLORS[h.tier] : q % 2 ? '#7c7a78' : '#8a8378').lerp(new THREE.Color('#1f2f4c'), 0.25 + d * 0.6);
        tri(corner(k, 1, y0), corner(k + 1, 1, y0), corner(k, 1, y1), rock);
        tri(corner(k + 1, 1, y0), corner(k + 1, 1, y1), corner(k, 1, y1), rock);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aHex', new THREE.Float32BufferAttribute(id, 1));
  g.setAttribute('aLoc', new THREE.Float32BufferAttribute(loc, 2));
  g.setAttribute('aTier', new THREE.Float32BufferAttribute(tier, 1));
  g.computeVertexNormals();
  return g;
}

function terrainMaterial(time: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 aLoc; attribute float aTier; varying vec2 vLoc; varying float vTier; varying vec3 vW; varying float vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vLoc = aLoc; vTier = aTier; vW = (modelMatrix * vec4(position,1.0)).xyz; vUp = normal.y;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime; varying vec2 vLoc; varying float vTier; varying vec3 vW; varying float vUp;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float caustic(vec2 p, float t){ mat2 r=mat2(0.8,-0.6,0.6,0.8); float c=1.0; for(int i=0;i<3;i++){ p=r*p*1.35+vec2(t*0.22,-t*0.17); vec2 q=p+0.7*vec2(sin(p.y*1.7+t),cos(p.x*1.5-t*0.8)); c=min(c, abs(sin(q.x)+cos(q.y))*0.55); } return pow(1.0-c, 5.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float n = noise(vW.xz*3.1)*0.6 + noise(vW.xz*9.0)*0.4;
      if (vUp > 0.9) {
        diffuseColor.rgb *= 0.84 + 0.3*n;
        if (vTier < 1.5) diffuseColor.rgb *= 0.95 + 0.07*sin((vW.x*0.7+vW.z+n*0.5)*22.0);
        if (vTier > 3.4 && vTier < 3.6) { vec2 b = vec2(vLoc.x*2.6 + step(0.5,fract(vLoc.y*1.6))*0.5, vLoc.y*3.2); vec2 e = min(fract(b),1.0-fract(b)); diffuseColor.rgb *= mix(0.6,1.0, smoothstep(0.02,0.07,min(e.x,e.y))) * (0.9+0.2*h21(floor(b))); }
      } else diffuseColor.rgb *= 0.75 + 0.5*noise(vec2(vW.x+vW.z, vW.y*3.0)*2.4);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float up = smoothstep(0.5, 0.95, vUp), lightIn = clamp(1.0 + vW.y/3.3, 0.0, 1.0);
      totalEmissiveRadiance += up * lightIn * vec3(0.55,0.95,0.9) * caustic(vW.xz*1.5, uTime*0.8) * 0.34;
      if (vTier > 4.5 && vUp > 0.9) { float k = abs(noise(vW.xz*2.6+3.0)-0.5); totalEmissiveRadiance += vec3(0.7,0.16,0.95)*smoothstep(0.035,0.0,k)*(0.5+0.3*sin(uTime*1.3+vW.x*2.0)); }
      if (vTier > 3.9 && vTier < 4.5 && vUp > 0.9) { float k = step(0.985, h21(floor(vW.xz*14.0))); totalEmissiveRadiance += vec3(0.25,0.75,1.0)*k*(0.5+0.5*sin(uTime*2.0+vW.x*9.0+vW.z*7.0)); }`);
  };
  return m;
}
