// Standalone smoke test for Hostler.
// Starts `vite preview` automatically unless TEST_URL points to a running server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { assignTrailer, nextOpenDoor } from '../src/dispatch.js';

// Unit check for full-yard parking-row fallback (Row B-06 stays inbound, not docked)
{
  const fullPool = [
    { location: 'Door 11', status: 'docked' },
    { location: 'Door 13', status: 'docked' },
    { location: 'Door 14', status: 'docked' },
    { location: 'Door 18', status: 'docked' },
  ];
  const dest = nextOpenDoor(fullPool, false, true);
  assert.equal(dest, 'Row B-06');
  const overflow = { location: 'Gate 2', status: 'flagged' };
  assignTrailer(overflow, dest);
  assert.equal(overflow.location, 'Row B-06');
  assert.equal(overflow.status, 'inbound');
}

const PORT = 5198;
const explicitUrl = process.env.TEST_URL;
const url = explicitUrl || `http://localhost:${PORT}/`;

async function isReachable(target) {
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(target, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReachable(target)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server did not respond at ${target} within ${timeoutMs}ms`);
}

let serverProc = null;
if (!explicitUrl && !(await isReachable(url))) {
  if (!fs.existsSync('dist/index.html')) {
    throw new Error('Missing dist/index.html — run "npm run build" before "npm test".');
  }
  const cmd = process.platform === 'win32' ? 'cmd.exe' : 'npx';
  const args =
    process.platform === 'win32'
      ? ['/c', 'npx', 'vite', 'preview', '--port', String(PORT), '--strictPort']
      : ['vite', 'preview', '--port', String(PORT), '--strictPort'];
  serverProc = spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
  await waitForServer(url);
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});

const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction('window.hostlerReady === true', null, { timeout: 15000 });

  // 1. Initial dispatch summary (6 active, 2 flagged: 10942 + 33519 below 95% OCR)
  assert.equal((await page.textContent('#board-summary')).trim(), '6 active · 2 flagged');

  // 2. Auto-gate LPR toggle OFF changes inbound gate row 77304 badge to Review
  await page.locator('label.ctrl-row:has(#ctrl-auto-gate)').click();
  assert.match(await page.textContent('[data-row="77304"] .status-pill'), /Review/);
  await page.locator('label.ctrl-row:has(#ctrl-auto-gate)').click();
  assert.match(await page.textContent('[data-row="77304"] .status-pill'), /Inbound/);

  // 3. Filtering to Flagged selects a visible row (not hidden 48217)
  await page.click('[data-filter="flagged"]');
  assert.match(await page.textContent('#drawer-title'), /10942/);

  // 4. Clear flag clears ONLY the seal flag; Verify OCR separately approves 92.6% without mutating score
  await page.click('[data-act="clear"]');
  await page.click('[data-filter="all"]');
  await page.click('[data-row="10942"]');
  assert.equal((await page.textContent('[data-row="10942"] .col-ocr')).trim(), '92.6%');
  assert.match(await page.textContent('#drawer-sub'), /below 95% floor/);
  assert.match(await page.textContent('[data-act="clear"]'), /Verify OCR/);
  await page.click('[data-act="clear"]');
  assert.match(await page.textContent('[data-row="10942"] .col-ocr'), /92\.6% ✓/);
  assert.match(await page.textContent('#drawer-sub'), /OCR verified/);
  await page.locator('#ctrl-conf-floor').fill('99');
  await page.locator('#ctrl-conf-floor').dispatchEvent('input');
  assert.match(await page.textContent('[data-row="10942"] .col-ocr'), /92\.6% ✓/);
  await page.locator('#ctrl-conf-floor').fill('95');
  await page.locator('#ctrl-conf-floor').dispatchEvent('input');

  // 5. Reset board restores All tab, filter state, and 6 active / 2 flagged
  await page.click('[data-filter="flagged"]');
  await page.click('#reset-demo');
  assert.equal((await page.textContent('#board-summary')).trim(), '6 active · 2 flagged');
  assert.equal(await page.getAttribute('[data-filter="all"]', 'aria-selected'), 'true');
  assert.equal(await page.locator('#board-rows [data-row]').count(), 6);

  // 6. Releasing flagged trailer 10942 removes it from Flagged tab & updates count
  await page.click('[data-filter="flagged"]');
  await page.click('[data-act="release"]');
  assert.equal((await page.textContent('#board-summary')).trim(), '5 active · 1 flagged');
  assert.equal(await page.locator('#board-rows [data-row]').count(), 1);
  await page.click('#reset-demo');

  // 7. Spotter auto-route respects Auto-gate LPR OFF, then routes 77304 when ON
  await page.locator('label.ctrl-row:has(#ctrl-auto-gate)').click();
  await page.locator('label.ctrl-row:has(#ctrl-auto-route)').click();
  assert.match(await page.textContent('[data-row="77304"] .col-loc'), /Gate 1/);
  await page.click('#reset-demo');
  await page.locator('label.ctrl-row:has(#ctrl-auto-route)').click();
  assert.match(await page.textContent('[data-row="77304"] .col-loc'), /Door 16/);
  assert.match(await page.textContent('[data-row="77304"] .status-pill'), /Docked/);
  assert.match(await page.textContent('[data-row="33519"] .col-loc'), /Gate 2/);
  assert.match(await page.textContent('[data-row="33519"] .status-pill'), /Review/);

  // 8. Dwell threshold slider marks 61028 (1h 22m) as late at 60 min
  await page.locator('#ctrl-dwell-limit').fill('60');
  await page.locator('#ctrl-dwell-limit').dispatchEvent('input');
  assert.ok((await page.getAttribute('[data-row="61028"]', 'class')).includes('is-late'));

  // 9. Assign doors sequentially across non-reefer pool without colliding with reserved 15-16
  await page.click('[data-row="10942"]');
  await page.click('[data-act="assign"]');
  assert.match(await page.textContent('[data-row="10942"] .col-loc'), /Door 11/);
  await page.click('[data-row="33519"]');
  await page.click('[data-act="assign"]');
  assert.match(await page.textContent('[data-row="33519"] .col-loc'), /Door 13/);
  await page.click('[data-row="61028"]');
  await page.click('[data-act="flag"]');
  await page.click('[data-act="assign"]');
  assert.match(await page.textContent('[data-row="61028"] .col-loc'), /Door 14/);
  await page.click('[data-row="52890"]');
  await page.click('[data-act="flag"]');
  await page.click('[data-act="assign"]');
  assert.match(await page.textContent('[data-row="52890"] .col-loc'), /Door 18/);
  // Verify reefer Door 15-16 remained reserved for reefers (48217 + 77304)
  assert.match(await page.textContent('[data-row="48217"] .col-loc'), /Door 15/);
  assert.match(await page.textContent('[data-row="77304"] .col-loc'), /Door 16/);
  await page.click('#reset-demo');

  // 10. How it works state switcher updates data-state & badge
  await page.click('.how-step[data-step="1"]');
  assert.equal(await page.getAttribute('#state-card', 'data-state'), '1');
  assert.match(await page.textContent('#state-badge'), /Routed/);
  await page.click('.how-step[data-step="2"]');
  assert.equal(await page.getAttribute('#state-card', 'data-state'), '2');
  assert.match(await page.textContent('#state-badge'), /Docked/);

  // 11. ROI calculator live math (120/24 -> 364, 250/24 -> 758, 250/28 -> 777)
  assert.equal((await page.textContent('#roi-hours')).trim(), '364');
  await page.locator('#roi-volume').fill('250');
  await page.locator('#roi-volume').dispatchEvent('input');
  assert.equal((await page.textContent('#roi-hours')).trim(), '758');
  await page.click('#doors-inc');
  await page.click('#doors-inc');
  assert.equal((await page.textContent('#roi-doors-out')).trim(), '28');
  assert.equal((await page.textContent('#roi-hours')).trim(), '777');

  // 12. Demo booking form native validation + honest demo confirmation
  await page.fill('#book-email', 'not-an-email');
  await page.click('#book-form button[type="submit"]');
  assert.match(await page.textContent('#book-msg'), /valid work email/i);
  await page.fill('#book-email', 'dispatch@acme.com');
  await page.click('#book-form button[type="submit"]');
  assert.match(await page.textContent('#book-msg'), /demo preview/i);

  assert.deepEqual(errors, [], `Unexpected console/page errors:\n${errors.join('\n')}`);
  console.log('PASS: all 12 smoke test groups passed with 0 errors.');
} finally {
  await browser.close();
  if (serverProc && !serverProc.killed) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(serverProc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      serverProc.kill('SIGTERM');
    }
  }
}
