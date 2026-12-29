/* Cozy K.C Car Wash — booking wizard.
   Phase 1: bookings are saved in this browser (loadBookings / saveBooking below). In Phase 3 swap those two
   functions for the Supabase API and keep the rest. Status starts as "Pending" until the owner confirms (Phase 5). */
(() => {
  const STEPS = ['Service', 'Vehicle', 'Date & time', 'Your details', 'Review'];
  const root = $('#book-root'), summary = $('#summary'), grid = $('#book-grid');
  const svcOf = id => COZY.services.find(s => s.id === id);
  const vehOf = id => COZY.vehicles.find(v => v.id === id);
  const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const fmtT = m => pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  const priceOf = (s, v, date) => Math.round(s.price * v.mult / 5) * 5 - wedOff(date, s); // nearest R5, less the Cozy Wednesday saving
  const minDate = () => [ymd(new Date()), COZY.opensOn || ''].sort().pop(); // today, or opening day if that is later
  const maxDate = () => ymd(addDays(parseYmd(minDate()), COZY.bookAheadDays));

  const loadBookings = () => store.get('bookings', []);
  const saveBooking = b => store.set('bookings', [...loadBookings(), b]);

  // ---------- availability ----------
  /** Why a date can't be booked, or '' if it can. */
  function dateProblem(d) {
    if (d < ymd(new Date())) return 'Please choose today or a later date.';
    if (d < minDate()) return `We open on ${fmtDate(COZY.opensOn)}. Please choose that day or later.`;
    if (d > maxDate()) return `We take bookings up to ${COZY.bookAheadDays} days ahead.`;
    if (!COZY.hours[parseYmd(d).getDay()] || COZY.closedDates.includes(d)) return "We're closed on that date. Please pick another day.";
    return '';
  }
  /** Free if, at every moment of [a, b), fewer than COZY.bays booked cars are in the bays. The count only
      changes when a booking starts, so it's enough to test `a` and each start time inside the window. */
  function bayFree(taken, a, b) {
    const points = [a, ...taken.map(t => t[0]).filter(s => s > a && s < b)];
    return points.every(p => taken.filter(([s, e]) => s <= p && p < e).length < COZY.bays);
  }
  /** Every start time that day for this service, each marked free or not. */
  function slotsFor(date, svc) {
    const [open, close] = COZY.hours[parseYmd(date).getDay()].map(toMin);
    const taken = loadBookings().filter(b => b.date === date && b.status !== 'Cancelled').map(b => [toMin(b.time), toMin(b.time) + b.minutes]);
    const now = new Date(), earliest = date === ymd(now) ? now.getHours() * 60 + now.getMinutes() + COZY.leadMinutes : 0;
    const out = [];
    for (let m = open; m + svc.minutes <= close; m += COZY.slotStep) out.push({ t: fmtT(m), free: m >= earliest && bayFree(taken, m, m + svc.minutes) });
    return out;
  }
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
  function newRef() {
    const used = new Set(loadBookings().map(b => b.ref)); let r;
    do r = 'CKC-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), n => A[n % A.length]).join(''); while (used.has(r));
    return r;
  }

  // ---------- state ----------
  const u = store.get('user', null);
  const S = { step: 0, service: '', vehicle: 'sedan', date: '', time: '', name: u?.name || '', email: u?.email || '', phone: u?.phone || '', notes: '', ref: '', notice: '' };
  const q = new URLSearchParams(location.search), qd = q.get('date') || '';
  if (svcOf(q.get('service'))) { // arriving from a "Book now" button or the quick-book bar: skip what is already chosen
    S.service = q.get('service'); S.step = 1;
    if (vehOf(q.get('vehicle'))) { S.vehicle = q.get('vehicle'); S.step = 2; }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(qd) && !dateProblem(qd)) S.date = qd;
  const dd = () => S.date && !dateProblem(S.date) ? S.date : ''; // the chosen date, once it is bookable
  if (!COZY.isOpen()) $('.page-head').insertAdjacentHTML('beforeend', `<p class="msg"><b>We open on ${fmtDate(COZY.opensOn)}.</b> You can already book a wash for that day or later.</p>`);

  // ---------- panels ----------
  const opt = (name, v, checked, main, sub, price, small) => `<label class="opt"><input type="radio" name="${name}" value="${esc(v)}" ${checked ? 'checked' : ''}><span class="dot" aria-hidden="true"></span>
    <span class="opt-main"><b>${esc(main)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="opt-side"><b>${price}</b><small>${small}</small></span></label>`;
  const head = (t, sub = '') => `<h2 id="ph" tabindex="-1">${t}</h2>${sub ? `<p class="hint">${sub}</p>` : ''}`;
  const rows = (list) => list.map(([k, v, to]) => `<div><dt>${k}</dt><dd>${v}${to !== undefined ? ` <button type="button" class="link-btn" data-goto="${to}">Change</button>` : ''}</dd></div>`).join('');
  const endOf = () => fmtT(toMin(S.time) + svcOf(S.service).minutes);

  const PANELS = [
    () => head('Choose your service') + `<div class="options" role="radiogroup" aria-labelledby="ph">${COZY.services.map(s => opt('service', s.id, S.service === s.id, s.name, s.blurb, 'From ' + money(s.price), duration(s.minutes))).join('')}</div><p class="err" id="step-err" role="alert" hidden></p>`,
    () => { const s = svcOf(S.service); return head('What are you driving?', 'Price depends on vehicle size.') + `<div class="options cols" role="radiogroup" aria-labelledby="ph">${COZY.vehicles.map(v => opt('vehicle', v.id, S.vehicle === v.id, v.label, '', money(priceOf(s, v, dd())), s.name)).join('')}</div><p class="err" id="step-err" role="alert" hidden></p>`; },
    () => head('Pick a date and time', `${esc(svcOf(S.service).name)} takes about ${duration(svcOf(S.service).minutes)}.`) +
      `<div class="field" style="margin-top:1rem"><label for="date">Preferred date</label><input id="date" type="date" min="${minDate()}" max="${maxDate()}" value="${S.date}"></div>
       <div id="wed-note" aria-live="polite"></div><div id="slots" aria-live="polite"></div><p class="err" id="step-err" role="alert" hidden></p>`,
    () => head('Your details', "We'll use these to confirm your booking.") +
      field({ id: 'b-name', label: 'Full name', rule: 'name', ac: 'name', value: S.name }) +
      field({ id: 'b-email', label: 'Email address', type: 'email', rule: 'email', ac: 'email', value: S.email }) +
      field({ id: 'b-phone', label: 'Mobile number', type: 'tel', rule: 'phone', ac: 'tel', value: S.phone, hint: 'e.g. 082 123 4567' }) +
      field({ id: 'b-notes', label: 'Notes (optional)', area: true, max: 300, value: S.notes, hint: 'Anything we should know about your vehicle?' }),
    () => { const s = svcOf(S.service), v = vehOf(S.vehicle); return head('Review your booking') + `<dl class="review">${rows([
      ['Service', esc(s.name), 0], ['Vehicle', esc(v.label), 1], ['Date', fmtDate(S.date), 2], ['Time', `${S.time} – ${endOf()}`, 2],
      ['Name', esc(S.name), 3], ['Email', esc(S.email), 3], ['Mobile', esc(normPhone(S.phone)), 3], ...(S.notes.trim() ? [['Notes', esc(S.notes)]] : []),
      ...(wedOff(S.date, s) ? [['Cozy Wednesday saving', '−' + money(wedOff(S.date, s))]] : []), ['Estimated price', `<b>${money(priceOf(s, v, S.date))}</b>`]])}</dl>
      <p class="hint" style="margin-top:1rem">By sending this request you agree to our <a href="legal.html#terms">Terms and Conditions</a>. Your booking stays <b>Pending</b> until we confirm it.</p><p class="err" id="step-err" role="alert" hidden></p>`; },
  ];

  // ---------- rendering ----------
  function stepsHTML() {
    return `<ol class="steps" aria-label="Progress">${STEPS.map((t, i) => `<li class="${i < S.step ? 'done' : ''}" ${i === S.step ? 'aria-current="step"' : ''}><b>${i + 1}</b> <span>${t}</span></li>`).join('')}</ol>`;
  }
  /** Preview mode has no server, so the confirmation offers the owner the request by email. */
  const mailto = (s, v) => `mailto:${COZY.contact.email}?subject=${encodeURIComponent('Booking request ' + S.ref)}&body=${encodeURIComponent(
    [`Reference: ${S.ref}`, `Service: ${s.name}`, `Vehicle: ${v.label}`, `Date: ${fmtDate(S.date)}`, `Time: ${S.time} – ${endOf()}`, `Estimated price: ${money(priceOf(s, v, S.date))}`,
      `Name: ${S.name.trim()}`, `Mobile: ${normPhone(S.phone)}`, `Email: ${S.email.trim()}`, ...(S.notes.trim() ? [`Notes: ${S.notes.trim()}`] : [])].join('\n'))}`;
  function doneHTML() {
    const s = svcOf(S.service), v = vehOf(S.vehicle);
    return `<div class="done"><div class="tick" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 20 20"><path d="M4.5 10.5l3.6 3.6L15.5 6.5" fill="none" stroke="#0B2545" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <h2 id="ph" tabindex="-1">Booking request received</h2><p>Your booking reference</p><p class="ref">${S.ref}</p><p><span class="status">Pending confirmation</span></p>
      <dl class="review">${rows([['Service', esc(s.name)], ['Vehicle', esc(v.label)], ['Date', fmtDate(S.date)], ['Time', `${S.time} – ${endOf()}`], ...(wedOff(S.date, s) ? [['Cozy Wednesday saving', '−' + money(wedOff(S.date, s))]] : []), ['Estimated price', money(priceOf(s, v, S.date))]])}</dl>
      <p class="hint">Keep your reference handy. We'll confirm your booking shortly.</p>
      ${COZY.demo ? '<p class="demo-note" style="text-align:left">Preview mode: this booking is saved in this browser only. Confirmation emails start when the booking system goes live.</p>' : ''}
      <div class="actions">${COZY.isOpen() ? '<a class="btn btn-ghost" href="index.html">Back to home</a>' : ''}<a class="btn btn-dark" href="${esc(mailto(s, v))}">Email this booking to us</a><button class="btn btn-primary" type="button" data-again>Make another booking</button></div></div>`;
  }
  function render(focus) {
    const done = !!S.ref;
    grid.classList.toggle('single', done); summary.hidden = done;
    root.innerHTML = done ? doneHTML() : `${stepsHTML()}<form id="book-form" novalidate>
      ${S.notice ? `<p class="msg warn" role="alert">${esc(S.notice)}</p>` : ''}<div id="panel">${PANELS[S.step]()}</div>
      <div class="actions">${S.step ? '<button class="btn btn-ghost" type="button" data-back>Back</button>' : ''}<button class="btn btn-primary" type="submit">${S.step === 4 ? 'Send booking request' : 'Continue'}</button></div></form>`;
    S.notice = '';
    if (!done && S.step === 2) renderSlots();
    renderSummary();
    if (focus) $('#ph', root).focus();
  }
  /** Cozy Wednesday note under the date picker: the saving if the chosen day qualifies, else the next qualifying day inside the booking window. */
  function renderWed() {
    const box = $('#wed-note'); if (!box) return;
    const s = svcOf(S.service), off = wedOff(dd(), s), next = COZY.wednesday.dates.find(([d]) => d >= ymd(new Date()) && !dateProblem(d));
    box.innerHTML = off ? `<p class="nudge wed-on"><b>Cozy Wednesday!</b> You save ${money(off)} on your ${esc(s.name)}.</p>`
      : next && next[0] !== S.date ? `<p class="nudge">Cozy Wednesday: ${money(s.wedOff)} off ${esc(s.name)} on ${fmtDate(next[0], false)}. <button type="button" class="link-btn" data-wed="${next[0]}">Pick that date</button></p>` : '';
  }
  function renderSlots() {
    const box = $('#slots'); if (!box) return;
    renderWed();
    if (!S.date) { box.innerHTML = '<p class="msg">Choose a date to see available times.</p>'; return; }
    const bad = dateProblem(S.date);
    if (bad) { box.innerHTML = `<p class="msg warn">${esc(bad)}</p>`; return; }
    const slots = slotsFor(S.date, svcOf(S.service));
    box.innerHTML = slots.some(x => x.free)
      ? `<p class="slot-date">${fmtDate(S.date)}</p><div class="slots" role="group" aria-label="Available start times">${slots.map(x => `<button type="button" class="slot" data-time="${x.t}" aria-pressed="${S.time === x.t}" ${x.free ? '' : 'disabled'}>${x.t}</button>`).join('')}</div><p class="hint" style="margin-top:.6rem">Crossed-out times are already taken.</p>`
      : '<p class="msg warn">No times left on this day. Please try another date.</p>';
  }
  function renderSummary() {
    const s = svcOf(S.service), v = vehOf(S.vehicle);
    summary.innerHTML = `<h2>Your booking</h2><dl>${rows([
      ['Service', s ? esc(s.name) : '—'], ['Vehicle', s ? esc(v.label) : '—'], ['Date', S.date && !dateProblem(S.date) ? fmtDate(S.date, false) : '—'],
      ['Time', s && S.time ? `${S.time} – ${endOf()}` : '—'], ...(s && wedOff(dd(), s) ? [['Cozy Wednesday saving', '−' + money(wedOff(dd(), s))]] : [])])}<div class="total"><dt>Estimated price</dt><dd>${s ? money(priceOf(s, v, dd())) : '—'}</dd></div></dl>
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
    () => {
      if (!S.date) return 'Please choose a date.';
      const bad = dateProblem(S.date); if (bad) return bad;
      if (!S.time) return 'Please choose a time.';
      return slotsFor(S.date, svcOf(S.service)).some(x => x.t === S.time && x.free) ? '' : 'That time is no longer available. Please pick another.';
    },
    () => validate($('#panel')) ? '' : null,
    () => '',
  ];
  function submit() {
    const s = svcOf(S.service), v = vehOf(S.vehicle);
    if (!slotsFor(S.date, s).some(x => x.t === S.time && x.free)) { S.time = ''; S.notice = 'Sorry, that time was just taken. Please choose another.'; return go(2); } // re-check right before saving
    const ref = newRef();
    saveBooking({ ref, serviceId: s.id, serviceName: s.name, vehicle: v.label, price: priceOf(s, v, S.date), saved: wedOff(S.date, s), minutes: s.minutes, date: S.date, time: S.time,
      name: S.name.trim(), email: S.email.trim().toLowerCase(), phone: normPhone(S.phone), notes: S.notes.trim(), status: 'Pending', created: new Date().toISOString() });
    S.ref = ref; render(true);
  }

  root.addEventListener('submit', e => {
    e.preventDefault();
    const err = CHECKS[S.step](); if (err === null) return;
    if (err) return showErr(err);
    S.step === 4 ? submit() : go(S.step + 1);
  });
  root.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-back]')) return go(S.step - 1);
    const g = t.closest('[data-goto]'); if (g) return go(+g.dataset.goto);
    if (t.closest('[data-again]')) { Object.assign(S, { step: 0, service: '', vehicle: 'sedan', date: '', time: '', notes: '', ref: '' }); return render(true); }
    const wed = t.closest('[data-wed]');
    if (wed) { S.date = wed.dataset.wed; S.time = ''; $('#date').value = S.date; showErr(''); renderSlots(); return renderSummary(); }
    const slot = t.closest('.slot');
    if (slot && !slot.disabled) { S.time = slot.dataset.time; $$('.slot', root).forEach(b => b.setAttribute('aria-pressed', b === slot)); showErr(''); renderSummary(); }
  });
  root.addEventListener('change', e => {
    const el = e.target;
    if (el.name === 'service') { S.service = el.value; S.time = ''; }  // a new duration changes which times fit
    if (el.name === 'vehicle') S.vehicle = el.value;
    if (el.name === 'service' || el.name === 'vehicle') { showErr(''); renderSummary(); }
  });
  root.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'date') { S.date = el.value; S.time = ''; showErr(''); renderSlots(); renderSummary(); }
    const key = { 'b-name': 'name', 'b-email': 'email', 'b-phone': 'phone', 'b-notes': 'notes' }[el.id];
    if (key) S[key] = el.value;
  });

  window.__ckcBooking = { slotsFor, bayFree, dateProblem, priceOf, minDate }; // used by tools/smoke-test.py
  render(false);
})();
