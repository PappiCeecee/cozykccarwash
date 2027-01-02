// The verification panel, in jsdom, against a scripted fake of the verification API (npm test).
// The real server rules are tested in backend/otp.test.mjs; here we check every input, countdown, error and transition in the browser code.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import fs from 'node:fs';
import { closeAll, load, wait, until, type, body, read, $, $$ } from './harness.mjs';

const API = 'http://api.test';
const json = (status, b) => ({ ok: status >= 200 && status < 300, status, json: async () => b });
const TOKEN = c => c.repeat(43);

function fakeApi(o = {}) {
  const st = { code: '4821', id: 'a'.repeat(32), attempts: 0, calls: [], resendIn: 30, verifyDelay: 0, requestError: null, verifyError: null, trusted: new Map(), ...o };
  st.impl = async (url, init = {}) => {
    const path = new URL(url).pathname, b = init.body ? JSON.parse(init.body) : {};
    st.calls.push({ path, b, init });
    if (path === '/v1/otp/request') return st.requestError ? (st.requestError instanceof Error ? Promise.reject(st.requestError) : json(...st.requestError)) : json(200, { challengeId: st.id, length: 4, expiresIn: 600, resendIn: st.resendIn });
    if (path === '/v1/otp/verify') {
      await wait(st.verifyDelay);
      if (st.verifyError) return st.verifyError instanceof Error ? Promise.reject(st.verifyError) : json(...st.verifyError);
      if (b.challengeId !== st.id) return json(410, { error: 'expired' });
      if (b.code === st.code) return json(200, { ok: true, session: TOKEN('s'), device: TOKEN('d'), expiresIn: 43200, deviceExpiresIn: 2592000 });
      st.attempts++; return json(401, { error: 'invalid_code', attemptsLeft: Math.max(0, 5 - st.attempts) });
    }
    if (path === '/v1/device/resume') return st.trusted.get(b.email) === b.device ? json(200, { trusted: true, session: TOKEN('r'), expiresIn: 43200 }) : json(401, { trusted: false });
    if (path === '/v1/session/end') return json(200, { ok: true });
    return json(404, { error: 'not_found' });
  };
  st.count = p => st.calls.filter(c => c.path === p).length;
  return st;
}
const calm = w => { const mm = w.matchMedia; w.matchMedia = q => ({ ...mm(q), matches: /reduced-motion/.test(q) }); }; // short transitions in tests

// ---- typing helpers: a keydown first (it may be cancelled), then the value and an input event ----
const key = (w, el, k) => { const e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };
const typeDigit = (w, el, d) => { const e = key(w, el, d); if (!e.defaultPrevented) { el.value = d; el.dispatchEvent(new w.Event('input', { bubbles: true })); } return e; };
const paste = (w, el, text) => { const e = new w.Event('paste', { bubbles: true, cancelable: true }); e.clipboardData = { getData: () => text }; el.dispatchEvent(e); return e; };
const code = w => $$(w, '.otp-box').map(b => b.value).join('');
const enterCode = (w, c) => [...c].forEach((d, i) => typeDigit(w, $$(w, '.otp-box')[i], d));

/** the standalone page, past the email step: the code panel is showing */
async function inbox(o = {}) {
  const api = fakeApi(o.api), page = await load('verify.html', { api: API, fetchImpl: api.impl, setup: o.motion ? undefined : calm });
  const { w } = page;
  type(w, $(w, '#otp-email'), o.email ?? 'jane@example.com'); $(w, '.s-email').requestSubmit();
  await until(() => api.count('/v1/otp/request') === 1 && $(w, '.otp-card').dataset.state === 'enter' && !$(w, '.otp-msg[data-kind=info]')?.textContent.includes('Sending'), 'code panel');
  return { ...page, api };
}
const state = w => $(w, '.otp-card').dataset.state;
const msg = w => $(w, '.s-enter .otp-msg').textContent;

test('off by default: the verification page says so and booking never asks for a code', async () => {
  const { w, errors } = await load('verify.html');
  assert.equal(w.CKCOtp.enabled, false);
  assert.match($(w, '#otp-root').textContent, /not switched on yet/); assert.equal($(w, '#otp-root a').getAttribute('href'), 'book.html');
  assert.deepEqual(errors, []);
  assert.equal((await load('book.html')).w.CKCOtp.enabled, false);
});

test('email step: a bad address is refused in the browser; a good one asks the server for a code and shows the panel', async () => {
  const api = fakeApi(), { w } = await load('verify.html', { api: API, fetchImpl: api.impl, setup: calm });
  assert.equal(w.CKCOtp.enabled, true); assert.equal(state(w), 'email');
  type(w, $(w, '#otp-email'), 'not-an-email'); $(w, '.s-email').requestSubmit();
  assert.match($(w, '.otp-emsg').textContent, /valid email/); assert.equal(api.calls.length, 0);
  type(w, $(w, '#otp-email'), ' Jane@Example.com '); $(w, '.s-email').requestSubmit();
  await until(() => api.count('/v1/otp/request') === 1, 'request');
  assert.deepEqual(api.calls[0].b, { email: 'jane@example.com' }); assert.equal(api.calls[0].init.method, 'POST');
  assert.equal(api.calls[0].init.headers['content-type'], 'application/json');
  await until(() => $(w, '.otp-boxes input') === w.document.activeElement, 'focus on the first box');
  assert.equal(state(w), 'enter');
  assert.equal($(w, '.s-enter .otp-h').textContent, 'Check your inbox');
  assert.equal($(w, '.s-enter .otp-sub').textContent, 'Enter the 4-digit code we sent to your email address.');
  assert.equal($(w, '.otp-email').textContent, 'jane@example.com');
  assert.equal($$(w, '.otp-box').length, 4); assert.match($(w, '.otp-resend').textContent, /Didn.t get a code\?/);
});

test('the address is shown as text, never as markup', async () => {
  const evil = '"><svg/onload=1>@x.com', { w } = await inbox({ email: evil });
  assert.equal($(w, '.otp-email').textContent, evil.toLowerCase()); assert.equal($$(w, '.otp-card svg[onload]').length, 0);
});

test('boxes: digits only, auto-advance, backspace goes back, arrows and paste work, Verify waits for four digits', async () => {
  const { w } = await inbox(), box = () => $$(w, '.otp-box'), go = $(w, '.otp-go'), active = () => box().indexOf(w.document.activeElement);
  assert.equal(go.disabled, true); assert.equal(box()[0].getAttribute('autocomplete'), 'one-time-code'); assert.equal(box()[0].inputMode, 'numeric');
  for (const bad of ['a', 'Z', '-', ' ', '.', '@']) assert.equal(key(w, box()[0], bad).defaultPrevented, true, `"${bad}" refused`);
  for (const ok of ['0', '7', 'Tab', 'Shift']) assert.equal(key(w, box()[0], ok).defaultPrevented, false, `${ok} allowed`);
  box()[0].value = 'x'; box()[0].dispatchEvent(new w.Event('input', { bubbles: true })); assert.equal(box()[0].value, '', 'letters that arrive anyway are stripped');
  typeDigit(w, box()[0], '4'); assert.equal(active(), 1);
  typeDigit(w, box()[1], '8'); typeDigit(w, box()[2], '2'); assert.equal(active(), 3); assert.equal(go.disabled, true, 'three digits is not enough');
  typeDigit(w, box()[3], '1'); assert.equal(code(w), '4821'); assert.equal(go.disabled, false); assert.equal(active(), 3, 'stays on the last box');
  key(w, box()[3], 'Backspace'); assert.equal(code(w), '482'); assert.equal(go.disabled, true);
  key(w, box()[3], 'Backspace'); assert.equal(code(w), '48', 'an empty box steps back and clears the previous one'); assert.equal(active(), 2);
  key(w, box()[2], 'ArrowLeft'); assert.equal(active(), 1); key(w, box()[1], 'ArrowRight'); assert.equal(active(), 2);
  key(w, box()[2], 'Home'); assert.equal(active(), 0); key(w, box()[0], 'End'); assert.equal(active(), 3);
  key(w, box()[1], 'Delete'); assert.equal(code(w), '4'); // box 2 cleared in place
  paste(w, box()[2], 'Your code is 90-17 ok'); assert.equal(code(w), '9017'); assert.equal(go.disabled, false);
  paste(w, box()[0], 'abc'); assert.equal(code(w), '9017', 'a paste without digits changes nothing');
  box().forEach(b => { b.value = ''; }); box()[0].value = '3'; paste(w, box()[1], '56'); assert.equal(code(w), '356', 'a short paste fills from the current box');
  box()[0].value = '1234'; box()[0].dispatchEvent(new w.Event('input', { bubbles: true })); assert.equal(code(w), '1234', 'keyboard code suggestions fill every box');
});

test('a wrong code: clear message with the tries left, boxes cleared, refocused; running out asks for a new code', async () => {
  const { w, api } = await inbox(), go = $(w, '.otp-go');
  const tries = [];
  for (let i = 0; i < 5; i++) { enterCode(w, '0000'); go.click(); await until(() => msg(w) && !go.hasAttribute('aria-busy') && api.count('/v1/otp/verify') === i + 1 && /tr|Too many/.test(msg(w)) && msg(w) !== tries.at(-1), `error ${i}`); tries.push(msg(w)); if (i < 4) assert.equal(code(w), '', 'cleared'); }
  assert.deepEqual(tries.slice(0, 4), ["That code isn't right. 4 tries left.", "That code isn't right. 3 tries left.", "That code isn't right. 2 tries left.", "That code isn't right. 1 try left."]);
  assert.match(tries[4], /Too many wrong tries\. Request a new code/); assert.equal($(w, '.otp-msg[data-kind=err]') !== null, true);
  enterCode(w, '4821'); assert.equal(go.disabled, true, 'locked until a new code is requested');
  assert.equal(state(w), 'enter');
});

test('Verify cannot be sent twice: one request while busy, with a loading state', async () => {
  const { w, api } = await inbox({ api: { verifyDelay: 150 } }), go = $(w, '.otp-go');
  enterCode(w, '4821'); go.click(); go.click(); key(w, $$(w, '.otp-box')[3], 'Enter');
  assert.equal(go.hasAttribute('aria-busy'), true, 'loading indicator on'); assert.equal(go.disabled, true);
  assert.equal($$(w, '.otp-box').every(b => b.readOnly), true, 'boxes locked while checking');
  await until(() => state(w) === 'ok', 'success'); assert.equal(api.count('/v1/otp/verify'), 1);
});

test('success: the boxes turn into a green square and tick, the button reads Verified, then the verified screen appears', async () => {
  const { w, api } = await inbox(), go = $(w, '.otp-go');
  enterCode(w, '4821'); go.click();
  await until(() => state(w) === 'ok', 'ok state');
  assert.equal(go.classList.contains('ok'), true); assert.equal($(w, '.otp-go .lbl').textContent, 'Verified'); assert.equal(go.disabled, true); assert.equal(go.hasAttribute('aria-busy'), false, 'no spinner next to the tick');
  assert.ok($(w, '.otp-morph svg path')); assert.equal(msg(w), '');
  assert.deepEqual(api.calls.find(c => c.path === '/v1/otp/verify').b, { challengeId: 'a'.repeat(32), code: '4821', label: 'Computer' });
  await until(() => state(w) === 'done', 'verified screen');
  assert.equal($(w, '.s-done .otp-h').textContent, 'You\u2019re verified');
  assert.equal($(w, '.s-done .otp-sub').textContent, 'Your email is confirmed and this browser is now trusted. Welcome back.');
  assert.deepEqual($$(w, '.otp-status li').map(l => l.textContent), ['Email confirmed', 'Device trusted']);
  assert.equal($(w, '.otp-continue').textContent.trim(), 'Continue \u2192'); assert.equal($(w, '.otp-replay').textContent, 'Replay demo');
  assert.equal(w.document.activeElement, $(w, '.s-done .otp-h'), 'focus moves to the new heading');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('ckc_device')), { email: 'jane@example.com', token: TOKEN('d') });
  assert.equal(JSON.parse(w.sessionStorage.getItem('ckc_session')), TOKEN('s'));
});

test('countdown: "Resend in Ns" counts down, enables at zero, and a new code replaces the old one', async () => {
  const { w, api } = await inbox({ api: { resendIn: 1 } }), again = $(w, '.otp-again');
  assert.match(again.textContent, /^Resend in [01]s$/); assert.equal(again.disabled, true);
  await until(() => !again.disabled, 'resend enabled'); assert.equal(again.textContent, 'Resend code');
  enterCode(w, '1111'); api.id = 'b'.repeat(32); api.resendIn = 2;
  again.click(); await until(() => api.count('/v1/otp/request') === 2 && /new code/.test(msg(w)), 'second request');
  assert.equal(code(w), '', 'boxes cleared for the new code'); assert.match(again.textContent, /^Resend in [12]s$/); assert.equal(again.disabled, true);
  enterCode(w, '4821'); $(w, '.otp-go').click(); await until(() => state(w) === 'ok', 'verifies against the new challenge');
  assert.equal(api.calls.findLast(c => c.path === '/v1/otp/verify').b.challengeId, 'b'.repeat(32));
});

test('server limits are explained: cooldown, rate limit, mail failure and lost network all leave the panel usable', async () => {
  const cases = [
    [[429, { error: 'cooldown', retryAfter: 12 }], /Please wait 12 seconds before asking for another code\./, /^Resend in 1[12]s$/],
    [[429, { error: 'rate_limited', retryAfter: 1800 }], /Too many codes requested\. Please try again in 30 minutes\./, /^Resend in \d+s$/],
    [[502, { error: 'mail_failed' }], /couldn't send the email/, /^Resend code$/],
    [new TypeError('offline'), /couldn't reach the verification service/, /^Resend code$/],
  ];
  for (const [err, say, btn] of cases) {
    const api = fakeApi({ requestError: err }), { w } = await load('verify.html', { api: API, fetchImpl: api.impl, setup: calm });
    type(w, $(w, '#otp-email'), 'jane@example.com'); $(w, '.s-email').requestSubmit();
    await until(() => say.test(msg(w)), String(say));
    assert.match($(w, '.otp-again').textContent, btn); assert.equal($(w, '.otp-msg[data-kind=err]') !== null, true);
    if (btn.source.includes('Resend code')) { assert.equal($(w, '.otp-again').disabled, false); api.requestError = null; $(w, '.otp-again').click(); await until(() => state(w) === 'enter' && code(w) === '' && !$(w, '.otp-again').disabled === false || api.count('/v1/otp/request') === 2, 'retry works'); }
  }
});

test('an expired code, a lost connection and a locked address are each explained in plain words', async () => {
  const { w, api } = await inbox(), go = $(w, '.otp-go');
  api.verifyError = [410, { error: 'expired' }]; enterCode(w, '4821'); go.click();
  await until(() => /expired/.test(msg(w)), 'expired'); assert.equal(msg(w), 'That code has expired. Request a new one.'); assert.equal(go.disabled, true);
  api.verifyError = null; api.id = 'c'.repeat(32); $(w, '.otp-again').disabled = false; $(w, '.otp-again').click();
  await until(() => api.count('/v1/otp/request') === 2 && !$(w, '.otp-box').readOnly && msg(w) === 'A new code is on its way.', 'new code unlocks the panel');
  api.verifyError = new TypeError('offline'); enterCode(w, '4821'); go.click();
  await until(() => /couldn't reach/.test(msg(w)), 'offline'); assert.equal(code(w), '4821', 'the digits are kept so they can simply retry'); assert.equal(go.disabled, false);
  api.verifyError = [429, { error: 'locked', retryAfter: 3000 }]; go.click();
  await until(() => /Too many attempts/.test(msg(w)), 'locked'); assert.match(msg(w), /try again in 50 minutes/); assert.equal(go.disabled, true);
});

test('Continue hands the session to the page; Replay demo signs this browser out on the server and starts over', async () => {
  const api = fakeApi(), { w } = await load('verify.html', { api: API, fetchImpl: api.impl, setup: calm });
  const host = w.document.createElement('div'); w.document.body.append(host); let got;
  const p = w.CKCOtp.mount(host, { standalone: true, onContinue: r => { got = r; } });
  host.querySelector('#otp-email').value = 'jane@example.com'; host.querySelector('.s-email').requestSubmit();
  await until(() => host.querySelector('.otp-card').dataset.state === 'enter' && api.count('/v1/otp/request') === 1);
  [...'4821'].forEach((d, i) => typeDigit(w, host.querySelectorAll('.otp-box')[i], d)); host.querySelector('.otp-go').click();
  await until(() => host.querySelector('.otp-card').dataset.state === 'done');
  host.querySelector('.otp-continue').click();
  assert.deepEqual(JSON.parse(JSON.stringify(got)), { email: 'jane@example.com', session: TOKEN('s'), device: TOKEN('d') });
  host.querySelector('.otp-replay').click(); await until(() => api.count('/v1/session/end') === 1 && host.querySelector('.otp-card').dataset.state === 'email');
  const end = api.calls.find(c => c.path === '/v1/session/end');
  assert.equal(end.init.headers.authorization, 'Bearer ' + TOKEN('s')); assert.deepEqual(end.b, { device: TOKEN('d') });
  assert.equal(w.localStorage.getItem('ckc_device'), null); assert.equal(w.sessionStorage.getItem('ckc_session'), null);
  assert.equal(host.querySelector('.otp-card').dataset.state, 'email'); p.destroy();
});

test('a trusted browser skips the code (same address only); a dead device token is forgotten', async () => {
  const api = fakeApi(); api.trusted.set('jane@example.com', TOKEN('d'));
  const { w } = await load('verify.html', { api: API, fetchImpl: api.impl, setup: w => { calm(w); w.localStorage.setItem('ckc_device', JSON.stringify({ email: 'jane@example.com', token: TOKEN('d') })); } });
  type(w, $(w, '#otp-email'), 'jane@example.com'); $(w, '.s-email').requestSubmit();
  await until(() => state(w) === 'done', 'trusted'); assert.equal(api.count('/v1/otp/request'), 0, 'no email was sent');
  assert.equal(JSON.parse(w.sessionStorage.getItem('ckc_session')), TOKEN('r'));
  assert.equal(await w.CKCOtp.resume('someone@else.com'), null); assert.equal(api.count('/v1/device/resume'), 1, 'another address never even asks the server');
  api.trusted.clear(); assert.equal(await w.CKCOtp.resume('jane@example.com'), null); assert.equal(w.localStorage.getItem('ckc_device'), null);
});

test('blocked storage does not break verification', async () => {
  const api = fakeApi(), { w, errors } = await load('verify.html', { api: API, fetchImpl: api.impl, setup: w => { calm(w); const boom = () => { throw new Error('blocked'); }; Object.defineProperty(w, 'localStorage', { get: boom }); Object.defineProperty(w, 'sessionStorage', { get: boom }); } });
  type(w, $(w, '#otp-email'), 'jane@example.com'); $(w, '.s-email').requestSubmit();
  await until(() => api.count('/v1/otp/request') === 1 && state(w) === 'enter'); enterCode(w, '4821'); $(w, '.otp-go').click();
  await until(() => state(w) === 'done'); assert.deepEqual(errors, []);
});

// ---------- inside the booking request ----------
async function bookWithVerification(o = {}) {
  const api = fakeApi(o.api), page = await load('book.html', { query: '?service=full&vehicle=sedan', api: API, setup: calm, fetchImpl: (u, i) => String(u).includes('web3forms') ? Promise.resolve(json(200, { success: true })) : api.impl(u, i) });
  const { w } = page;
  $$(w, '[data-day]')[0].click(); $$(w, '[data-time]')[1].click(); $(w, '#book-form').requestSubmit(); await until(() => $(w, '#b-name'));
  type(w, $(w, '#b-name'), 'Thandi Nkosi'); type(w, $(w, '#b-email'), 'thandi@example.com'); type(w, $(w, '#b-phone'), '082 123 4567');
  $(w, '#book-form').requestSubmit(); await until(() => $(w, '.review'));
  return { ...page, api, web3: () => page.calls.filter(c => String(c[0]).includes('web3forms')) };
}

test('booking with verification on: the code dialog opens first, and the request is sent only after the code is confirmed', async () => {
  const { w, api, web3 } = await bookWithVerification();
  $(w, '#book-form').requestSubmit();
  await until(() => $(w, 'dialog.otp-dlg[open]') && api.count('/v1/otp/request') === 1 && state(w) === 'enter', 'dialog');
  assert.equal(web3().length, 0, 'nothing is emailed before the address is confirmed'); assert.equal(api.calls[0].b.email, 'thandi@example.com');
  assert.equal($(w, '.otp-email').textContent, 'thandi@example.com'); assert.equal($$(w, '.otp-replay').length, 0, 'no replay inside the dialog');
  enterCode(w, '4821'); $(w, '.otp-go').click(); await until(() => state(w) === 'done');
  assert.equal(web3().length, 0, 'still waiting for Continue');
  $(w, '.otp-continue').click();
  await until(() => web3().length === 1, 'request sent'); assert.equal($(w, 'dialog.otp-dlg'), null, 'dialog removed');
  const b = JSON.parse(web3()[0][1].body);
  assert.equal(b['Email verified'], 'Yes, confirmed with a one-time code'); assert.equal(b.Email, 'thandi@example.com'); assert.match(b.Reference, /^CKC-\d{5}$/);
  await until(() => /Booking request received/.test($(w, '#book-root').textContent), 'success screen');
});

test('booking with verification on: closing the dialog sends nothing and explains; a second try after confirming does not ask again', async () => {
  const { w, api, web3 } = await bookWithVerification();
  $(w, '#book-form').requestSubmit(); await until(() => $(w, 'dialog.otp-dlg[open]') && state(w) === 'enter');
  $(w, '.otp-x').click(); await until(() => !$(w, 'dialog.otp-dlg'));
  await until(() => $(w, '#step-err').textContent, 'explanation');
  assert.equal(web3().length, 0); assert.match($(w, '#step-err').textContent, /confirm your email with the code we send/);
  const submit = $(w, '#book-form [type=submit]'); assert.equal(submit.hasAttribute('aria-busy'), false); assert.equal(submit.disabled, false, 'button usable again');
  $(w, '#book-form').requestSubmit(); await until(() => $(w, 'dialog.otp-dlg[open]') && state(w) === 'enter');
  enterCode(w, '4821'); $(w, '.otp-go').click(); await until(() => state(w) === 'done'); $(w, '.otp-continue').click();
  await until(() => web3().length === 1);
  assert.equal(api.count('/v1/otp/verify'), 1);
});

test('booking with verification on: a trusted browser is not asked, and the email still says it was verified', async () => {
  const api = fakeApi(); api.trusted.set('thandi@example.com', TOKEN('d'));
  const sent = [], { w } = await load('book.html', { query: '?service=full&vehicle=sedan', api: API, setup: w => { calm(w); w.localStorage.setItem('ckc_device', JSON.stringify({ email: 'thandi@example.com', token: TOKEN('d') })); },
    fetchImpl: (u, i) => String(u).includes('web3forms') ? (sent.push(JSON.parse(i.body)), Promise.resolve(json(200, { success: true }))) : api.impl(u, i) });
  $$(w, '[data-day]')[0].click(); $$(w, '[data-time]')[1].click(); $(w, '#book-form').requestSubmit(); await until(() => $(w, '#b-name'));
  type(w, $(w, '#b-name'), 'Thandi Nkosi'); type(w, $(w, '#b-email'), 'Thandi@Example.com'); type(w, $(w, '#b-phone'), '082 123 4567');
  $(w, '#book-form').requestSubmit(); await until(() => $(w, '.review')); $(w, '#book-form').requestSubmit();
  await until(() => sent.length === 1, 'sent without a dialog'); assert.equal($(w, 'dialog.otp-dlg'), null); assert.equal(api.count('/v1/otp/request'), 0);
  assert.equal(sent[0]['Email verified'], 'Yes, confirmed with a one-time code');
});

test('the code panel is built from fixed markup: the visitor\u2019s text only ever goes in as text', () => {
  const src = read('js/otp.js');
  const bad = src.split('\n').filter(l => /innerHTML/.test(l) && /email|value|msg|err|\bS\./i.test(l.replace(/innerHTML = TPL\(standalone\)/, '')));
  assert.deepEqual(bad, []);
  assert.ok(!/https?:\/\/(?!api\.)/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'no third-party addresses in the script');
  assert.ok(fs.existsSync(new URL('../css/otp.css', import.meta.url)));
});

after(closeAll);
