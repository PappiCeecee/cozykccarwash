/* Email verification (optional): the glass code panel and its calls to the verification service in backend/.
   Off until CKC_API.url is set in config.js. The browser decides nothing by itself: the server checks the code, counts the
   attempts, enforces the cooldown and issues the tokens. Anything the visitor typed goes in with textContent. */
const CKCOtp = (() => {
  const base = String(window.CKC_API?.url || '').replace(/\/+$/, ''), enabled = /^https?:\/\//.test(base);
  const DEV = 'ckc_device', SES = 'ckc_session', LEN = 4, EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const norm = e => String(e || '').trim().toLowerCase();
  const keep = { // storage can be blocked (even reading the property throws): every access is guarded
    get: (k, area = 'localStorage') => { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
    set: (k, v, area = 'localStorage') => { try { window[area].setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
    del: (k, area = 'localStorage') => { try { window[area].removeItem(k); } catch { /* private mode */ } },
  };
  const recent = new Map(); // the latest code per address, so reopening the panel inside the cooldown can reuse it

  async function call(method, path, body, token) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(base + path, { method, signal: ctl.signal, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    } catch { return { status: 0, body: {} }; } finally { clearTimeout(timer); }
  }
  const wait = s => (s >= 90 ? `${Math.ceil(s / 60)} minutes` : `${s} seconds`);
  const NETWORK = "We couldn't reach the verification service. Check your connection and try again.";

  const ICON = { mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 8 8 5.5L20 8"/>', tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' };
  const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const TPL = standalone => `<div class="otp-card" data-state="${standalone ? 'email' : 'enter'}">
    ${standalone ? '' : '<button class="otp-x" type="button" aria-label="Close">&times;</button>'}
    ${standalone ? `<form class="otp-step s-email" novalidate>
      <div class="otp-ic">${svg('mail')}</div>
      <h2 class="otp-h" tabindex="-1">Verify your email</h2>
      <p class="otp-sub">We will send a 4-digit code to confirm it is really you.</p>
      <label class="otp-lbl" for="otp-email">Email address</label>
      <input class="otp-input" id="otp-email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" required>
      <p class="otp-msg otp-emsg" role="status" aria-live="polite"></p>
      <button class="otp-btn" type="submit"><span class="lbl">Send code</span></button>
    </form>` : ''}
    <div class="otp-step s-enter">
      <div class="otp-ic">${svg('mail')}</div>
      <h2 class="otp-h" tabindex="-1">Check your inbox</h2>
      <p class="otp-sub">Enter the 4-digit code we sent to your email address.</p>
      <p class="otp-to"><span class="otp-email"></span>${standalone ? ' <button type="button" class="otp-link otp-change">Change</button>' : ''}</p>
      <div class="otp-slot">
        <div class="otp-boxes" role="group" aria-label="4-digit code">${[0, 1, 2, 3].map(i => `<input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="${i ? 'off' : 'one-time-code'}" ${i ? '' : 'maxlength="4"'} ${i ? 'maxlength="1"' : ''} aria-label="Digit ${i + 1} of 4">`).join('')}</div>
        <div class="otp-morph" aria-hidden="true">${svg('tick')}</div>
      </div>
      <p class="otp-msg" role="status" aria-live="polite"></p>
      <button class="otp-btn otp-go" type="button" disabled><span class="spin" aria-hidden="true"></span>${svg('tick', 'otp-vtick')}<span class="lbl">Verify code</span></button>
      <p class="otp-resend">Didn&rsquo;t get a code? <button type="button" class="otp-link otp-again" disabled>Resend in 30s</button></p>
    </div>
    <div class="otp-step s-done">
      <div class="otp-big" aria-hidden="true">${svg('tick')}</div>
      <h2 class="otp-h" tabindex="-1">You&rsquo;re verified</h2>
      <p class="otp-sub">Your email is confirmed and this browser is now trusted. Welcome back.</p>
      <ul class="otp-status"><li>Email confirmed</li><li>Device trusted</li></ul>
      <button class="otp-btn otp-continue" type="button"><span class="lbl">Continue &rarr;</span></button>
      ${standalone ? '<button class="otp-link otp-replay" type="button">Replay demo</button>' : ''}
    </div>
  </div>`;

  /* ---- the panel ---- */
  function mount(root, { standalone = false, onContinue, onCancel } = {}) {
    root.innerHTML = TPL(standalone);
    const card = root.firstElementChild, $q = s => card.querySelector(s), boxes = [...card.querySelectorAll('.otp-box')];
    const go = $q('.otp-go'), again = $q('.otp-again'), msg = $q('.s-enter .otp-msg'), emailEl = $q('.otp-email');
    const S = { email: '', ch: null, busy: false, locked: false, deadline: 0, timer: 0, result: null };
    const state = s => { card.dataset.state = s; };
    const say = (t, kind = '', el = msg) => { el.textContent = t; el.dataset.kind = t ? kind : ''; };
    const code = () => boxes.map(b => b.value).join('');
    const sync = () => {
      go.disabled = S.busy || S.locked || code().length < LEN || card.dataset.state !== 'enter';
      go.toggleAttribute('aria-busy', S.busy && card.dataset.state === 'enter' && code().length === LEN);
      boxes.forEach(b => { b.readOnly = S.busy; b.classList.toggle('filled', !!b.value); });
    };
    const clearBoxes = () => { boxes.forEach(b => { b.value = ''; }); sync(); };
    const shake = () => { if (calm) return; boxes[0].parentElement.classList.remove('shake'); void boxes[0].offsetWidth; boxes[0].parentElement.classList.add('shake'); };

    const tick = () => {
      const left = Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000));
      again.disabled = left > 0 || S.busy; again.textContent = left ? `Resend in ${left}s` : 'Resend code';
      if (!left && !S.busy) { clearInterval(S.timer); S.timer = 0; }
    };
    const cooldown = secs => { S.deadline = Date.now() + secs * 1000; clearInterval(S.timer); S.timer = setInterval(tick, 250); tick(); };

    async function send(first) {
      S.busy = true; S.locked = false; sync(); say('Sending your code…', 'info'); again.disabled = true; again.textContent = 'Sending…';
      const r = await call('POST', '/v1/otp/request', { email: S.email });
      S.busy = false;
      if (r.status === 200) {
        S.ch = { id: r.body.challengeId, until: Date.now() + r.body.expiresIn * 1000 }; recent.set(S.email, S.ch);
        clearBoxes(); say(first ? '' : 'A new code is on its way.', 'info'); cooldown(r.body.resendIn); boxes[0].focus(); return true;
      }
      const left = r.body.retryAfter || 30, known = recent.get(S.email);
      if (r.body.error === 'cooldown' && known && known.until > Date.now()) { S.ch = known; say('We already sent a code. Check your inbox, or resend in a moment.', 'info'); cooldown(left); sync(); boxes[0].focus(); return true; }
      if (r.status === 429) say(r.body.error === 'rate_limited' ? `Too many codes requested. Please try again in ${wait(left)}.` : `Please wait ${wait(left)} before asking for another code.`, 'err');
      else if (r.status === 400) say("That email address doesn't look right.", 'err');
      else if (r.status === 502) say("We couldn't send the email. Please try again in a moment.", 'err');
      else say(NETWORK, 'err');
      cooldown(r.status === 429 ? left : 0); sync(); return false;
    }

    async function verify() {
      if (S.busy || S.locked || code().length < LEN || card.dataset.state !== 'enter' || !S.ch) return;
      S.busy = true; say('', ''); sync();
      const r = await call('POST', '/v1/otp/verify', { challengeId: S.ch.id, code: code(), label: matchMedia('(pointer: coarse)').matches ? 'Phone or tablet' : 'Computer' });
      S.busy = false;
      if (r.status === 200) return success(r.body);
      const n = r.body.attemptsLeft;
      if (r.status === 401) {
        clearBoxes(); shake();
        if (n > 0) say(`That code isn't right. ${n} ${n === 1 ? 'try' : 'tries'} left.`, 'err');
        else { S.locked = true; say('Too many wrong tries. Request a new code to keep going.', 'err'); }
      } else if (r.status === 410) { S.locked = true; clearBoxes(); say('That code has expired. Request a new one.', 'err'); }
      else if (r.status === 429) { S.locked = r.body.error === 'locked'; say(`Too many attempts. Please try again in ${wait(r.body.retryAfter || 60)}.`, 'err'); }
      else say(r.status === 0 ? NETWORK : 'Something went wrong. Please try again.', 'err');
      sync(); tick(); if (!S.locked) (code() ? boxes.find(b => !b.value) || boxes[3] : boxes[0]).focus();
    }

    function success(b) {
      keep.set(DEV, { email: S.email, token: b.device }); keep.set(SES, b.session, 'sessionStorage');
      S.result = { email: S.email, session: b.session, device: b.device };
      state('ok'); go.disabled = true; go.removeAttribute('aria-busy'); go.classList.add('ok'); $q('.otp-go .lbl').textContent = 'Verified'; say('', '');
      setTimeout(() => { state('done'); $q('.s-done .otp-h').focus({ preventScroll: true }); }, calm ? 350 : 1500);
    }

    // typing, pasting and keyboard navigation: digits only
    const fillFrom = (i, digits) => {
      digits.slice(0, LEN - i).split('').forEach((d, j) => { boxes[i + j].value = d; });
      boxes[Math.min(i + digits.length, LEN - 1)].focus(); sync();
    };
    boxes.forEach((b, i) => {
      b.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey || S.busy) return;
        const k = e.key;
        if (k === 'Backspace') { e.preventDefault(); if (b.value) b.value = ''; else if (i) { boxes[i - 1].value = ''; boxes[i - 1].focus(); } sync(); }
        else if (k === 'Delete') { e.preventDefault(); b.value = ''; sync(); }
        else if (k === 'ArrowLeft') { e.preventDefault(); boxes[Math.max(0, i - 1)].focus(); }
        else if (k === 'ArrowRight') { e.preventDefault(); boxes[Math.min(LEN - 1, i + 1)].focus(); }
        else if (k === 'Home') { e.preventDefault(); boxes[0].focus(); }
        else if (k === 'End') { e.preventDefault(); boxes[LEN - 1].focus(); }
        else if (k === 'Enter') { e.preventDefault(); verify(); }
        else if (k.length === 1 && !/\d/.test(k)) e.preventDefault(); // letters and symbols never reach the box
      });
      b.addEventListener('input', () => {
        const d = b.value.replace(/\D/g, '');
        if (d.length > 1) return fillFrom(i, d); // autofill from the keyboard's "code from message" suggestion
        b.value = d; if (d && i < LEN - 1) boxes[i + 1].focus(); sync();
      });
      b.addEventListener('paste', e => {
        e.preventDefault();
        const d = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
        if (d) fillFrom(d.length >= LEN ? 0 : i, d);
      });
      b.addEventListener('focus', () => b.select());
      b.addEventListener('click', () => b.select());
    });
    go.addEventListener('click', verify);
    again.addEventListener('click', () => { if (!S.busy) send(false); });
    $q('.otp-continue').addEventListener('click', () => onContinue?.(S.result));
    $q('.otp-x')?.addEventListener('click', () => onCancel?.());

    async function begin(email, tryDevice) {
      S.email = norm(email); emailEl.textContent = S.email; clearBoxes(); S.locked = false; S.busy = false; go.classList.remove('ok'); $q('.otp-go .lbl').textContent = 'Verify code';
      if (tryDevice) { const t = await resume(S.email); if (t) { S.result = t; return state('done'); } }
      state('enter'); sync(); return send(true);
    }
    if (standalone) {
      const form = $q('.s-email'), input = $q('#otp-email'), emsg = $q('.otp-emsg');
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!EMAIL_RE.test(norm(input.value))) { say('Enter a valid email address.', 'err', emsg); return input.focus(); }
        say('', '', emsg); const b = $q('.s-email .otp-btn'); b.disabled = true;
        await begin(input.value, true); b.disabled = false;
      });
      $q('.otp-change').addEventListener('click', () => { clearInterval(S.timer); state('email'); input.focus(); });
      $q('.otp-replay').addEventListener('click', async () => { // really forget this browser, then start over
        const d = keep.get(DEV); await call('POST', '/v1/session/end', { device: d?.token }, S.result?.session);
        keep.del(DEV); keep.del(SES, 'sessionStorage'); S.result = null; clearInterval(S.timer); state('email'); input.focus();
      });
    }
    return { begin, start: email => begin(email, false), destroy: () => clearInterval(S.timer) };
  }

  /* ---- trusted device and the dialog used by the booking page ---- */
  async function resume(email) {
    const d = keep.get(DEV), e = norm(email);
    if (!enabled || !d || d.email !== e || !d.token) return null;
    const r = await call('POST', '/v1/device/resume', { email: e, device: d.token });
    if (r.status === 200) { keep.set(SES, r.body.session, 'sessionStorage'); return { email: e, session: r.body.session, device: d.token, trusted: true }; }
    if (r.status === 401) keep.del(DEV); // revoked or expired: do not keep a dead token
    return null;
  }

  async function ensure(email) {
    const t = await resume(email); if (t) return t;
    return new Promise(done => {
      const dlg = document.createElement('dialog'); dlg.className = 'otp-dlg otp-env'; dlg.setAttribute('aria-label', 'Email verification');
      const host = document.createElement('div'); dlg.append(host); document.body.append(dlg);
      let result = null, panel;
      dlg.addEventListener('close', () => { panel.destroy(); dlg.remove(); done(result); });
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      panel = mount(host, { onContinue: r => { result = r; dlg.close(); }, onCancel: () => dlg.close() });
      dlg.showModal(); panel.start(email);
    });
  }

  const page = document.getElementById('otp-root');
  if (page) {
    if (enabled) mount(page, { standalone: true, onContinue: () => { location.href = 'book.html'; } });
    else page.innerHTML = '<div class="otp-card" data-state="enter"><div class="otp-step s-enter"><div class="otp-ic">' + svg('mail') + '</div><h2 class="otp-h">Verification is not switched on yet</h2><p class="otp-sub">You can still send a booking request without it.</p><a class="otp-btn" href="book.html"><span class="lbl">Book a wash</span></a></div></div>';
  }
  return { enabled, mount, ensure, resume, forget: () => { keep.del(DEV); keep.del(SES, 'sessionStorage'); } };
})();
window.CKCOtp = CKCOtp;
