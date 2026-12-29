/* Cozy K.C Car Wash — shared by every page: helpers, header, footer (with the ROASOD credit), and the
   Log in / Register / Forgot-password dialogs. One footer function means the credit is on every page. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => 'R' + Math.round(n).toLocaleString('en-ZA');
const duration = m => { const h = Math.floor(m / 60), r = m % 60; return (h ? h + (h > 1 ? ' hrs' : ' hr') : '') + (h && r ? ' ' : '') + (r ? r + ' min' : ''); };

// Dates are plain local "YYYY-MM-DD" strings (never toISOString: it shifts the day near midnight).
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

/** Cozy Wednesday saving in Rand for service `s` on `date` (0 on any other day). */
const wedOff = (date, s) => COZY.wednesday.dates.some(([d]) => d === date) ? s.wedOff : 0;

// Preview-mode storage: localStorage with an in-memory fallback (private windows can block it).
const mem = {};
const store = {
  get(k, d) { try { const v = localStorage.getItem('ckc.' + k); if (v !== null) return JSON.parse(v); } catch { /* fall through */ } return k in mem ? mem[k] : d; },
  set(k, v) { mem[k] = v; try { localStorage.setItem('ckc.' + k, JSON.stringify(v)); } catch { /* memory copy is kept */ } },
  del(k) { delete mem[k]; try { localStorage.removeItem('ckc.' + k); } catch { /* ignore */ } },
};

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

// ---------- validation ----------
const RULES = {
  required: v => v.trim() ? '' : 'This field is required.',
  name: v => v.trim().length >= 2 ? '' : 'Please enter your full name.',
  email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Please enter a valid email address.',
  phone: v => /^(\+27|0)[6-8]\d{8}$/.test(v.replace(/[\s\-()]/g, '')) ? '' : 'Enter a valid South African mobile number, e.g. 082 123 4567.',
  password: v => v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v) ? '' : 'Use at least 8 characters, with a letter and a number.',
  message: v => v.trim().length >= 5 ? '' : 'Please write a short message.',
};
const normPhone = v => { const p = v.replace(/[\s\-()]/g, ''); return p.startsWith('0') ? '+27' + p.slice(1) : p; };

function setErr(el, msg) {
  const e = document.getElementById(el.id + '-e');
  if (e) { e.textContent = msg; e.hidden = !msg; }
  el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } // replays on every failed attempt
  return msg;
}
/** Checks every [data-rule] field inside `root`, shows inline errors, focuses the first bad field. */
function validate(root) {
  let first = null;
  $$('[data-rule]', root).forEach(el => { if (setErr(el, RULES[el.dataset.rule](el.value)) && !first) first = el; });
  if (first) first.focus();
  return !first;
}
document.addEventListener('input', e => { // clear an error as soon as the field becomes valid
  const el = e.target;
  if (el.matches?.('[aria-invalid="true"][data-rule]') && !RULES[el.dataset.rule](el.value)) setErr(el, '');
});

const field = ({ id, label, type = 'text', rule = '', ac = '', hint = '', value = '', area = false, max = '', af = false }) => {
  const attrs = `id="${id}" name="${id}" ${rule ? `data-rule="${rule}"` : ''} ${rule ? 'required' : ''} ${af ? 'autofocus' : ''} aria-describedby="${id}-e${hint ? ` ${id}-h` : ''}" ${max ? `maxlength="${max}"` : ''}`;
  return `<div class="field"><label for="${id}">${label}</label>${area
    ? `<textarea ${attrs} rows="3">${esc(value)}</textarea>`
    : `<input ${attrs} type="${type}" autocomplete="${ac}" value="${esc(value)}">`}${hint ? `<p class="hint" id="${id}-h">${hint}</p>` : ''}<p class="err" id="${id}-e" role="alert" hidden></p></div>`;
};

// ---------- header + footer ----------
const NAV = [['Home', 'index.html#home'], ['Our Services', 'index.html#services'], ['About Us', 'index.html#about'], ['Cozy Deals', 'index.html#deals'], ['News & Updates', 'index.html#news'], ['Contact', 'index.html#contact']];

function headerHTML() {
  const u = store.get('user', null), open = COZY.isOpen();
  const brand = `<a class="brand" href="${open ? 'index.html#home' : 'book.html'}" aria-label="${esc(COZY.name)}${open ? ' — home' : ''}"><img src="assets/logo/logo-136.webp" srcset="assets/logo/logo-136.webp 136w, assets/logo/logo-272.webp 272w, assets/logo/logo-408.webp 408w" sizes="(min-width: 1040px) 136px, 110px" width="136" height="64" alt=""></a>`;
  if (!open) return `<header class="site-header"><div class="container bar">${brand}</div></header>`; // before opening day: booking only
  return `<header class="site-header"><div class="container bar">${brand}
    <a class="btn btn-primary btn-sm book-cta" href="book.html">Book now</a>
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
      <div class="nav-auth">${u
        ? `<span class="hello">Hi, ${esc(u.name.split(' ')[0])}</span><button class="btn btn-ghost btn-sm" type="button" data-logout>Log out</button>`
        : `<button class="btn btn-text btn-sm" type="button" data-auth="login">Log in</button><button class="btn btn-ghost btn-sm" type="button" data-auth="register">Register</button>`}</div>
    </nav></div></header>`;
}

function footerHTML() {
  const c = COZY.contact;
  return `<footer class="site-footer"><div class="container">
    <div class="f-grid">
      <div><div class="f-brand"><img src="assets/logo/logo-360.webp" srcset="assets/logo/logo-360.webp 360w, assets/logo/logo-720.webp 720w" sizes="153px" width="153" height="72" alt="${esc(COZY.name)}"></div>
        <div class="socials">${Object.entries(COZY.social).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div></div>
      <div><h2>Explore</h2><ul>
        ${(COZY.isOpen()
          ? [['index.html#services', 'Our Services'], ['book.html', 'Book a Wash'], ['index.html#wednesday', 'Cozy Wednesday'], ['index.html#deals', 'Cozy Deals'], ['index.html#contact', 'Contact Us']]
          : [['book.html', 'Book a Wash']]).map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join('')}</ul></div>
      <div><h2>Visit us</h2><ul>
        <li>${esc(c.address)}</li><li><a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${esc(c.phone)}</a></li>
        <li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li></ul></div>
    </div>
    <div class="f-bottom">
      <span>© ${new Date().getFullYear()} ${esc(COZY.name)}. All rights reserved.</span>
      <nav aria-label="Legal"><a href="legal.html#privacy">Privacy Policy</a><a href="legal.html#terms">Terms and Conditions</a></nav>
      <p class="footer-credit">
        Powered by
        <a href="https://roasod.vercel.app"
           target="_blank"
           rel="noopener"
           title="ROASOD"
           aria-label="Powered by ROASOD"
           data-tag="Roasod-websites">ROASOD</a>
      </p>
    </div></div></footer>`;
}

// ---------- account dialogs (preview mode: nothing leaves this browser; passwords are never stored) ----------
const demoNote = () => COZY.demo ? '<p class="demo-note">Preview mode: secure accounts are still being connected, so sign-in is kept on this device only.</p>' : '';
const dlg = (id, title, sub, body, foot) => `<dialog id="dlg-${id}" aria-labelledby="t-${id}"><div class="dlg-body">
  <button class="x" type="button" data-close aria-label="Close">×</button><h2 id="t-${id}">${title}</h2><p class="sub">${sub}</p>${demoNote()}
  <form data-form="${id}" novalidate>${body}</form><p class="dlg-foot">${foot}</p></div></dialog>`;

function dialogsHTML() {
  return dlg('register', 'Create your account', 'Save your details and keep track of your bookings.',
    field({ id: 'reg-name', label: 'Full name', rule: 'name', ac: 'name', af: true }) +
    field({ id: 'reg-email', label: 'Email address', type: 'email', rule: 'email', ac: 'email' }) +
    field({ id: 'reg-phone', label: 'Mobile number', type: 'tel', rule: 'phone', ac: 'tel', hint: 'For booking updates, e.g. 082 123 4567' }) +
    field({ id: 'reg-password', label: 'Password', type: 'password', rule: 'password', ac: 'new-password', hint: 'At least 8 characters, with a letter and a number.' }) +
    `<label class="check"><input type="checkbox" id="reg-deals" name="reg-deals"><span>I'm interested in Cozy Deals (optional, ${money(COZY.deals.price)} once-off)</span></label>
     <button class="btn btn-dark" style="width:100%" type="submit">Create account</button>`,
    'Already registered? <button class="link-btn" type="button" data-auth="login">Log in</button>') +
  dlg('login', 'Welcome back', 'Log in to see your bookings and membership.',
    field({ id: 'login-email', label: 'Email address', type: 'email', rule: 'email', ac: 'email', af: true }) +
    field({ id: 'login-password', label: 'Password', type: 'password', rule: 'required', ac: 'current-password' }) +
    '<button class="btn btn-dark" style="width:100%" type="submit">Log in</button>',
    '<button class="link-btn" type="button" data-auth="forgot">Forgot your password?</button> · <button class="link-btn" type="button" data-auth="register">Create an account</button>') +
  dlg('forgot', 'Reset your password', "Enter your email and we'll send you a reset link.",
    field({ id: 'forgot-email', label: 'Email address', type: 'email', rule: 'email', ac: 'email', af: true }) +
    '<button class="btn btn-dark" style="width:100%" type="submit">Send reset link</button>',
    '<button class="link-btn" type="button" data-auth="login">Back to log in</button>');
}

function openAuth(kind) {
  $$('dialog[open]').forEach(d => d.close());
  const d = $('#dlg-' + kind); $('form', d).reset();
  $$('[data-rule]', d).forEach(el => setErr(el, ''));
  d.showModal();
}
function signIn(user, msg) {
  store.set('user', user); $$('dialog[open]').forEach(d => d.close());
  renderHeader(); toast(msg); document.dispatchEvent(new CustomEvent('ckc:auth'));
}
function renderHeader() { $('#site-header').innerHTML = headerHTML(); }

const FORMS = { // submit handlers by data-form name; home.js adds `contact`
  register(f) {
    const g = id => f.elements[id].value, email = g('reg-email').trim().toLowerCase(), users = store.get('users', []);
    if (users.some(u => u.email === email)) return setErr(f.elements['reg-email'], 'An account with this email already exists on this device. Try logging in.');
    // ponytail: the password is validated, then dropped. Secure hashing and storage arrive with Supabase Auth in Phase 2.
    const user = { name: g('reg-name').trim(), email, phone: normPhone(g('reg-phone')), joined: ymd(new Date()), deals: f.elements['reg-deals'].checked };
    store.set('users', [...users, user]);
    signIn(user, `Welcome, ${user.name.split(' ')[0]}! Your account is ready.` + (user.deals ? ' Cozy Deals payment opens when online payments go live.' : ''));
  },
  login(f) {
    const email = f.elements['login-email'].value.trim().toLowerCase(), u = store.get('users', []).find(x => x.email === email);
    if (!u) return setErr(f.elements['login-email'], 'No account with this email was found on this device. Please register first.');
    signIn(u, `Welcome back, ${u.name.split(' ')[0]}!`);
  },
  forgot() { $$('dialog[open]').forEach(d => d.close()); toast('Preview mode: no email was sent. Password recovery switches on with secure accounts.'); },
};

// ---------- boot ----------
$('#site-header').innerHTML = headerHTML();
$('#site-footer').innerHTML = footerHTML();
document.body.insertAdjacentHTML('beforeend', dialogsHTML() + '<div id="toast" class="toast" role="status" aria-live="polite"></div>');

document.addEventListener('click', e => {
  const t = e.target, auth = t.closest('[data-auth]');
  if (auth) { e.preventDefault(); return openAuth(auth.dataset.auth); }
  if (t.closest('[data-logout]')) { store.del('user'); renderHeader(); toast('You have been logged out.'); return document.dispatchEvent(new CustomEvent('ckc:auth')); }
  if (t.closest('[data-close]')) return t.closest('dialog').close();
  if (t.matches('dialog')) return t.close(); // click on the backdrop
  const tog = t.closest('.nav-toggle');
  if (tog) {
    const nav = $('#nav'), b = tog.getBoundingClientRect(), n = nav.getBoundingClientRect(); // the menu grows out of the button
    nav.style.setProperty('--ox', b.left + b.width / 2 - n.left + 'px'); nav.style.setProperty('--oy', b.top + b.height / 2 - n.top + 'px');
    const open = nav.classList.toggle('open'); tog.setAttribute('aria-expanded', open); tog.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); return;
  }
  if (t.closest('.nav a.link, .results a')) { $('#nav').classList.remove('open'); $('.nav-toggle').setAttribute('aria-expanded', 'false'); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  const b = $('[type=submit]', f), label = b.textContent;
  try {
    if (!validate(f)) return;
    b.setAttribute('aria-busy', 'true'); swap(b, 'One moment…');
    FORMS[f.dataset.form](f);
  } catch (err) { // never leave the visitor with a dead button
    console.error(err); toast('Something went wrong on our side. Please try again, or email us.');
  }
  setTimeout(() => { b.removeAttribute('aria-busy'); swap(b, label); }, 900);
});
addEventListener('unhandledrejection', e => { console.error(e.reason); toast('Something went wrong. Please try again.'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const n = $('#nav.open'); if (n) { n.classList.remove('open'); $('.nav-toggle').setAttribute('aria-expanded', 'false'); $('.nav-toggle').focus(); } } });
document.addEventListener('scroll', () => $('.site-header')?.classList.toggle('scrolled', scrollY > 4), { passive: true });

// highlight the nav link of the section being read (home page only)
if ($('#home')) {
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (!en.isIntersecting) return;
    $$('.nav a.link').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + en.target.id)); // looked up live: the header is re-rendered on login/logout
  }), { rootMargin: '-40% 0px -55% 0px' });
  $$('main section[id]').forEach(s => io.observe(s));
}
