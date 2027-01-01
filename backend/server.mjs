// Verification API: node backend/server.mjs   (no packages; needs Node 22.13+ for node:sqlite)
// Browsers on the website call it with fetch(). Tokens travel in the JSON body / Authorization header, never in cookies,
// so it works from a GitHub Pages origin and is not open to cross-site request forgery.
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { openDb } from './store.mjs';
import { createService } from './otp.mjs';
import { consoleMailer, resendMailer } from './mail.mjs';

export function loadConfig(env = process.env) {
  const prod = env.NODE_ENV === 'production', need = [];
  if (prod && !(env.OTP_SECRET && env.OTP_SECRET.length >= 32)) need.push('OTP_SECRET (32+ random characters)');
  if (prod && !(env.RESEND_API_KEY && env.MAIL_FROM)) need.push('RESEND_API_KEY and MAIL_FROM');
  if (prod && !env.ALLOWED_ORIGINS) need.push('ALLOWED_ORIGINS (the website address)');
  if (need.length) throw new Error('Missing in production: ' + need.join(', '));
  return {
    port: Number(env.PORT) || 8787,
    dbPath: env.DB_PATH || new URL('./data/otp.db', import.meta.url).pathname,
    secret: env.OTP_SECRET || crypto.randomBytes(32).toString('hex'), // dev only: codes issued before a restart stop working
    origins: (env.ALLOWED_ORIGINS || 'http://localhost:8000,http://127.0.0.1:8000').split(',').map(s => s.trim()).filter(Boolean),
    trustProxy: env.TRUST_PROXY === '1',
    mailer: env.RESEND_API_KEY && env.MAIL_FROM ? resendMailer({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM }) : consoleMailer,
  };
}

const MAX_BODY = 4096;
const bearer = req => (/^Bearer (\S{20,100})$/.exec(req.headers.authorization || '') || [])[1];

export function createApp({ service, origins = [], trustProxy = false }) {
  const allowed = new Set(origins);
  const ipOf = req => {
    const fwd = trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    return (fwd || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
  };
  const readJson = req => new Promise((ok, no) => {
    let size = 0, over = false; const parts = [];
    req.on('data', c => { size += c.length; if (over) return; if (size > MAX_BODY) { over = true; no({ status: 413, error: 'too_large' }); } else parts.push(c); });
    req.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); v && typeof v === 'object' && !Array.isArray(v) ? ok(v) : no({ status: 400, error: 'invalid_json' }); } catch { no({ status: 400, error: 'invalid_json' }); } });
    req.on('error', () => no({ status: 400, error: 'invalid_json' }));
  });

  const routes = {
    'POST /v1/otp/request': (b, req) => service.request(b.email, ipOf(req)),
    'POST /v1/otp/verify': (b, req) => service.verify(b.challengeId, b.code, ipOf(req), b.label),
    'POST /v1/device/resume': (b, req) => service.resume(b.email, b.device, ipOf(req)),
    'POST /v1/session/end': (b, req) => service.signOut(bearer(req), b.device),
    'GET /v1/session': (b, req) => service.session(bearer(req)),
    'GET /health': () => ({ status: 200, body: { ok: true } }),
  };

  return http.createServer(async (req, res) => {
    const origin = req.headers.origin, ok = !origin || allowed.has(origin);
    const send = (status, body, extra = {}) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin', ...(origin && ok ? { 'access-control-allow-origin': origin } : {}), ...extra });
      res.end(JSON.stringify(body));
    };
    try {
      if (!ok) return send(403, { error: 'origin_not_allowed' });
      const path = new URL(req.url, 'http://x').pathname;
      if (req.method === 'OPTIONS') return send(204, {}, { 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '600' });
      const route = routes[`${req.method} ${path}`];
      if (!route) return send(404, { error: 'not_found' });
      let body = {};
      if (req.method === 'POST') {
        if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { error: 'json_only' });
        body = await readJson(req);
      }
      const { status, body: out } = await route(body, req);
      send(status, out, out?.retryAfter ? { 'retry-after': String(out.retryAfter) } : {});
    } catch (e) {
      if (e && e.status) return send(e.status, { error: e.error }, e.status === 413 ? { connection: 'close' } : {});
      console.error('[error]', e?.message || e);
      send(500, { error: 'server' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cfg = loadConfig(), db = openDb(cfg.dbPath);
  const service = createService({ db, secret: cfg.secret, mailer: cfg.mailer });
  service.cleanup(); setInterval(() => service.cleanup(), 3600_000).unref();
  createApp({ service, origins: cfg.origins, trustProxy: cfg.trustProxy }).listen(cfg.port, () => {
    console.log(`Verification API on :${cfg.port}, allowed origins: ${cfg.origins.join(', ')}, mail: ${cfg.mailer === consoleMailer ? 'console (development only)' : 'Resend'}`);
  });
}
