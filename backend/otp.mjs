// The whole verification logic, with the database, mailer and clock injected so it can be tested without a network.
// Every method returns { status, body } for the HTTP layer. Codes are never returned to the browser and never logged in production.
import crypto from 'node:crypto';

export const DEFAULTS = {
  codeLength: 4, expiryS: 600, resendS: 30, maxAttempts: 5,
  emailPerHour: 5, ipPerHour: 20, ipVerifyPer10Min: 30, emailFailPerHour: 10,
  sessionTtlS: 12 * 3600, deviceTtlS: 30 * 86400,
};
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const hmac = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('hex');
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const res = (status, body) => ({ status, body });
const normEmail = e => (typeof e === 'string' ? e.trim().toLowerCase() : '');

export function createService({ db, secret, mailer, now = () => Math.floor(Date.now() / 1000), cfg = {} }) {
  const C = { ...DEFAULTS, ...cfg };
  const codeRe = new RegExp(`^\\d{${C.codeLength}}$`);
  const q = sql => db.prepare(sql);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // sliding-window rate limits kept in the database, so they survive restarts
  const wait = (key, limit, windowS, t) => {
    q('DELETE FROM hits WHERE key = ? AND ts <= ?').run(key, t - windowS);
    const r = q('SELECT COUNT(*) AS n, MIN(ts) AS oldest FROM hits WHERE key = ?').get(key);
    return r.n >= limit ? Math.max(1, r.oldest + windowS - t) : 0;
  };
  const add = (key, t) => q('INSERT INTO hits (key, ts) VALUES (?, ?)').run(key, t);

  const startSession = (emailKey, t) => {
    const session = newToken();
    q('INSERT INTO sessions (token_hash, email_key, created, expires) VALUES (?, ?, ?, ?)').run(sha(session), emailKey, t, t + C.sessionTtlS);
    return session;
  };

  return {
    config: C,

    async request(email, ip) {
      email = normEmail(email);
      if (email.length > 254 || !EMAIL.test(email)) return res(400, { error: 'invalid_email' });
      const key = hmac(secret, 'email:' + email), t = now();
      let id, code;
      const blocked = tx(() => {
        const last = q('SELECT created FROM challenges WHERE email_key = ? ORDER BY created DESC LIMIT 1').get(key);
        if (last && last.created + C.resendS > t) return { error: 'cooldown', retryAfter: last.created + C.resendS - t };
        const w = wait('ip:' + ip, C.ipPerHour, 3600, t) || wait('mail:' + key, C.emailPerHour, 3600, t);
        if (w) return { error: 'rate_limited', retryAfter: w };
        add('ip:' + ip, t); add('mail:' + key, t);
        q('UPDATE challenges SET used = 1 WHERE email_key = ? AND used = 0').run(key); // only the newest code ever works
        id = crypto.randomBytes(16).toString('hex');
        code = String(crypto.randomInt(0, 10 ** C.codeLength)).padStart(C.codeLength, '0');
        q('INSERT INTO challenges (id, email_key, code_hash, created, expires) VALUES (?, ?, ?, ?, ?)').run(id, key, hmac(secret, `${id}:${code}`), t, t + C.expiryS);
      });
      if (blocked) return res(429, blocked);
      try { await mailer.sendCode(email, code, C.expiryS); }
      catch { q('DELETE FROM challenges WHERE id = ?').run(id); return res(502, { error: 'mail_failed' }); } // nothing was delivered, so no cooldown either
      return res(200, { challengeId: id, length: C.codeLength, expiresIn: C.expiryS, resendIn: C.resendS });
    },

    verify(challengeId, code, ip, label) {
      if (typeof challengeId !== 'string' || !/^[0-9a-f]{32}$/.test(challengeId) || !codeRe.test(String(code))) return res(400, { error: 'invalid_input' });
      const t = now();
      return tx(() => {
        const w = wait('vip:' + ip, C.ipVerifyPer10Min, 600, t);
        if (w) return res(429, { error: 'rate_limited', retryAfter: w });
        add('vip:' + ip, t);
        const ch = q('SELECT * FROM challenges WHERE id = ?').get(challengeId);
        if (!ch || ch.used || ch.expires <= t) return res(410, { error: 'expired' }); // unknown, used and expired look the same
        const lock = wait('fail:' + ch.email_key, C.emailFailPerHour, 3600, t);
        if (lock) return res(429, { error: 'locked', retryAfter: lock });
        if (!same(hmac(secret, `${challengeId}:${code}`), ch.code_hash)) {
          const attempts = ch.attempts + 1;
          q('UPDATE challenges SET attempts = ?, used = ? WHERE id = ?').run(attempts, attempts >= C.maxAttempts ? 1 : 0, challengeId);
          add('fail:' + ch.email_key, t);
          return res(401, { error: 'invalid_code', attemptsLeft: Math.max(0, C.maxAttempts - attempts) });
        }
        q('UPDATE challenges SET used = 1 WHERE id = ?').run(challengeId);
        const session = startSession(ch.email_key, t), device = newToken();
        q('INSERT INTO devices (token_hash, email_key, label, created, last_used, expires) VALUES (?, ?, ?, ?, ?, ?)')
          .run(sha(device), ch.email_key, String(label || '').slice(0, 80), t, t, t + C.deviceTtlS); // a device is trusted only after a correct code
        return res(200, { ok: true, session, device, expiresIn: C.sessionTtlS, deviceExpiresIn: C.deviceTtlS });
      });
    },

    resume(email, device, ip) {
      email = normEmail(email); const t = now();
      if (!EMAIL.test(email) || typeof device !== 'string' || device.length < 20 || device.length > 100) return res(400, { error: 'invalid_input' });
      return tx(() => {
        const w = wait('rip:' + ip, C.ipVerifyPer10Min, 600, t);
        if (w) return res(429, { error: 'rate_limited', retryAfter: w });
        add('rip:' + ip, t);
        const key = hmac(secret, 'email:' + email), d = q('SELECT * FROM devices WHERE token_hash = ?').get(sha(device));
        if (!d || d.expires <= t || !same(d.email_key, key)) return res(401, { trusted: false });
        q('UPDATE devices SET last_used = ?, expires = ? WHERE token_hash = ?').run(t, t + C.deviceTtlS, d.token_hash);
        return res(200, { trusted: true, session: startSession(key, t), expiresIn: C.sessionTtlS });
      });
    },

    session(token) {
      const s = typeof token === 'string' && q('SELECT expires FROM sessions WHERE token_hash = ?').get(sha(token));
      return s && s.expires > now() ? res(200, { verified: true, expiresIn: s.expires - now() }) : res(401, { verified: false });
    },

    signOut(session, device) {
      if (typeof session === 'string') q('DELETE FROM sessions WHERE token_hash = ?').run(sha(session));
      if (typeof device === 'string') q('DELETE FROM devices WHERE token_hash = ?').run(sha(device));
      return res(200, { ok: true });
    },

    cleanup() {
      const t = now();
      q('DELETE FROM challenges WHERE expires < ?').run(t - 3600);
      q('DELETE FROM sessions WHERE expires < ?').run(t);
      q('DELETE FROM devices WHERE expires < ?').run(t);
      q('DELETE FROM hits WHERE ts < ?').run(t - 86400);
    },
  };
}
