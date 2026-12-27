import { store } from './dom';

// Small synthesized sounds, so there are no audio files to load.
let ctx: AudioContext | null = null, out: GainNode | null = null, bed: GainNode | null = null;
export let muted = store.get('muted', false);

export function wake() {
  if (ctx) { ctx.resume().catch(() => {}); return; }
  try {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.5;
    out.connect(ctx.destination);
    // Low ocean hush: filtered noise that slowly swells.
    const n = ctx.sampleRate * 4, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.05; d[i] = last * Math.min(1, i / 9000, (n - i) / 9000); }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    bed = ctx.createGain(); bed.gain.value = 0.5;
    const lfo = ctx.createOscillator(), amp = ctx.createGain(); lfo.frequency.value = 0.09; amp.gain.value = 0.22; lfo.connect(amp).connect(bed.gain); lfo.start();
    src.connect(lp).connect(bed).connect(out); src.start();
  } catch { ctx = null; }
}
export function setMuted(v: boolean) { muted = v; store.set('muted', v); if (out && ctx) out.gain.setTargetAtTime(v ? 0 : 0.5, ctx.currentTime, 0.05); }

function tone(f0: number, f1: number, t: number, vol = 0.2, type: OscillatorType = 'sine', at = 0) {
  if (!ctx || !out || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f0, s);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + t);
  g.gain.setValueAtTime(0.0001, s);
  g.gain.exponentialRampToValueAtTime(vol, s + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, s + t);
  o.connect(g).connect(out);
  o.start(s); o.stop(s + t + 0.02);
}
export const play = {
  tap: () => tone(620, 480, 0.06, 0.08),
  bubble: () => { tone(320, 900, 0.09, 0.12); tone(420, 1300, 0.08, 0.08, 'sine', 0.07); },
  swim: () => tone(180, 330, 0.28, 0.12, 'triangle'),
  hit: () => { tone(160, 45, 0.28, 0.34, 'sawtooth'); tone(90, 40, 0.35, 0.3); },
  dice: () => { for (let i = 0; i < 4; i++) tone(900 - i * 90, 500, 0.035, 0.09, 'square', i * 0.07); },
  score: () => { tone(523, 523, 0.22, 0.13, 'triangle'); tone(784, 784, 0.32, 0.12, 'triangle', 0.1); },
  gain: () => tone(880, 1180, 0.1, 0.08, 'triangle'),
  gong: () => { tone(98, 92, 1.8, 0.3); tone(147, 139, 1.4, 0.13, 'triangle'); },
  tick: () => tone(1200, 1000, 0.03, 0.09, 'square'),
  win: () => [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.6, 0.14, 'triangle', i * 0.16)),
};
