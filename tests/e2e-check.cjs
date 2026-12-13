// Runs the System Check page against the DEMO backend (checks the page logic only).
const { chromium } = require('playwright');
const path = require('node:path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.BA_CONFIG={};' }));
  await p.goto('file://' + path.join(__dirname, '../docs/check.html'));
  await p.evaluate(() => { document.getElementById('email').value = 'a@b.c'; document.getElementById('pw').value = 'x'; document.getElementById('go').click(); });
  await p.waitForFunction(() => /SELESAI|GAGAL /.test(document.getElementById('out').value), null, { timeout: 60000 });
  await p.waitForTimeout(300);
  console.log(await p.inputValue('#out'));
  console.log('page errors:', errors.length, errors.join());
  await b.close();
})();
