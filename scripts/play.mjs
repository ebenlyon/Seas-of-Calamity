// Drives the real interface: node scripts/play.mjs <url> <outdir> [width] [height] [seconds] [people]
// Clicks sensible buttons until the time is up, saving pictures along the way.
// FROM=8 SEAT=2 starts in round 8 as the third faction. SOAK=1 skips all pauses.
import { chromium } from 'playwright-core';
const [, , url, out, w = 1440, h = 860, secs = 50, people = 1] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: +w < 700 });
let errors = 0;
p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) { errors++; console.log('console:', m.text()); } });
p.on('pageerror', e => { errors++; console.log('error:', e.stack); });
const shot = n => p.screenshot({ path: `${out}/${n}.png` });
await p.goto(url);
await p.waitForSelector('.title button', { timeout: 30000 });
await p.waitForTimeout(1500);
await shot('00-title');
if (process.env.FROM) {
  // Let computer players reach a later round, then take over one seat from there.
  await p.evaluate(async ([round, seat]) => {
    const [{ Game }, { Bot }] = await Promise.all([import('/src/engine/game.ts'), import('/src/ai/ai.ts')]);
    const f = ['tidepool', 'reef', 'current', 'lantern'], seats = f.map((x, i) => ({ faction: x, name: ['Swarming Tidepool', 'Living Reef', 'The Current', 'Midnight Lantern'][i], person: i === seat }));
    const g = new Game(seats, f.map(() => new Bot('rough')), 77);
    let cut = null;
    g.onEvent = (e, s) => { if (e.t === 'phase' && e.phase === 'develop' && s.round === round) { cut = g.answers.length; g.stopped = true; } };
    await g.run().catch(() => {});
    localStorage.setItem('soc.game', JSON.stringify({ v: 2, level: 'rough', rules: 'tuned', seed: 77, answers: g.answers.slice(0, cut), round, seats }));
  }, [+process.env.FROM, +(process.env.SEAT ?? 0)]);
  await p.reload();
  await p.waitForSelector('text=Continue');
} else {
await p.click('text=New game');
await p.waitForTimeout(1500);
for (let i = 1; i < +people; i++) await p.click(`.leader:nth-child(${i + 1}) button:has-text("Person")`);
await shot('01-setup');
}
await p.evaluate(() => { app.hud.pace = 'fast'; app.board.running = false; });
await p.click(process.env.FROM ? 'text=Continue' : 'text=Begin');
if (process.env.SOAK) await p.evaluate(() => { app.hud.rest = () => Promise.resolve(); });
const seen = new Map(), t0 = Date.now();
let n = 2;
while (Date.now() - t0 < +secs * 1000) {
  const s = await p.evaluate(() => {
    if (document.querySelector('.modal')) return { key: 'modal' };
    if (document.querySelector('.curtain')) return { key: 'curtain' };
    const e = document.querySelector('.panel');
    return { key: e.classList.contains('idle') || !e.querySelector('button') ? '' : e.dataset.key, round: app.game?.s.round };
  });
  if (!s.key) { await p.waitForTimeout(40); continue; }
  const c = (seen.get(s.key) ?? 0) + 1;
  seen.set(s.key, c);
  if (c <= (['develop', 'command', 'move', 'place', 'spend'].includes(s.key) ? 3 : 1)) {
    await p.evaluate(() => { for (let i = 0; i < 20; i++) app.board.step(0.05); app.board.renderer.render(app.board.scene, app.board.camera); });
    await p.waitForTimeout(500);
    await shot(`${String(n++).padStart(2, '0')}-${s.key.replace(':', '-')}`);
  }
  // Pick something reasonable, the way a person clicking around would.
  const did = await p.evaluate(key => {
    const q = x => [...document.querySelectorAll(x)].filter(e => !e.disabled);
    const hit = e => { e?.click(); return !!e; };
    if (key === 'modal') return 'stop';
    if (key === 'curtain') return hit(q('.curtain .big')[0]);
    if (key === 'develop') {
      const call = q('.panel .call')[0], main = q('.detail .big')[0];
      if (call) return hit(call);
      if (main) return hit(main);
      window.tries = (window.tries ?? 0) + 1;
      const others = q('.panel .step, .panel .mini, .panel-body .list > .row');
      if (window.tries % 9) return hit(others[window.tries % 9]) || hit(q('.panel-foot .big')[0]);
      return hit(q('.panel-foot .big')[0]);
    }
    const any = list => hit(list[Math.floor(Math.random() * list.length)]);
    if (key === 'command') return any(q('.panel-body .row')) || hit(q('.panel-foot button')[0]);
    if (key === 'place') return any(q('.lane.hot')) || hit(q('.panel-foot button').at(-1));
    if (key === 'spend') { if (Math.random() < 0.3) return hit(q('.panel-foot .big')[0]); return any(q('.lane.hot')) || any(q('.panel-body .depths button')) || any(q('.panel-body .row')); }
    if (key === 'pledge') { any(q('.stepper button')); hit(q('.panel-foot button')[0]); return hit(q('.panel-foot .big')[0]); }
    if (key === 'attack') return hit(q('.panel-body .big')[0]);
    if (key === 'pick:flank') return any(q('.lane.hot'));
    if (key === 'move') {
      const list = app.board.markers.children, row = q('.panel-body .row');
      if (row.length) return hit(row[Math.floor(Math.random() * row.length)]);
      if (list.length && Math.random() < 0.85) { app.board.onPick(list[Math.floor(Math.random() * list.length)].children[1].userData.space, null); return true; }
      return any(q('.panel-body .list .row')) || hit(q('.chip')[0]) || hit(q('.panel-foot button').at(-1));
    }
    if (key === 'free') return Math.random() < 0.6 ? hit(q('.panel-body .row')[0]) : hit(q('.panel-foot .big')[0]);
    return hit(q('.panel-foot .big')[0]) || hit(q('.panel-body .row, .panel-body .lift')[0]) || hit(q('.panel-foot button')[0]);
  }, s.key);
  if (did === 'stop') { await shot('90-modal'); console.log('modal:', await p.textContent('.modal h2')); break; }
  await p.waitForTimeout(25);
}
await p.evaluate(() => { for (let i = 0; i < 20; i++) app.board.step(0.05); app.board.renderer.render(app.board.scene, app.board.camera); });
await shot('99-last');
console.log(JSON.stringify({ errors, seen: Object.fromEntries(seen), round: await p.evaluate(() => app.game?.s.round) }));
await b.close();
