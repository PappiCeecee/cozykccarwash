// Shared jsdom harness: loads the real pages of the site with a mocked fetch (nothing touches the network).
import { JSDOM, ResourceLoader, VirtualConsole } from 'jsdom';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PAGES = ['index.html', 'services.html', 'cozy-wednesday.html', 'gallery.html', 'deals.html', 'about.html', 'news.html', 'contact.html', 'book.html', 'legal.html', 'verify.html'];
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOW = '2026-12-30T08:00:00Z'; // a Wednesday, 10:00 in Johannesburg
export const OK = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ success: true }) });
export const REJECT = () => Promise.resolve({ ok: false, status: 400, json: async () => ({ success: false, message: 'nope' }) });
export const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

class Loader extends ResourceLoader { // serves the repo as http://localhost/, never the network; `patch` is appended to data.js
  constructor(patch, api) { super(); this.patch = patch; this.api = api; }
  fetch(url) {
    const u = new URL(url);
    if (u.hostname !== 'localhost' || u.pathname.endsWith('.css')) return Promise.resolve(Buffer.from(''));
    let body = fs.readFileSync(path.join(ROOT, u.pathname));
    if (u.pathname === '/js/data.js') body = Buffer.from(body + this.patch);
    if (u.pathname === '/config.js' && this.api) body = Buffer.from(body + `\nwindow.CKC_API.url = ${JSON.stringify(this.api)};`);
    return Promise.resolve(body);
  }
}

/** Loads a page. Returns { w, calls, errors, eval }. `calls` collects every fetch the page makes. */
const opened = [];
/** Closes every page opened so far (stops their timers so the test process can exit). */
export const closeAll = () => { while (opened.length) opened.pop().window.close(); };

export async function load(file, { query = '', fetchImpl = OK, key = 'test-key', patch = '', api = '', setup } = {}) {
  const calls = [], errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(e.message)); vc.on('error', e => errors.push(String(e)));
  const dom = new JSDOM(read(file), {
    url: `http://localhost/${file}${query}`, runScripts: 'dangerously', resources: new Loader(patch, api), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      const Real = w.Date, fixed = new Real(NOW).getTime(), t0 = Real.now(); // the page's clock starts at NOW and then runs normally
      w.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(fixed + Real.now() - t0); } static now() { return fixed + Real.now() - t0; } };
      w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
      w.HTMLDialogElement.prototype.close = function () { if (this.hasAttribute('open')) { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); } };
      w.CSS = { escape: s => s };
      w.fetch = (...a) => { calls.push(a); return fetchImpl(...a); };
      setup?.(w);
    },
  });
  opened.push(dom);
  const w = dom.window;
  await new Promise(r => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', r)));
  if (w.CKC_FORM && key !== undefined) w.CKC_FORM.key = key;
  return { w, calls, errors, ev: code => w.eval(code) };
}
export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function until(fn, what = 'condition') { for (let i = 0; i < 200; i++) { if (fn()) return; await wait(10); } throw new Error('timed out waiting for ' + what); }
export const type = (w, el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
export const body = c => JSON.parse(c[1].body);
export const $ = (w, s) => w.document.querySelector(s);
export const $$ = (w, s) => [...w.document.querySelectorAll(s)];
