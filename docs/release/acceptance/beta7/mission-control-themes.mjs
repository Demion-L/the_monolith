// Mission Control from an INSTALLED tarball in headless Chrome: every section, three themes, desktop and phone.
// usage: node mission-control-themes.mjs <monolith binary> <screenshot dir>   (run inside a MONOLITH project)
// Checks mechanics only (renders, theme applied, no console or network errors, no sideways page scroll).
// How it looks is the owner's judgement (DEC-2026-0007).
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [bin, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const BASE = 'http://127.0.0.1:4794/';
const SKINS = ['cosmic-glass', 'elegant-glass', 'corporate'];
const SIZES = { desktop: [1440, 900, false], phone: [390, 844, true] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'mc-chrome-'));
const before = execSync('git status --porcelain', { encoding: 'utf8' });
const ui = spawn(process.execPath, [bin, 'ui', '--port', '4794'], { stdio: 'ignore' });
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9391', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let failed = 0;
const check = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ` — ${detail}`}`); if (!cond) failed++; };

try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(100);
    target = await fetch('http://127.0.0.1:9391/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => undefined);
  }
  for (let i = 0; i < 100; i++) { if (await fetch(BASE).then((r) => r.ok).catch(() => false)) break; await sleep(100); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const waiting = new Map(); const errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) return waiting.get(d.id)?.(d);
    if (d.method === 'Runtime.exceptionThrown') errors.push(`exception: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(`console: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) errors.push(`${d.params.response.status} ${d.params.response.url}`);
    if (d.method === 'Network.loadingFailed' && !d.params.canceled) errors.push(`load failed: ${d.params.errorText}`);
  };
  const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
  for (const d of ['Page', 'Runtime', 'Network']) await cdp(`${d}.enable`);
  const load = async (url) => { await cdp('Page.navigate', { url: 'about:blank' }); await cdp('Page.navigate', { url }); await sleep(2500); };

  const sections = ['overview', 'history', 'roadmap', 'graph', 'handover', 'knowledge', 'decisions', 'diagnostics'];
  for (const [size, [width, height, mobile]] of Object.entries(SIZES)) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    for (const skin of SKINS) {
      await load(BASE);
      await js(`localStorage.setItem('monolith.skin', '${skin}')`);
      const bad = [];
      errors.length = 0;
      for (const s of sections) {
        await load(`${BASE}#${s}`);
        // a section still saying it is loading has not been checked
        for (let i = 0; i < 100 && (await js(`/Loading [a-z ]*…/.test(document.body.innerText)`)); i++) await sleep(200);
        if (await js(`/Loading [a-z ]*…/.test(document.body.innerText)`)) bad.push(`${s}: still loading`);
        const state = await js(`({ skin: document.documentElement.dataset.skin, text: document.body.innerText.length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth })`);
        if (state?.skin !== skin) bad.push(`${s}: skin ${state?.skin}`);
        if (!(state?.text > 100)) bad.push(`${s}: nothing rendered`);
        if (state?.over > 1) bad.push(`${s}: page scrolls sideways by ${state.over}px`);
        const shot = await cdp('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(out, `${size}-${skin}-${s}.png`), Buffer.from(shot.result.data, 'base64'));
      }
      check(`${size} ${skin}: ${sections.length} sections render`, bad.length === 0, bad.join('; '));
      check(`${size} ${skin}: no console or network errors`, errors.length === 0, [...new Set(errors)].slice(0, 5).join(' | '));
    }
  }
  // beta.5 saved the id 'classic' for what is now Elegant Glass
  await load(BASE);
  await js(`localStorage.setItem('monolith.skin', 'classic')`);
  await load(BASE);
  check("saved 'classic' opens as Elegant Glass", (await js('document.documentElement.dataset.skin')) === 'elegant-glass');
  ws.close();
} finally {
  ui.kill(); chrome.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
check('browsing wrote nothing to the project', execSync('git status --porcelain', { encoding: 'utf8' }) === before);
console.log(failed ? 'RESULT fail' : 'RESULT pass');
process.exit(failed ? 1 : 0);
