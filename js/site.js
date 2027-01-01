/* Cozy K.C Car Wash — shared by every page: helpers, validation, the form sender (Web3Forms), day/night theme,
   header, footer (with the ROASOD-websites credit) and the Cozy Deals request dialog. One footer function means
   the credit is on every page. No server of our own: forms are posted as JSON from the browser and emailed to the business. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); // trusted strings only: anything a visitor typed goes in with textContent
const money = n => 'R' + Math.round(n).toLocaleString('en-ZA');
const duration = m => { const h = Math.floor(m / 60), r = m % 60; return (h ? h + (h > 1 ? ' hrs' : ' hr') : '') + (h && r ? ' ' : '') + (r ? r + ' min' : ''); };

// Dates are plain "YYYY-MM-DD" strings (never toISOString: it shifts the day near midnight). "Today" is South African time: COZY.today().
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d, n) => { // Jan 31 + 1 month = Feb 28/29, not Mar 3
  const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
  r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
  return r;
};
const fmtDate = (d, long = true) => new Intl.DateTimeFormat('en-ZA', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(typeof d === 'string' ? parseYmd(d) : d);
const fmtShort = d => new Intl.DateTimeFormat('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' }).format(parseYmd(d));

/** Cozy Wednesday saving in Rand for service `s` on `date` (0 on any other day). */
const wedOff = (date, s) => COZY.wednesday.dates.some(([d]) => d === date) ? s.wedOff : 0;

const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TICK = '<div class="tick" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 20 20"><path d="M4.5 10.5l3.6 3.6L15.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove('show'), 5000);
}

/** Text state swap: the old label slides out, the new one in (buttons, status text). */
function swap(el, text) {
  let s = $('.swap', el);
  if (!s) { s = document.createElement('span'); s.className = 'swap'; s.textContent = el.textContent; el.replaceChildren(s); }
  s.classList.add('out');
  setTimeout(() => { s.textContent = text; s.classList.remove('out'); }, 130);
}
/** Puts visitor-typed text into [data-t="key"] placeholders with textContent, never innerHTML. */
const fill = (box, vals) => $$('[data-t]', box).forEach(el => { el.textContent = vals[el.dataset.t] ?? ''; });

// ---------- validation (in the browser, before anything is sent) ----------
const MAX = 2000; // longest any text field may be
const RULES = {
  required: v => v.trim() ? '' : 'This field is required.',
  optional: () => '',
  name: v => v.trim().length >= 2 ? '' : 'Please enter your full name.',
  email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Please enter a valid email address.',
  phone: v => /^[\d+()\s-]{7,30}$/.test(v.trim()) && v.replace(/\D/g, '').length >= 7 ? '' : 'Enter a valid phone number, e.g. 082 123 4567.',
  message: v => v.trim() ? '' : 'Please write a message.',
};
const check = el => el.value.length > MAX ? `Please keep this under ${MAX} characters.` : RULES[el.dataset.rule](el.value);

function setErr(el, msg, quiet) {
  const e = document.getElementById(el.id + '-e');
  if (e) { e.textContent = msg; e.hidden = !msg; }
  el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg && !quiet) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } // replays on every failed attempt
  return msg;
}
/** Checks every [data-rule] field inside `root`, shows inline errors, focuses the first bad field. */
function validate(box) {
  let first = null;
  $$('[data-rule]', box).forEach(el => { if (setErr(el, check(el)) && !first) first = el; });
  if (first) first.focus();
  return !first;
}
document.addEventListener('input', e => { // clear an error as soon as the field becomes valid
  const el = e.target;
  if (el.matches?.('[aria-invalid="true"][data-rule]') && !check(el)) setErr(el, '');
});
document.addEventListener('focusout', e => { // tell people about a mistake when they leave the field, not only on submit
  const el = e.target;
  if (el.matches?.('[data-rule]') && el.value) setErr(el, check(el), true);
});

const field = ({ id, label, type = 'text', rule, ac = '', hint = '', area = false, af = false }) => {
  const attrs = `id="${id}" name="${id}" data-rule="${rule}" ${rule === 'optional' ? '' : 'required'} ${af ? 'autofocus' : ''} maxlength="${MAX}" aria-describedby="${id}-e${hint ? ` ${id}-h` : ''}"`;
  const kb = type === 'email' ? ' inputmode="email" autocapitalize="off" spellcheck="false"' : type === 'tel' ? ' inputmode="tel"' : rule === 'name' ? ' autocapitalize="words"' : ''; // the right phone keyboard
  return `<div class="field"><label for="${id}">${label}</label>${area
    ? `<textarea ${attrs} rows="4"></textarea>`
    : `<input ${attrs} type="${type}" autocomplete="${ac}"${kb}>`}${hint ? `<p class="hint" id="${id}-h">${hint}</p>` : ''}<p class="err" id="${id}-e" role="alert" hidden></p></div>`;
};
/** Hidden trap for bots. People never see it; a bot fills it and we then pretend to succeed and send nothing. */
const HONEYPOT = '<div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>';
const FORM_ERR = '<p class="err form-err" role="alert" hidden></p>';
function formErr(f, msg) {
  const e = $('.form-err', f); if (!e) return;
  e.textContent = msg; e.hidden = !msg;
  if (msg) { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; }
}

// ---------- sending: JSON POST to Web3Forms, which emails the business ----------
const newRef = () => 'CKC-' + String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e5).padStart(5, '0');
const reach = () => `${COZY.contact.phone} or email ${COZY.contact.email}`;
/** The friendly message for a failed send. `why` is 'unset' (no access key yet), 'network' or 'rejected'. */
const failText = why => why === 'unset' ? `Online forms are being set up. Please call us on ${reach()}.` : `We couldn't send that just now. Please try again, or call us on ${reach()}.`;

/** Emails one form to the business. `fields` become labelled lines in the email (blank ones are dropped); `trap` is the honeypot
    value. Resolves { ok: true, ref } or { ok: false, why }. It never throws. */
async function send(type, fields, { ref = newRef(), trap = '' } = {}) {
  if (trap) return { ok: true, ref }; // a bot filled the hidden field: look successful, send nothing
  const key = window.CKC_FORM?.key;
  if (!key) return { ok: false, why: 'unset' };
  const lines = Object.fromEntries(Object.entries({ Reference: ref, Type: type, ...fields }).filter(([, v]) => String(v ?? '').trim()).map(([k, v]) => [k, String(v).trim().slice(0, MAX)]));
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), window.CKC_FORM.timeout || 15000);
  try {
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ access_key: key, subject: `${type} ${ref}: ${lines.Name}`, from_name: COZY.name + ' website', replyto: lines.Email, ...lines }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success ? { ok: true, ref } : { ok: false, why: 'rejected' };
  } catch { return { ok: false, why: 'network' }; } finally { clearTimeout(timer); }
}

/** Sends a simple form and shows either a success block (replacing the form) or the error under the button.
    The reference is kept across retries, so a repeated send can be recognised in the inbox. */
async function deliver(f, type, fields, title, text) {
  f.dataset.ref ||= newRef();
  const r = await send(type, fields, { ref: f.dataset.ref, trap: f.elements.website?.value });
  if (!r.ok) return formErr(f, failText(r.why));
  delete f.dataset.ref; formErr(f, '');
  f.hidden = true; $('.form-done', f.parentNode)?.remove();
  f.insertAdjacentHTML('afterend', `<div class="done form-done" role="status" tabindex="-1">${TICK}<h3>${title}</h3><p data-t="text"></p><p class="hint">Your reference</p><p class="ref">${r.ref}</p>
    <div class="actions"><button class="btn btn-ghost btn-sm" type="button" data-copy="${r.ref}">Copy reference</button><button class="btn btn-text btn-sm" type="button" data-more>Send another</button></div></div>`);
  const box = f.nextElementSibling; fill(box, { text }); box.focus();
}
const val = (f, id) => f.elements[id].value.trim();
const first = n => n.trim().split(/\s+/)[0];

const FORMS = { // submit handlers by data-form name; each shows its own success or error
  contact: f => deliver(f, 'Message', { Name: val(f, 'c-name'), Email: val(f, 'c-email'), Message: val(f, 'c-message') },
    'Message received', `Thanks, ${first(val(f, 'c-name'))}. We'll reply to ${val(f, 'c-email')} soon.`),
  deals: f => deliver(f, 'Cozy Deals request', { Name: val(f, 'd-name'), Phone: val(f, 'd-phone'), Email: val(f, 'd-email'), Service: `Cozy Deals membership (${money(COZY.deals.price)} once-off)`, Message: val(f, 'd-note') },
    'Request received', `Thanks, ${first(val(f, 'd-name'))}. We'll contact you on ${val(f, 'd-phone')} or ${val(f, 'd-email')} with how to pay. Membership starts once your payment is verified.`),
};

// ---------- day / night theme (saved as ckc_theme; a tiny script in each page's <head> applies it before first paint) ----------
const THEME_COLOR = { light: '#F8FAFC', dark: '#0A1626' };
const isDark = () => root.dataset.theme === 'dark';
function applyTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]')?.setAttribute('content', THEME_COLOR[dark ? 'dark' : 'light']);
  $$('.theme-toggle').forEach(b => b.setAttribute('aria-label', dark ? 'Switch to day mode' : 'Switch to night mode'));
}
function toggleTheme(btn) {
  const dark = !isDark(), go = () => applyTheme(dark);
  try { localStorage.setItem('ckc_theme', dark ? 'dark' : 'light'); } catch { /* the choice still applies until the page is closed */ }
  if (calm) return go();
  if (!document.startViewTransition) { root.classList.add('theme-anim'); go(); return void setTimeout(() => root.classList.remove('theme-anim'), 450); }
  const b = btn.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(go).ready.then(() => root.animate( // the new theme grows out of the button
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
const THEME_BTN = () => `<button class="theme-toggle" type="button" aria-label="${isDark() ? 'Switch to day mode' : 'Switch to night mode'}"><svg class="ic tt" viewBox="0 0 24 24" aria-hidden="true"><mask id="tt-m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><circle class="tt-cut" cx="17" cy="8" r="6.5" fill="#000"/></mask><g mask="url(#tt-m)"><circle class="tt-body" cx="12" cy="12" r="5" fill="currentColor" stroke="none"/></g><path class="tt-rays" d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4"/></svg></button>`;

// ---------- header + footer ----------
const NAV = [['Home', 'index.html#home'], ['Our Services', 'index.html#services'], ['About Us', 'index.html#about'], ['Cozy Deals', 'index.html#deals'], ['News & Updates', 'index.html#news'], ['Contact', 'index.html#contact']];

function headerHTML() {
  const open = COZY.isOpen();
  const brand = `<a class="brand" href="${open ? 'index.html#home' : 'book.html'}" aria-label="${esc(COZY.name)}${open ? ' — home' : ''}"><img src="assets/logo/logo-136.webp" srcset="assets/logo/logo-136.webp 136w, assets/logo/logo-272.webp 272w, assets/logo/logo-408.webp 408w" sizes="(min-width: 1040px) 136px, 110px" width="136" height="64" alt=""></a>`;
  if (!open) return `<header class="site-header"><div class="container bar">${brand}${THEME_BTN()}</div></header>`; // before opening day: booking only
  return `<header class="site-header"><div class="container bar">${brand}
    <a class="btn btn-primary btn-sm book-cta" href="book.html">Book now</a>
    ${THEME_BTN()}
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav" aria-label="Open menu"><span></span></button>
    <nav class="nav" id="nav" aria-label="Main">
      <div class="nav-main">
        <div class="nav-links">${NAV.map(([t, h], i) => `<a class="link" style="--i:${i}" href="${h}">${esc(t)}</a>`).join('')}</div>
        <form class="search" role="search">
          <button class="s-btn" type="button" aria-label="Search the site" aria-expanded="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
          <input type="search" aria-label="Search services and news" placeholder="Search services, news…" autocomplete="off" enterkeyhint="search">
          <ul class="results" aria-live="polite" hidden></ul>
        </form>
      </div>
    </nav></div></header>`;
}

function footerHTML() {
  const c = COZY.contact, open = COZY.isOpen(), tel = c.phone.replace(/[^+\d]/g, '');
  const ic = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const links = a => a.map(([h, t, ext]) => `<li><a href="${esc(h)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(t)}</a></li>`).join('');
  const social = Object.entries(COZY.social).filter(([, u]) => u).map(([n, u]) => [u, n, 1]); // only profiles that really exist
  const cols = [
    ['Services', COZY.services.map(v => [`book.html?service=${v.id}`, v.name])],
    ['Cozy', [['index.html#wednesday', 'Cozy Wednesday'], ['index.html#deals', 'Cozy Deals'], ['index.html#news', 'News & Updates'], ['index.html#about', 'Opening hours']]],
    ['Company', [['index.html#about', 'About us'], ['index.html#contact', 'Contact us'], ['book.html', 'Book a wash'], ['legal.html#privacy', 'Privacy']]],
    ['Connect', [[`tel:${tel}`, c.phone], [`mailto:${c.email}`, 'Email us'], ...social]]];
  const strip = ['Hand-washed finish', 'Online booking requests', 'Clear pricing', 'Cozy Wednesday savings', 'Cozy Deals', 'Friendly service'];
  return `<footer class="site-footer"><div class="f-shell" data-lit>
    <div class="f-glow" aria-hidden="true"></div><div class="f-lines" aria-hidden="true"></div><div class="f-lit" aria-hidden="true"></div>
    <div class="f-cta">
      <h2 class="f-talk">Let&rsquo;s talk.</h2>
      <a class="f-mail" href="mailto:${esc(c.email)}"><span>${esc(c.email)}</span>${ic('M7 17 17 7M8 7h9v9')}</a>
      <p class="f-sub">Or call or WhatsApp <a href="tel:${esc(tel)}">${esc(c.phone)}</a>. ${esc(COZY.tagline)}</p>
    </div>
    ${open ? `<ul class="f-strip" aria-label="Why customers choose us">${strip.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="f-main">
      <div class="f-id"><div class="f-brand"><img src="assets/logo/logo-360.webp" srcset="assets/logo/logo-360.webp 360w, assets/logo/logo-720.webp 720w" sizes="200px" width="200" height="94" alt="${esc(COZY.name)}"></div>
        <p>We make dirty cars feel brand new. Hand washes, spotless interiors and showroom-finish detailing, booked online in about a minute.</p>
        <p class="f-addr">${esc(c.address)}</p></div>
      ${open ? `<nav class="f-cols" aria-label="Footer">${cols.map(([h, l]) => `<div><h2>${h}</h2><ul>${links(l)}</ul></div>`).join('')}</nav>` : `<nav class="f-cols f-solo" aria-label="Footer"><div><h2>Book</h2><ul>${links([['book.html', 'Send a booking request']])}</ul></div></nav>`}
    </div>
    <div class="f-bottom">
      <p><a href="https://roasod.vercel.app/websites/">&copy; <span id="copyright-year">2026</span> ROASOD-websites.</a></p>
      <nav aria-label="Legal"><a href="legal.html#privacy">Privacy Policy</a><a href="legal.html#terms">Terms of Use</a><a href="legal.html#cookies">Cookies</a></nav>
      <button class="f-top" type="button" data-top>Back to top ${ic('M12 19V5M5 12l7-7 7 7')}</button>
      <p class="f-note">${esc(COZY.name)}. Prices shown online are estimates, and a booking request is not confirmed until we contact you.</p>
    </div></div></footer>`;
}

// ---------- phone quick-actions bar (CSS shows it on small screens only) ----------
const mobileBarHTML = () => {
  const c = COZY.contact, ic = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  return `<nav class="m-bar" aria-label="Quick actions"><a aria-label="Call us" href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${ic('M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z')}Call</a>${
    c.whatsapp ? `<a aria-label="WhatsApp us" href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener">${ic('M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.1a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5h.5a8.5 8.5 0 0 1 8 8z')}WhatsApp</a>` : ''}${
    /book\.html$/.test(location.pathname) ? '' : '<a class="primary" href="book.html">Book now</a>'}</nav>`;
};

// ---------- Cozy Deals request dialog (no accounts: the request is emailed and payment is arranged by us) ----------
const dlg = (id, title, sub, body) => `<dialog id="dlg-${id}" aria-labelledby="t-${id}"><div class="dlg-body">
  <button class="x" type="button" data-close aria-label="Close">×</button><h2 id="t-${id}">${title}</h2><p class="sub">${sub}</p>
  <form data-form="${id}" novalidate>${body}</form></div></dialog>`;

const dialogsHTML = () => dlg('deals', 'Join Cozy Deals', `${money(COZY.deals.price)} once-off. Send your details and we'll reply with how to pay. Membership starts only after your payment has been verified.`,
  field({ id: 'd-name', label: 'Full name', rule: 'name', ac: 'name', af: true }) +
  field({ id: 'd-email', label: 'Email address', type: 'email', rule: 'email', ac: 'email' }) +
  field({ id: 'd-phone', label: 'Phone number', type: 'tel', rule: 'phone', ac: 'tel', hint: 'e.g. 082 123 4567' }) +
  field({ id: 'd-note', label: 'Anything to add? (optional)', area: true, rule: 'optional' }) +
  HONEYPOT + FORM_ERR + '<button class="btn btn-dark btn-block" type="submit">Send request</button>');

function openDlg(id) {
  $$('dialog[open]').forEach(d => d.close());
  const d = $('#dlg-' + id), f = $('form', d);
  $('.form-done', d)?.remove(); f.hidden = false; f.reset(); formErr(f, '');
  $$('[data-rule]', d).forEach(el => setErr(el, '', true));
  d.showModal();
}

// ---------- boot ----------
$('#site-header').innerHTML = headerHTML();
$('#site-footer').innerHTML = footerHTML();
$('#copyright-year').textContent = new Date().getFullYear();
document.body.insertAdjacentHTML('beforeend', ($('[data-open]') ? dialogsHTML() : '') + mobileBarHTML() + '<div id="toast" class="toast" role="status" aria-live="polite"></div>');

if (!calm && matchMedia('(hover: hover)').matches) { const lit = $('.f-shell'); lit && lit.addEventListener('pointermove', e => { const r = lit.getBoundingClientRect(); lit.style.setProperty('--gx', e.clientX - r.left + 'px'); lit.style.setProperty('--gy', e.clientY - r.top + 'px'); }); }

document.addEventListener('click', e => {
  const t = e.target, open = t.closest('[data-open]'), cp = t.closest('[data-copy]'), more = t.closest('[data-more]');
  if (open) { e.preventDefault(); return openDlg(open.dataset.open); }
  if (cp) return void (navigator.clipboard?.writeText(cp.dataset.copy) ?? Promise.reject()).then(
    () => { swap(cp, 'Copied'); setTimeout(() => swap(cp, 'Copy reference'), 2000); }, () => toast(`Your reference is ${cp.dataset.copy}`));
  if (more) { const box = more.closest('.form-done'), f = box.previousElementSibling; box.remove(); f.reset(); f.hidden = false; return $('input, textarea', f).focus(); }
  if (t.closest('[data-close]')) return t.closest('dialog').close();
  if (t.matches('dialog')) return t.close(); // click on the backdrop
  if (t.closest('[data-top]')) { scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); return void ($('.skip')?.focus({ preventScroll: true })); }
  const th = t.closest('.theme-toggle'); if (th) return toggleTheme(th);
  const tog = t.closest('.nav-toggle');
  if (tog) {
    const nav = $('#nav'), b = tog.getBoundingClientRect(), n = nav.getBoundingClientRect(); // the menu grows out of the button
    nav.style.setProperty('--ox', b.left + b.width / 2 - n.left + 'px'); nav.style.setProperty('--oy', b.top + b.height / 2 - n.top + 'px');
    const o = nav.classList.toggle('open'); tog.setAttribute('aria-expanded', o); tog.setAttribute('aria-label', o ? 'Close menu' : 'Open menu'); return;
  }
  if (t.closest('.nav a.link, .results a')) { $('#nav').classList.remove('open'); $('.nav-toggle').setAttribute('aria-expanded', 'false'); }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  if (!validate(f)) return;
  const b = $('[type=submit]', f), label = b.textContent;
  b.setAttribute('aria-busy', 'true'); swap(b, 'Sending…');
  try { await FORMS[f.dataset.form](f); } catch (err) { console.error(err); formErr(f, failText('network')); } // never leave the visitor with a dead button
  b.removeAttribute('aria-busy'); swap(b, label);
});
addEventListener('unhandledrejection', e => { console.error(e.reason); toast('Something went wrong. Please try again.'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const n = $('#nav.open'); if (n) { n.classList.remove('open'); $('.nav-toggle').setAttribute('aria-expanded', 'false'); $('.nav-toggle').focus(); } } });
document.addEventListener('scroll', () => $('.site-header')?.classList.toggle('scrolled', scrollY > 4), { passive: true });

// highlight the nav link of the section being read (home page only)
if ($('#home')) {
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (!en.isIntersecting) return;
    $$('.nav a.link').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + en.target.id));
  }), { rootMargin: '-40% 0px -55% 0px' });
  $$('main section[id]').forEach(s => io.observe(s));
}
