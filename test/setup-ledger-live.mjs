/**
 * setup-ledger-live.mjs -- first-run setup and the trust ledger, the built page
 * against a private native neutrino-sim (field reports 2026-12-21):
 *   setup   an uncommissioned machine homed for real: every start is refused
 *           until the wizard is walked, and walking it untouched is enough; the
 *           Setup page leads to the wizard; the window's track ends at the
 *           measured rail (ph-guaj, ph-uldn)
 *   ledger  a full ledger behind a roster that says 0, as a hub before Valence
 *           rfc-hgon reports it after a restart (the count is zeroed on the wire
 *           until the revoke): every device named, an approval says the ledger is
 *           full, a revoke asks first and frees a slot, and the next approval
 *           lands (ph-pp5j)
 * Screenshots: test/evidence/setup-wizard.png, ledger-rows.png, ledger-full.png.
 *
 * Constraints: private ports and state; every sim is killed on every exit path.
 * Build first (`npm run build:only`). SKIPs without a neutrino-sim.
 * Run: node test/setup-ledger-live.mjs   (NEUTRINO_SIM=<exe> for another build)
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createSession, toHex, ACCESS, PRIORITY } from '../../Valence/clients/js/index.js';
import { acquireToken } from '../../Valence/clients/js/credentials.js';
import { CORE_CHANNEL } from '../../Valence/clients/js/generated/registry_vocab.js';
import { parseFrames, FRAME } from '../../Valence/clients/js/frames.js';
import { startSim, serveBundle } from './live-sim.mjs';
import { goTab } from './nav.mjs';
import { EVIDENCE } from './dist.mjs';

let fails = 0;
const ok = (name, cond, extra) => {
  console.log('  [' + (cond ? 'PASS' : 'FAIL') + '] ' + name + (extra !== undefined && !cond ? '  -- ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = await fn(); if (v) return v; } return null; };
const inst = (n) => new Uint8Array(8).fill(n);
const ME = inst(0xd1);

function dial(sim, name, id, extra = {}) {
  const s = createSession({ host: '127.0.0.1', port: sim.port, clientKind: 'webui', clientName: name, instanceId: id, autoReconnect: false, ...extra });
  return new Promise((res, rej) => { setTimeout(() => rej(new Error(name + ': not live')), 8000); s.on('live', () => res(s)); s.connect(); });
}
/** The first knock in the pairing window of a fresh ledger: a configure token for `ME`. */
async function claim(sim) {
  const s = await dial(sim, 'console', ME);
  const g = new Promise((res) => s.on('pairGrant', res));
  s.sendPairReq();
  const grant = await g;
  s.close();
  return grant;
}

mkdirSync(EVIDENCE, { recursive: true });
const browser = await chromium.launch();
async function open(sim, token, lie = null) {
  const ctx = await browser.newContext({ viewport: { width: 1428, height: 900 } });
  await ctx.addInitScript(([port, tok, id]) => {
    localStorage.setItem('valence.tok.127.0.0.1:' + port, tok); localStorage.setItem('valence.instance', id);
  }, [sim.port, toHex(token), toHex(ME)]);
  const page = await ctx.newPage();
  if (lie) await page.routeWebSocket(new RegExp(':' + sim.port + '/'), (ws) => {
    const hub = ws.connectToServer();
    ws.onMessage((m) => hub.send(m));
    hub.onMessage((m) => {
      if (lie.on && typeof m !== 'string') {
        for (const { header, payload } of parseFrames(new Uint8Array(m))) {
          if (header.type === FRAME.STATE && header.channel === CORE_CHANNEL.paired_devices_roster) { m = Buffer.from(m); m[m.length - payload.length + 2] = 0; }
        }
      }
      ws.send(m);
    });
  });
  page.on('pageerror', (e) => ok('no page error', false, e.message));
  await page.goto(await serveBundle(sim.port, sim.http));
  return page;
}

console.log('setup');
{
  const sim = await startSim({ homed: false, extra: ['--uncommissioned', '--pairing-window', '--home-sense-at', '-120', '--rail-end-at', '154'] });
  if (!sim) { console.log('SKIP: no neutrino-sim (set NEUTRINO_SIM)'); process.exit(0); }
  const { token, role } = await claim(sim);
  ok('the pairing window grants configure', role === ACCESS.configure, role);
  const page = await open(sim, token);
  const w = await dial(sim, 'watcher', inst(0xd2), { token: () => acquireToken('127.0.0.1:' + sim.http), subscriptions: [[0x1000, 1, PRIORITY.normal]] });
  const cfg = { stroke: 0 };
  w.on('state', (ch, s) => { if ('measured_stroke' in s) Object.assign(cfg, { stroke: s.measured_stroke, min: s.window_min, max: s.window_max }); });
  const start = async () => { try { await w.sendIntent(0x3200, { 1: true }); await w.sendIntent(0x3200, { 1: false }); return 'started'; } catch (e) { return e.detail || e.message; } };

  await w.sendHome(1);
  await until(() => cfg.stroke > 0, 40000);
  ok('homed for real', cfg.stroke > 200 && cfg.stroke < 300, cfg);
  const owed = await start();
  ok('homing alone leaves the machine refusing a start', /set in Setup/.test(owed), owed);

  const tab = await until(() => page.$$eval('[data-tab-id^="cat"]', (ts) => ts.find((t) => /^\s*Setup\s*$/.test(t.textContent))?.dataset.tabId), 20000);
  await goTab(page, tab);
  await page.getByRole('button', { name: 'Set up this machine' }).click();
  await page.waitForSelector('.wizard');
  const steps = await page.locator('.wizard .rail button').allTextContents();
  for (let i = 0; i < steps.length; i++) {
    if (/window/i.test(steps[i])) {
      const top = Number(await page.locator('.wizard input.range-hi').getAttribute('max'));
      ok('the window track ends at the measured rail', Math.abs(top - cfg.stroke) < 0.01, { top, cfg });
      await page.screenshot({ path: join(EVIDENCE, 'setup-wizard.png') });
    }
    await page.locator('.wizard .acts .primary').click();
  }
  ok('Done closes the wizard', await page.locator('.wizard').count() === 0);
  await sleep(1200);
  const before = { ...cfg };
  const went = await start();
  ok('walking the wizard untouched is enough: a start is accepted', went === 'started', went);
  ok('and it changed no value', before.min === 0 && Math.abs(before.max - cfg.max) < 0.01, before);
  w.close();
  await page.context().close();
}

console.log('ledger');
{
  const sim = await startSim({ extra: ['--pairing-window'] });
  const { token } = await claim(sim);
  const admin = await dial(sim, 'console', ME, { token });
  const approve = async (by, name, id) => {
    const s = await dial(sim, name, id);
    s.sendPairReq({ role: ACCESS.configure });   // a configure ask always queues for an approval
    await sleep(300);
    const r = await by.sendIntent(CORE_CHANNEL.session_admin, { 1: 2, 3: id, 4: ACCESS.control }).then(() => 'ok', (e) => e.name + ' ' + e.message);
    s.close();
    return r;
  };
  for (let i = 1; i < 8; i++) { const r = await approve(admin, 'tablet ' + i, inst(i)); if (r !== 'ok') ok('device ' + i + ' paired', false, r); }
  admin.close();

  const lie = { on: true };
  const page = await open(sim, token, lie);
  await until(() => page.$('[data-tab-id="pairing"]'), 20000);
  await goTab(page, 'pairing');
  const rows = () => page.$$eval('section[aria-labelledby="pp-ledger"] li', (ls) => ls.map((l) => l.textContent.replace(/\s+/g, ' ').trim()));
  const full = await until(async () => { const r = await rows(); return r.length === 8 && r.every((t) => /Revoke/.test(t)) && r; }, 15000);
  ok('every paired device is listed by name, though the hub says 0', !!full && full.filter((t) => /tablet \d/.test(t)).length === 7, full || await rows());
  ok('this client\'s own entry is marked', !!full && full.filter((t) => /this client/.test(t)).length === 1, full);
  await page.locator('section[aria-labelledby="pp-ledger"]').screenshot({ path: join(EVIDENCE, 'ledger-rows.png') });

  const line = (sec) => page.textContent('section[aria-labelledby="' + sec + '"] .pane-status');
  const joiner = await dial(sim, 'phone', inst(0x99));
  joiner.sendPairReq({ role: ACCESS.configure });
  await page.locator('.knocks button', { hasText: 'Approve' }).click();
  await until(async () => /full/.test(await line('pp-knocks')), 5000);
  ok('an approval on a full ledger says so', /Trust ledger full: revoke a device/.test(await line('pp-knocks')), await line('pp-knocks'));
  ok('the top strip says it too', /trust ledger full/.test(await page.textContent('.st-text')), await page.textContent('.st-text'));
  await page.screenshot({ path: join(EVIDENCE, 'ledger-full.png') });

  const target = page.locator('section[aria-labelledby="pp-ledger"] li', { hasText: 'tablet 3' }).getByRole('button', { name: 'Revoke' });
  await target.click();
  lie.on = false;
  ok('a revoke asks first', await until(() => page.locator('[role=alertdialog], [role=dialog]').filter({ hasText: 'Revoke tablet 3' }).count(), 3000) === 1);
  await page.locator('[role=alertdialog], [role=dialog]').getByRole('button', { name: 'Revoke' }).click();
  const left = await until(async () => { const r = await rows(); return r.filter((t) => /Revoke/.test(t)).length === 7 && !r.some((t) => /tablet 3/.test(t)) && r; });
  ok('the revoked device leaves the list', !!left, left || await rows());
  ok('its line says when it binds', /Revoked tablet 3: takes effect at its next connection/.test(await line('pp-ledger')), await line('pp-ledger'));

  const got = new Promise((res) => joiner.on('pairGrant', (g) => res(g.role)));
  await page.locator('.knocks button', { hasText: 'Approve' }).click();
  ok('the freed slot takes the new device', await Promise.race([got, sleep(5000)]) === ACCESS.control);
  ok('and it is listed', !!await until(async () => (await rows()).some((t) => /phone/.test(t))), await rows());
  joiner.close();
}

await browser.close();
console.log(fails ? '\nFAIL -- ' + fails + ' check(s)' : '\nPASS -- setup and trust ledger, live');
process.exit(fails ? 1 : 0);
