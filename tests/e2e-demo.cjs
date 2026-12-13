// Browser walk-through of the three views in DEMO mode (headless Chromium).
// Needs: playwright, jsqr, a static server on docs/ (BASE), and two media files (MEDIA folder).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const jsQR = require(process.env.JSQR || 'jsqr');
const BASE = process.env.BASE || 'http://127.0.0.1:8099';
const MEDIA = process.env.MEDIA, SHOTS = process.env.SHOTS;
const ok = t => console.log('PASS  ' + t);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const errors = [];
  // always test the demo backend, even when docs/config.js points at a real project
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.BA_CONFIG={};' }));
  const page = async (path, size) => {
    const p = await ctx.newPage();
    if (size) await p.setViewportSize(size);
    p.on('pageerror', e => errors.push(path + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_/.test(m.text())) errors.push(path + ': ' + m.text()); });
    await p.goto(BASE + '/' + path);
    return p;
  };
  const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
  const el = (p, n) => p.locator(`[data-el="${n}"]`);
  const act = (p, n) => p.locator(`[data-act="${n}"]`).first();
  const screen = async (p, s) => {
    await p.waitForSelector(`.s[data-s="${s}"]:not([hidden])`);
    const visible = await p.locator('.stage .s:visible').evaluateAll(n => n.map(x => x.dataset.s));
    assert.deepEqual(visible, [s], 'only one projector screen is visible');
  };

  const host = await page('host.html');
  await act(host, 'newEvent').click();
  await host.locator('.dialog button.gold').click();
  await host.locator('summary', { hasText: 'Configure Event' }).click();
  const form = el(host, 'settings');
  await form.locator('[name="minutes"]').fill('0.5');
  await form.locator('[name="cooldown_seconds"]').fill('1');
  await form.locator('button').click();
  await host.waitForSelector('.toast:not([hidden])');
  ok('create Test event and change settings');

  await host.locator('summary', { hasText: 'Multimedia' }).click();
  await host.locator('[data-media="video"]').setInputFiles(MEDIA + '/briefing.webm');
  await host.locator('[data-media="music"]').setInputFiles(MEDIA + '/music.mp3');
  await el(host, 'videoInfo').filter({ hasText: 'Ready' }).waitFor();
  await el(host, 'musicInfo').filter({ hasText: 'Ready' }).waitFor();
  ok('local video and music selected, preview reports ready');

  const proj = await page('projector.html', { width: 1280, height: 720 });
  await el(proj, 'sound').click();
  await el(host, 'projPill').filter({ hasText: 'Projector ready' }).waitFor();
  ok('host sees projector window and audio state');

  await act(host, 'open').click();
  await proj.waitForSelector('[data-el="qr"] svg');
  const code = (await el(proj, 'joinCode').textContent()).trim();
  await proj.waitForTimeout(500);
  await shot(proj, 'A-register');
  const png = (await el(proj, 'qr').screenshot()).toString('base64');
  const img = await proj.evaluate(async b => {
    const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    return { d: Array.from(x.getImageData(0, 0, i.width, i.height).data), w: i.width, h: i.height };
  }, png);
  const qr = jsQR(Uint8ClampedArray.from(img.d), img.w, img.h);
  assert.equal(qr && qr.data, `${BASE}/player.html?j=${code}`);
  ok('projector QR decodes to the player link');

  const phone = await page('player.html?j=' + code, { width: 375, height: 740 });
  await el(phone, 'team').fill('t07');
  await phone.locator('.chip[data-set="B"]').click();
  await el(phone, 'joinBtn').click();
  await phone.waitForSelector('[data-s="wait"]:not([hidden])');
  await host.locator('tbody b', { hasText: 'T07' }).waitFor();
  await shot(phone, 'P-wait');
  ok('team joins on phone and appears on host');

  const second = await page('player.html?j=' + code, { width: 375, height: 740 });
  await second.evaluate(c => localStorage.removeItem('ba-team:' + c), code);
  const dupCtxMsg = await (async () => {
    await second.reload();
    await el(second, 'team').fill('T07');
    await second.locator('.chip[data-set="A"]').click();
    await el(second, 'joinBtn').click();
    await el(second, 'joinMsg').filter({ hasText: 'already registered' }).waitFor();
    return true;
  })();
  assert.ok(dupCtxMsg); await second.close();
  await act(host, 'remove').click();
  await host.locator('.dialog button.danger').click();
  await el(phone, 'joinMsg').filter({ hasText: 'no longer registered' }).waitFor({ timeout: 15000 });
  ok('Remove Team: the phone clears itself and shows the join form again (no manual reset)');
  await el(phone, 'team').fill('T07');
  await phone.locator('.chip[data-set="B"]').click();
  await el(phone, 'joinBtn').click();
  await phone.waitForSelector('[data-s="wait"]:not([hidden])');
  await act(host, 'release').click();
  await host.locator('.dialog button.gold').click();
  await el(phone, 'joinMsg').filter({ hasText: 'no longer registered' }).waitFor({ timeout: 15000 });
  await el(phone, 'team').fill('T07');
  await phone.locator('.chip[data-set="B"]').click();
  await el(phone, 'joinBtn').click();
  await phone.waitForSelector('[data-s="wait"]:not([hidden])');
  ok('duplicate Team ID refused; a removed or moved team can rejoin');

  await act(host, 'play').click();
  await screen(proj, 'b');
  await proj.waitForFunction(() => { const v = document.querySelector('video'); return v.currentTime > 0.3; });
  await shot(proj, 'B-briefing');
  await screen(proj, 'c');
  ok('briefing video plays inside projector, then GET READY automatically');
  await shot(proj, 'C-ready');
  assert.equal(await phone.locator('[data-s="wait"]').isVisible(), true);
  ok('briefing does not start the timer');

  await act(host, 'start').click();
  await shot(host, 'H-confirm');
  await host.locator('.dialog button.gold').click();
  await screen(proj, 'd');
  await phone.waitForSelector('[data-s="play"]:not([hidden])');
  await proj.waitForFunction(() => !document.querySelector('[data-el="music"]').paused);
  ok('mission starts on all views and music starts');
  const secs = async p => { const [m, s] = (await p.locator('[data-el="timer"]').first().textContent()).split(':').map(Number); return m * 60 + s; };
  const times = await Promise.all([secs(host), secs(proj), secs(phone)]);
  assert.ok(Math.max(...times) - Math.min(...times) <= 1, times.join());
  ok('countdowns agree across host, projector, phone: ' + times.join('/'));

  await el(phone, 'code').fill('999');
  await el(phone, 'unlock').click();
  await el(phone, 'codeMsg').filter({ hasText: 'Incorrect code' }).waitFor();
  assert.match(await el(phone, 'code').getAttribute('class'), /error/);
  await shot(phone, 'P-wrong');
  ok('wrong code: red error state and message');

  const before = await secs(phone);
  await host.reload(); await phone.reload(); await proj.reload();
  await phone.waitForSelector('[data-s="play"]:not([hidden])');
  await screen(proj, 'd');
  await host.locator('tbody b', { hasText: 'T07' }).waitFor();
  await host.waitForTimeout(600);
  assert.ok(await secs(phone) <= before && await secs(host) <= before);
  ok('refreshing all three windows keeps the team and does not reset the timer');
  await el(proj, 'sound').click();
  await proj.waitForFunction(() => !document.querySelector('[data-el="music"]').paused && document.querySelector('[data-el="music"]').src.startsWith('blob:'));
  ok('media still available after projector refresh (no reselecting)');
  await shot(proj, 'E-final-minute');

  await phone.waitForSelector('[data-el="unlock"]:not([disabled])');
  await el(phone, 'code').fill('047');
  await el(phone, 'unlock').click();
  await phone.waitForSelector('[data-s="win"]:not([hidden])');
  await phone.waitForTimeout(1800);
  await shot(phone, 'P-win');
  const time = await el(phone, 'finalTime').textContent();
  await host.locator('tbody .tag.ok').waitFor();
  assert.ok((await el(host, 'rows').textContent()).includes(time));
  ok('leading-zero code 047 unlocks; same official time on phone and host: ' + time);
  await shot(host, 'H-running');

  await proj.waitForFunction(() => { const s = document.querySelector('.s-d'); return s.classList.contains('ten'); }, null, { timeout: 40000 });
  await shot(proj, 'E-last-ten');
  await screen(proj, 'f');
  await proj.waitForFunction(() => document.querySelector('[data-el="music"]').paused);
  ok('at zero: TIME’S UP screen and music stops');
  await shot(proj, 'F-ended');

  await host.locator('summary', { hasText: 'Results and export' }).click();
  const [dl] = await Promise.all([host.waitForEvent('download'), act(host, 'exportAll').click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  assert.match(dl.suggestedFilename(), /^brain-arena_TEST_.*_all-rounds_.*\.csv$/);
  assert.match(csv, /,TEST,1,T07,B,Successful,1,/);
  ok('CSV download: ' + dl.suggestedFilename());

  await act(host, 'open').click();
  await screen(proj, 'a');
  await el(proj, 'roundA').filter({ hasText: 'Round 2' }).waitFor();
  assert.notEqual((await el(proj, 'joinCode').textContent()).trim(), code);
  ok('Next Round: new mission code, previous results kept');

  const late = await page('player.html?j=' + code, { width: 375, height: 740 });
  await late.waitForSelector('[data-s="win"]:not([hidden])');
  ok('old QR code on the same phone still shows the recorded result');

  const loser = await page('player.html?j=' + (await el(proj, 'joinCode').textContent()).trim(), { width: 375, height: 740 });
  await el(loser, 'team').fill('T09');
  await loser.locator('.chip[data-set="A"]').click();
  await el(loser, 'joinBtn').click();
  await loser.waitForSelector('[data-s="wait"]:not([hidden])');
  await act(host, 'start').click();
  await host.locator('.dialog button.gold').click();
  await loser.waitForSelector('[data-s="play"]:not([hidden])');
  await shot(loser, 'P-play');
  await act(host, 'end').click();
  await host.locator('.dialog button.danger').click();
  await loser.waitForSelector('[data-s="lose"]:not([hidden])');
  await shot(loser, 'P-lose');
  ok('End Round early (with confirmation): team sees MISSION ENDED, 0 points');

  for (const p of [host, loser]) {
    await p.setViewportSize({ width: 375, height: 740 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
  }
  ok('no sideways scrolling at phone width');
  assert.deepEqual(errors, []);
  ok('no script errors');
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
