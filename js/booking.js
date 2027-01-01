/* Cozy K.C Car Wash — booking request wizard. There is no database: a booking is a REQUEST for a day and time, emailed to
   the business through Web3Forms (see send() in js/site.js). Nothing is held or reserved until the business confirms it. */
(() => {
  const STEPS = ['Service', 'Vehicle', 'Day & time', 'Your details', 'Review'];
  const root = $('#book-root'), summary = $('#summary'), grid = $('#book-grid');
  const svcOf = id => COZY.services.find(s => s.id === id);
  const vehOf = id => COZY.vehicles.find(v => v.id === id);
  const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const fmtT = m => pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  const priceOf = (s, v, date) => Math.round(s.price * v.mult / 5) * 5 - wedOff(date, s); // nearest R5, less the Cozy Wednesday saving
  const dateOk = d => COZY.bookingDays().includes(d);

  /** Start times offered on `date` for service `svc`: every COZY.slotStep minutes from opening, as long as the service ends by closing. */
  function slotsFor(date, svc) {
    const [open, close] = COZY.hours[parseYmd(date).getDay()].map(toMin), out = [];
    for (let m = open; m + svc.minutes <= close; m += COZY.slotStep) out.push(fmtT(m));
    return out;
  }

  // ---------- state ----------
  const S = { step: 0, service: '', vehicle: 'sedan', date: '', time: '', name: '', email: '', phone: '', notes: '', hp: '', ref: '', pending: '' };
  const q = new URLSearchParams(location.search);
  if (svcOf(q.get('service'))) { // arriving from a "Book now" button or the quick-book bar: skip what is already chosen
    S.service = q.get('service'); S.step = 1;
    if (vehOf(q.get('vehicle'))) { S.vehicle = q.get('vehicle'); S.step = 2; }
  }
  if (dateOk(q.get('date'))) S.date = q.get('date'); // only days we actually offer
  const dd = () => S.date && dateOk(S.date) ? S.date : ''; // the chosen day, while it is still on offer
  if (!COZY.isOpen()) $('.page-head').insertAdjacentHTML('beforeend', `<p class="msg"><b>We open on ${fmtDate(COZY.opensOn)}.</b> You can already send a request for that day or later.</p>`);

  // Optional: an exact time through the owner's own Calendly (COZY.calendly.url). Calendly emails the customer and the owner itself.
  if (COZY.calendly.url) {
    $('.page-head').insertAdjacentHTML('beforeend', '<p class="cal-line">Prefer to pick an exact time? <button class="link-btn" type="button" data-cal aria-expanded="false" aria-controls="cal-frame">Book instantly with Calendly</button></p><div id="cal-frame" hidden></div>');
    $('[data-cal]').addEventListener('click', e => {
      const box = $('#cal-frame'), open = box.hidden;
      box.hidden = !open; e.currentTarget.setAttribute('aria-expanded', open);
      if (open && !box.firstChild) { // the frame loads only when asked for
        const f = document.createElement('iframe'), c = isDark() ? 'background_color=12233a&text_color=f4f8fc' : 'background_color=ffffff&text_color=0b2545';
        f.title = 'Choose an exact time with Calendly'; f.loading = 'lazy';
        f.src = `${COZY.calendly.url}${COZY.calendly.url.includes('?') ? '&' : '?'}embed_type=Inline&embed_domain=${location.hostname || 'localhost'}&hide_gdpr_banner=1&primary_color=2c99d6&${c}`;
        box.append(f);
      }
    });
  }

  // ---------- panels ----------
  const opt = (name, v, checked, main, sub, price, small) => `<label class="opt"><input type="radio" name="${name}" value="${esc(v)}" ${checked ? 'checked' : ''}><span class="dot" aria-hidden="true"></span>
    <span class="opt-main"><b>${esc(main)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="opt-side"><b>${price}</b><small>${small}</small></span></label>`;
  const head = (t, sub = '') => `<h2 id="ph" tabindex="-1">${t}</h2>${sub ? `<p class="hint">${sub}</p>` : ''}`;
  const rows = list => list.map(([k, v, to]) => `<div><dt>${k}</dt><dd>${v}${to !== undefined ? ` <button type="button" class="link-btn" data-goto="${to}">Change</button>` : ''}</dd></div>`).join('');
  const when = () => `${S.time} (about ${duration(svcOf(S.service).minutes)})`;
  const saving = (s, d) => wedOff(d, s) ? [['Cozy Wednesday saving', '−' + money(wedOff(d, s))]] : [];
  const VALS = { 'b-name': 'name', 'b-email': 'email', 'b-phone': 'phone', 'b-notes': 'notes' };

  const PANELS = [
    () => head('Choose your service') + `<div class="options" role="radiogroup" aria-labelledby="ph">${COZY.services.map(s => opt('service', s.id, S.service === s.id, s.name, s.blurb, 'From ' + money(s.price), duration(s.minutes))).join('')}</div><p class="err" id="step-err" role="alert" hidden></p>`,
    () => { const s = svcOf(S.service); return head('What are you driving?', 'Price depends on vehicle size.') + `<div class="options cols" role="radiogroup" aria-labelledby="ph">${COZY.vehicles.map(v => opt('vehicle', v.id, S.vehicle === v.id, v.label, '', money(priceOf(s, v, dd())), s.name)).join('')}</div><p class="err" id="step-err" role="alert" hidden></p>`; },
    () => head('Pick a day and time', `${esc(svcOf(S.service).name)} takes about ${duration(svcOf(S.service).minutes)}. Choose when you'd like to come. We'll contact you to confirm the time.`) +
      `<div class="slots days" role="group" aria-label="Day" style="margin-top:1rem">${COZY.bookingDays().map(d => `<button type="button" class="slot day" data-day="${d}" aria-pressed="${S.date === d}">${fmtShort(d)}${wedOff(d, svcOf(S.service)) ? `<small>Cozy Wednesday</small>` : ''}</button>`).join('')}</div>
       <div id="wed-note" aria-live="polite"></div><div id="slots" aria-live="polite"></div><p class="err" id="step-err" role="alert" hidden></p>`,
    () => head('Your details', "We'll use these to confirm your request.") +
      field({ id: 'b-name', label: 'Full name', rule: 'name', ac: 'name' }) +
      field({ id: 'b-email', label: 'Email address', type: 'email', rule: 'email', ac: 'email' }) +
      field({ id: 'b-phone', label: 'Phone number', type: 'tel', rule: 'phone', ac: 'tel', hint: 'e.g. 082 123 4567' }) +
      field({ id: 'b-notes', label: 'Notes (optional)', area: true, rule: 'optional', hint: 'Anything we should know about your vehicle?' }) + HONEYPOT,
    () => { const s = svcOf(S.service), v = vehOf(S.vehicle); return head('Review your request') + `<dl class="review">${rows([
      ['Service', esc(s.name), 0], ['Vehicle', esc(v.label), 1], ['Day', fmtDate(S.date), 2], ['Time', esc(when()), 2],
      ['Name', '<span data-t="name"></span>', 3], ['Email', '<span data-t="email"></span>', 3], ['Phone', '<span data-t="phone"></span>', 3], ...(S.notes.trim() ? [['Notes', '<span data-t="notes"></span>']] : []),
      ...saving(s, S.date), ['Estimated price', `<b>${money(priceOf(s, v, S.date))}</b>`]])}</dl>
      <p class="hint" style="margin-top:1rem">This is a <b>request</b>, not a confirmed booking. We'll contact you to confirm the time, and nothing is reserved until we do. By sending it you agree to our <a href="legal.html#terms">Terms and Conditions</a>.</p><p class="err" id="step-err" role="alert" hidden></p>`; },
  ];

  // ---------- rendering ----------
  const stepsHTML = () => `<ol class="steps" aria-label="Progress">${STEPS.map((t, i) => `<li class="${i < S.step ? 'done' : ''}" ${i === S.step ? 'aria-current="step"' : ''}><b>${i + 1}</b> <span>${t}</span></li>`).join('')}</ol>`;
  function doneHTML() {
    const s = svcOf(S.service), v = vehOf(S.vehicle);
    return `<div class="done">${TICK}
      <h2 id="ph" tabindex="-1">Booking request received</h2>
      <p>We've received your request and will contact you to confirm the time. <b>Your time is not reserved until we confirm it.</b></p>
      <p class="hint">Your reference</p><p class="ref">${S.ref}</p><p><span class="status">Awaiting confirmation</span></p>
      <dl class="review">${rows([['Service', esc(s.name)], ['Vehicle', esc(v.label)], ['Day', fmtDate(S.date)], ['Time', esc(when())], ...saving(s, S.date), ['Estimated price', money(priceOf(s, v, S.date))]])}</dl>
      <p class="hint">We'll reply to <span data-t="email"></span> or phone <span data-t="phone"></span>. Quote your reference if you contact us.</p>
      <div class="actions"><button class="btn btn-ghost" type="button" data-copy="${S.ref}">Copy reference</button>${COZY.isOpen() ? '<a class="btn btn-ghost" href="index.html">Back to home</a>' : ''}<button class="btn btn-primary" type="button" data-again>Make another request</button></div></div>`;
  }
  function render(focus) {
    const done = !!S.ref;
    grid.classList.toggle('single', done); summary.hidden = done;
    root.innerHTML = done ? doneHTML() : `${stepsHTML()}<form id="book-form" novalidate>
      <div id="panel">${PANELS[S.step]()}</div>
      <div class="actions">${S.step ? '<button class="btn btn-ghost" type="button" data-back>Back</button>' : ''}<button class="btn btn-primary" type="submit">${S.step === 4 ? 'Send booking request' : 'Continue'}</button></div></form>`;
    // anything the visitor typed goes in as text, never as HTML
    if (S.step === 3 && !done) Object.entries(VALS).forEach(([id, k]) => { $('#' + id, root).value = S[k]; });
    fill(root, { name: S.name.trim(), email: S.email.trim(), phone: S.phone.trim(), notes: S.notes.trim() });
    if (!done && S.step === 2) renderSlots();
    renderSummary();
    if (focus) $('#ph', root).focus();
  }
  function renderSlots() {
    const box = $('#slots'); if (!box) return;
    const s = svcOf(S.service), off = wedOff(dd(), s);
    $('#wed-note').innerHTML = off ? `<p class="nudge wed-on"><b>Cozy Wednesday!</b> You save ${money(off)} on your ${esc(s.name)}.</p>` : '';
    if (!dd()) { box.innerHTML = '<p class="msg">Choose a day to see start times.</p>'; return; }
    const times = slotsFor(S.date, s);
    box.innerHTML = times.length
      ? `<p class="slot-date">${fmtDate(S.date)}</p><div class="slots" role="group" aria-label="Start times">${times.map(t => `<button type="button" class="slot" data-time="${t}" aria-pressed="${S.time === t}">${t}</button>`).join('')}</div><p class="hint" style="margin-top:.6rem">The time you'd like. We confirm it with you after you send the request.</p>`
      : '<p class="msg warn">That service does not fit into this day. Please choose another day.</p>';
  }
  function renderSummary() {
    const s = svcOf(S.service), v = vehOf(S.vehicle);
    summary.innerHTML = `<h2>Your request</h2><dl>${rows([
      ['Service', s ? esc(s.name) : '—'], ['Vehicle', s ? esc(v.label) : '—'], ['Day', dd() ? fmtDate(S.date, false) : '—'],
      ['Time', s && S.time ? esc(S.time) : '—'], ...(s ? saving(s, dd()) : [])])}<div class="total"><dt>Estimated price</dt><dd>${s ? money(priceOf(s, v, dd())) : '—'}</dd></div></dl>
      ${COZY.isOpen() ? '<p class="nudge">Thinking ahead? <a href="index.html#deals">Cozy Deals</a> members get a three-month free-wash trial.</p>' : ''}`;
    const t = $('.total dd', summary); // the price pops when it changes
    if (t && t.textContent !== renderSummary.last) { if (renderSummary.last) window.popIn?.(t); renderSummary.last = t.textContent; }
  }

  // ---------- navigation ----------
  const go = n => { S.step = n; render(true); };
  const showErr = m => { const e = $('#step-err'); if (e) { e.textContent = m; e.hidden = !m; if (m) { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; } } }; // the reset replays the shake
  const CHECKS = [ // each returns an error message, '' when fine, or null when it already showed inline field errors
    () => S.service ? '' : 'Please choose a service to continue.',
    () => S.vehicle ? '' : 'Please choose your vehicle type.',
    () => !S.date ? 'Please choose a day.' : !dateOk(S.date) ? 'That day is no longer on offer. Please pick another.' : slotsFor(S.date, svcOf(S.service)).includes(S.time) ? '' : 'Please choose a time.',
    () => validate($('#panel')) ? '' : null,
    () => '',
  ];
  async function submit() {
    const s = svcOf(S.service), v = vehOf(S.vehicle);
    S.pending ||= newRef(); // the same reference is reused if the visitor retries after a failure
    if (window.CKCOtp?.enabled && S.verified !== S.email.trim().toLowerCase()) { // optional: confirm the address with a one-time code first
      const ok = await CKCOtp.ensure(S.email);
      if (!ok) return showErr('Please confirm your email with the code we send, then send your request.');
      S.verified = ok.email;
    }
    const r = await send('Booking request', {
      Name: S.name, Phone: S.phone, Email: S.email, ...(S.verified ? { 'Email verified': 'Yes, confirmed with a one-time code' } : {}), Service: s.name, Vehicle: v.label,
      'Preferred date': fmtDate(S.date), 'Preferred time': S.time, 'Estimated price': money(priceOf(s, v, S.date)), Message: S.notes,
    }, { ref: S.pending, trap: S.hp });
    if (!r.ok) return showErr(failText(r.why));
    S.ref = r.ref; S.pending = ''; render(true);
  }

  root.addEventListener('submit', async e => {
    e.preventDefault();
    const err = CHECKS[S.step](); if (err === null) return;
    if (err) return showErr(err);
    if (S.step < 4) return go(S.step + 1);
    const b = $('[type=submit]', root), label = b.textContent;
    b.setAttribute('aria-busy', 'true'); swap(b, 'Sending…'); showErr('');
    try { await submit(); } catch (x) { console.error(x); showErr(failText('network')); }
    b.removeAttribute('aria-busy'); swap(b, label); // keeps the form filled and the button usable after a failure
  });
  root.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-back]')) return go(S.step - 1);
    const g = t.closest('[data-goto]'); if (g) return go(+g.dataset.goto);
    if (t.closest('[data-again]')) { Object.assign(S, { step: 0, service: '', vehicle: 'sedan', date: '', time: '', notes: '', ref: '', pending: '' }); return render(true); }
    const day = t.closest('[data-day]');
    if (day) {
      S.date = day.dataset.day; $$('[data-day]', root).forEach(b => b.setAttribute('aria-pressed', b === day));
      if (!slotsFor(S.date, svcOf(S.service)).includes(S.time)) S.time = ''; // a shorter day may not have the time chosen before
      showErr(''); renderSlots(); return renderSummary();
    }
    const slot = t.closest('[data-time]');
    if (slot) { S.time = slot.dataset.time; $$('[data-time]', root).forEach(b => b.setAttribute('aria-pressed', b === slot)); showErr(''); renderSummary(); }
  });
  root.addEventListener('change', e => {
    const el = e.target;
    if (el.name === 'service') { S.service = el.value; S.time = ''; } // a new duration changes which times fit
    if (el.name === 'vehicle') S.vehicle = el.value;
    if (el.name === 'service' || el.name === 'vehicle') { showErr(''); renderSummary(); }
  });
  root.addEventListener('input', e => {
    const el = e.target;
    if (VALS[el.id]) S[VALS[el.id]] = el.value;
    if (el.name === 'website') S.hp = el.value;
  });

  window.__ckcBooking = { slotsFor, priceOf }; // used by the tests in tools/
  render(false);
})();
