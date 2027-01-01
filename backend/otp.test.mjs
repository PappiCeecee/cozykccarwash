// node --test backend/otp.test.mjs : the verification rules, with a fake clock and a fake mailer, plus the HTTP layer on a real socket.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './store.mjs';
import { createService, DEFAULTS } from './otp.mjs';
import { createApp, loadConfig } from './server.mjs';
import { resendMailer } from './mail.mjs';

const SECRET = 'test-secret-test-secret-test-secret-123';
function make(cfg = {}) {
  const clock = { t: 1_800_000_000 }, sent = [];
  const mailer = { fail: false, async sendCode(to, code) { if (this.fail) throw new Error('down'); sent.push({ to, code }); } };
  const db = openDb(':memory:'), service = createService({ db, secret: SECRET, mailer, now: () => clock.t, cfg });
  return { db, service, clock, sent, mailer, last: () => sent.at(-1) };
}
const wrongCode = code => String((Number(code) + 1) % 10000).padStart(4, '0');
const IP = '10.0.0.1';

test('a request emails a 4-digit code and never returns it; only a keyed hash is stored', async () => {
  const { service, sent, db } = make();
  const r = await service.request('Jane@Example.com ', IP);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['challengeId', 'expiresIn', 'length', 'resendIn']);
  assert.equal(r.body.length, 4); assert.equal(r.body.expiresIn, 600); assert.equal(r.body.resendIn, 30);
  assert.equal(sent.length, 1); assert.equal(sent[0].to, 'jane@example.com'); assert.match(sent[0].code, /^\d{4}$/);
  assert.ok(!JSON.stringify(r.body).includes(sent[0].code));
  const row = db.prepare('SELECT * FROM challenges').get();
  assert.notEqual(row.code_hash, sent[0].code); assert.match(row.code_hash, /^[0-9a-f]{64}$/);
  assert.ok(!Object.values(row).some(v => String(v).includes('jane')), 'the address itself is not stored with the code');
});

test('invalid email is refused before anything is sent', async () => {
  const { service, sent } = make();
  for (const e of ['', 'nope', 'a@b', 'a b@c.com', null, 42, 'x'.repeat(260) + '@a.com']) assert.equal((await service.request(e, IP)).status, 400, String(e));
  assert.equal(sent.length, 0);
});

test('the right code verifies once: session and trusted device are issued, and the code cannot be reused', async () => {
  const { service, last } = make();
  const { body } = await service.request('a@example.com', IP);
  const v = service.verify(body.challengeId, last().code, IP, 'Phone');
  assert.equal(v.status, 200); assert.equal(v.body.ok, true);
  assert.ok(v.body.session.length >= 40 && v.body.device.length >= 40 && v.body.session !== v.body.device);
  assert.equal(service.session(v.body.session).status, 200);
  assert.equal(service.session('x'.repeat(43)).status, 401);
  assert.equal(service.verify(body.challengeId, last().code, IP).status, 410, 'second use is refused');
});

test('session and device tokens are stored only as hashes', async () => {
  const { service, last, db } = make();
  const { body } = await service.request('a@example.com', IP);
  const v = service.verify(body.challengeId, last().code, IP).body;
  const all = JSON.stringify([db.prepare('SELECT * FROM sessions').all(), db.prepare('SELECT * FROM devices').all()]);
  assert.ok(!all.includes(v.session) && !all.includes(v.device));
});

test('a wrong code counts down the attempts; after 5 the right code no longer works', async () => {
  const { service, last } = make();
  const { body } = await service.request('a@example.com', IP);
  const bad = wrongCode(last().code), left = [];
  for (let i = 0; i < 5; i++) { const r = service.verify(body.challengeId, bad, IP); assert.equal(r.status, 401); left.push(r.body.attemptsLeft); }
  assert.deepEqual(left, [4, 3, 2, 1, 0]);
  assert.equal(service.verify(body.challengeId, last().code, IP).status, 410);
});

test('codes expire after 10 minutes', async () => {
  const { service, last, clock } = make();
  const { body } = await service.request('a@example.com', IP);
  clock.t += 599; assert.equal(service.verify(body.challengeId, wrongCode(last().code), IP).status, 401, 'still alive at 599s');
  clock.t += 2; assert.equal(service.verify(body.challengeId, last().code, IP).status, 410);
});

test('resend cooldown: too early is refused with the time left, then a new code replaces the old one', async () => {
  const { service, last, clock, sent } = make();
  const first = (await service.request('a@example.com', IP)).body, oldCode = last().code;
  clock.t += 10;
  const early = await service.request('a@example.com', IP);
  assert.equal(early.status, 429); assert.equal(early.body.error, 'cooldown'); assert.equal(early.body.retryAfter, 20);
  assert.equal(sent.length, 1);
  clock.t += 20;
  const second = await service.request('a@example.com', IP);
  assert.equal(second.status, 200); assert.equal(sent.length, 2);
  assert.equal(service.verify(first.challengeId, oldCode, IP).status, 410, 'the old code is dead');
  assert.equal(service.verify(second.body.challengeId, last().code, IP).status, 200);
});

test('limits: 5 codes an hour per address, 20 an hour per IP', async () => {
  const a = make();
  for (let i = 0; i < 5; i++) { assert.equal((await a.service.request('a@example.com', IP)).status, 200); a.clock.t += 31; }
  const over = await a.service.request('a@example.com', IP);
  assert.equal(over.status, 429); assert.equal(over.body.error, 'rate_limited'); assert.ok(over.body.retryAfter > 0);
  a.clock.t += 3600; assert.equal((await a.service.request('a@example.com', IP)).status, 200, 'window slides');

  const b = make();
  for (let i = 0; i < 20; i++) assert.equal((await b.service.request(`u${i}@example.com`, IP)).status, 200);
  assert.equal((await b.service.request('u99@example.com', IP)).status, 429);
  assert.equal((await b.service.request('u99@example.com', '10.0.0.2')).status, 200, 'another IP is unaffected');
});

test('10 wrong guesses in an hour lock the address even when the right code is then entered', async () => {
  const { service, last, clock } = make();
  let id;
  for (let round = 0; round < 2; round++) {
    id = (await service.request('a@example.com', IP)).body.challengeId; clock.t += 31;
    for (let i = 0; i < 5; i++) service.verify(id, wrongCode(last().code), IP);
  }
  id = (await service.request('a@example.com', IP)).body.challengeId;
  const r = service.verify(id, last().code, IP);
  assert.equal(r.status, 429); assert.equal(r.body.error, 'locked');
  clock.t += 3600; // the hour passes
  assert.equal(service.verify(id, last().code, IP).status, 410, 'and that code has long expired');
});

test('verify is rate limited per IP', async () => {
  const { service } = make();
  const id = 'a'.repeat(32);
  for (let i = 0; i < 30; i++) assert.equal(service.verify(id, '1234', IP).status, 410);
  assert.equal(service.verify(id, '1234', IP).status, 429);
  assert.equal(service.verify(id, '1234', '10.9.9.9').status, 410);
});

test('verify rejects malformed input without touching the database', () => {
  const { service } = make();
  for (const [id, code] of [['short', '1234'], ['a'.repeat(32), '12a4'], ['a'.repeat(32), '12345'], ['a'.repeat(32), ''], [null, '1234'], ['a'.repeat(32), { $ne: 1 }]])
    assert.equal(service.verify(id, code, IP).status, 400, JSON.stringify([id, code]));
});

test('a trusted device skips the code for the same address only, expires, and can be revoked', async () => {
  const { service, last, clock } = make();
  const { body } = await service.request('a@example.com', IP);
  const { device } = service.verify(body.challengeId, last().code, IP).body;
  const ok = service.resume('A@example.com', device, IP);
  assert.equal(ok.status, 200); assert.equal(ok.body.trusted, true); assert.equal(service.session(ok.body.session).status, 200);
  assert.equal(service.resume('other@example.com', device, IP).status, 401, 'bound to the address that was verified');
  assert.equal(service.resume('a@example.com', 'z'.repeat(43), IP).status, 401);
  clock.t += 29 * 86400; assert.equal(service.resume('a@example.com', device, IP).status, 200, 'use renews it');
  clock.t += 29 * 86400; assert.equal(service.resume('a@example.com', device, IP).status, 200);
  service.signOut(ok.body.session, device);
  assert.equal(service.session(ok.body.session).status, 401); assert.equal(service.resume('a@example.com', device, IP).status, 401);
});

test('an unused device expires after 30 days and a session after 12 hours', async () => {
  const { service, last, clock } = make();
  const { body } = await service.request('a@example.com', IP);
  const v = service.verify(body.challengeId, last().code, IP).body;
  clock.t += 12 * 3600 + 1; assert.equal(service.session(v.session).status, 401);
  clock.t += 30 * 86400; assert.equal(service.resume('a@example.com', v.device, IP).status, 401);
});

test('if the email cannot be sent: 502, the challenge is removed and there is no cooldown', async () => {
  const { service, mailer, db, sent } = make();
  mailer.fail = true;
  assert.equal((await service.request('a@example.com', IP)).status, 502);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM challenges').get().n, 0);
  mailer.fail = false;
  assert.equal((await service.request('a@example.com', IP)).status, 200); assert.equal(sent.length, 1);
});

test('cleanup removes old rows', async () => {
  const { service, db, clock } = make();
  await service.request('a@example.com', IP);
  clock.t += 2 * 86400; service.cleanup();
  for (const t of ['challenges', 'hits']) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
});

test('Resend mailer posts the code with the key, and fails loudly when refused', async () => {
  const calls = [];
  const ok = resendMailer({ apiKey: 're_key', from: 'Cozy <hi@example.com>', fetchImpl: async (u, o) => (calls.push([u, o]), { ok: true }) });
  await ok.sendCode('a@example.com', '4821', 600);
  const [url, opt] = calls[0], b = JSON.parse(opt.body);
  assert.equal(url, 'https://api.resend.com/emails'); assert.equal(opt.headers.authorization, 'Bearer re_key');
  assert.deepEqual(b.to, ['a@example.com']); assert.equal(b.from, 'Cozy <hi@example.com>');
  assert.ok(b.text.includes('4821') && b.html.includes('4821') && b.subject.includes('4821') && b.text.includes('10 minutes'));
  await assert.rejects(resendMailer({ apiKey: 'k', from: 'f', fetchImpl: async () => ({ ok: false, status: 403 }) }).sendCode('a@example.com', '1111', 600), /403/);
});

test('production refuses to start without a real secret, a mail key and an allowed origin', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /OTP_SECRET.*RESEND_API_KEY.*ALLOWED_ORIGINS/);
  const good = { NODE_ENV: 'production', OTP_SECRET: 'x'.repeat(32), RESEND_API_KEY: 're_1', MAIL_FROM: 'a@b.com', ALLOWED_ORIGINS: 'https://example.github.io' };
  assert.deepEqual(loadConfig(good).origins, ['https://example.github.io']);
  assert.throws(() => loadConfig({ ...good, OTP_SECRET: 'short' }), /OTP_SECRET/);
  assert.equal(loadConfig({}).origins.length, 2, 'development has local defaults');
});

// ---------- HTTP layer, on a real socket ----------
async function serve(opts = {}) {
  const k = make(opts.cfg), app = createApp({ service: k.service, origins: ['https://site.example'], trustProxy: opts.trustProxy });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const call = (method, path, body, headers = {}) => fetch(base + path, { method, headers: { origin: 'https://site.example', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ...k, base, call, close: () => app.close() };
}

test('HTTP: the whole journey, with CORS only for the website', async t => {
  const s = await serve(); t.after(s.close);
  const pre = await s.call('OPTIONS', '/v1/otp/request');
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'https://site.example');
  assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);

  const evil = await s.call('POST', '/v1/otp/request', { email: 'a@example.com' }, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403); assert.equal(evil.headers.get('access-control-allow-origin'), null); assert.equal(s.sent.length, 0);

  const req = await s.call('POST', '/v1/otp/request', { email: 'a@example.com' });
  assert.equal(req.status, 200); assert.equal(req.headers.get('cache-control'), 'no-store'); assert.equal(req.headers.get('x-content-type-options'), 'nosniff');
  const { challengeId } = await req.json();
  const bad = await s.call('POST', '/v1/otp/verify', { challengeId, code: wrongCode(s.last().code) });
  assert.equal(bad.status, 401); assert.equal((await bad.json()).attemptsLeft, 4);
  const good = await s.call('POST', '/v1/otp/verify', { challengeId, code: s.last().code, label: 'iPhone' });
  const out = await good.json(); assert.equal(good.status, 200); assert.equal(out.ok, true);
  const me = await s.call('GET', '/v1/session', undefined, { authorization: `Bearer ${out.session}` });
  assert.deepEqual(await me.json(), { verified: true, expiresIn: out.expiresIn });
  assert.equal((await s.call('GET', '/v1/session', undefined, { authorization: 'Bearer ' + 'x'.repeat(43) })).status, 401);
  assert.equal((await s.call('GET', '/v1/session')).status, 401);
  const back = await s.call('POST', '/v1/device/resume', { email: 'a@example.com', device: out.device });
  assert.equal((await back.json()).trusted, true);
  await s.call('POST', '/v1/session/end', { device: out.device }, { authorization: `Bearer ${out.session}` });
  assert.equal((await s.call('GET', '/v1/session', undefined, { authorization: `Bearer ${out.session}` })).status, 401);
  assert.equal((await s.call('POST', '/v1/device/resume', { email: 'a@example.com', device: out.device })).status, 401);
});

test('HTTP: cooldown sends Retry-After; bad bodies, types, sizes and routes are refused', async t => {
  const s = await serve(); t.after(s.close);
  await s.call('POST', '/v1/otp/request', { email: 'a@example.com' });
  const again = await s.call('POST', '/v1/otp/request', { email: 'a@example.com' });
  assert.equal(again.status, 429); assert.equal(again.headers.get('retry-after'), '30'); assert.equal((await again.json()).error, 'cooldown');
  assert.equal((await fetch(s.base + '/v1/otp/request', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(s.base + '/v1/otp/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{nope' })).status, 400);
  assert.equal((await fetch(s.base + '/v1/otp/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[1]' })).status, 400);
  assert.equal((await s.call('POST', '/v1/otp/request', { email: 'a@example.com', pad: 'x'.repeat(6000) })).status, 413);
  assert.equal((await s.call('GET', '/v1/otp/request')).status, 404);
  assert.equal((await s.call('GET', '/nope')).status, 404);
  assert.equal((await (await s.call('GET', '/health')).json()).ok, true);
});

test('HTTP: the client address comes from X-Forwarded-For only when the proxy is trusted', async t => {
  const plain = await serve({ cfg: { ipPerHour: 1 } }); t.after(plain.close);
  const hop = n => ({ 'x-forwarded-for': `203.0.113.${n}` });
  assert.equal((await plain.call('POST', '/v1/otp/request', { email: 'a@example.com' }, hop(1))).status, 200);
  assert.equal((await plain.call('POST', '/v1/otp/request', { email: 'b@example.com' }, hop(2))).status, 429, 'spoofed header ignored');
  const proxied = await serve({ cfg: { ipPerHour: 1 }, trustProxy: true }); t.after(proxied.close);
  assert.equal((await proxied.call('POST', '/v1/otp/request', { email: 'a@example.com' }, hop(1))).status, 200);
  assert.equal((await proxied.call('POST', '/v1/otp/request', { email: 'b@example.com' }, hop(2))).status, 200);
});
