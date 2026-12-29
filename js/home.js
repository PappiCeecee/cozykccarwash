/* Cozy K.C Car Wash — home page: renders services, Cozy Wednesday, Cozy Deals, news, hours and contact from js/data.js,
   and starts the 3D hero. */
(() => {
  const { services, deals, announcements, categories, hoursText, contact, vehicles, wednesday } = COZY;
  const today = ymd(new Date());

  $('#service-grid').innerHTML = services.map(s => `
    <article class="card service tilt">
      <img src="${esc(s.img)}" width="400" height="260" loading="lazy" alt="">
      ${s.badge ? `<span class="badge">${esc(s.badge)}</span>` : ''}
      <div class="card-body">
        <h3>${esc(s.name)}</h3>
        <p class="meta"><span class="price">From ${money(s.price)}</span><span class="chip">About ${duration(s.minutes)}</span></p>
        <p>${esc(s.blurb)}</p>
        <p class="wed-tag">Cozy Wednesday: save ${money(s.wedOff)}</p>
        <a class="btn btn-dark" href="book.html?service=${encodeURIComponent(s.id)}">Book now<span class="sr"> ${esc(s.name)}</span></a>
      </div>
    </article>`).join('');

  // ----- quick-book bar (a plain GET form to book.html; booking.js reads service, vehicle and date) -----
  $('#qb-service').innerHTML = services.map(s => `<option value="${esc(s.id)}">${esc(s.name)} · from ${money(s.price)}</option>`).join('');
  $('#qb-vehicle').innerHTML = vehicles.map(v => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
  $('#qb-date').min = today; $('#qb-date').max = ymd(addDays(new Date(), COZY.bookAheadDays));

  // ----- Cozy Wednesday: upcoming dates and the saving per service. Booking only opens bookAheadDays before a date. -----
  const upcoming = wednesday.dates.filter(([d]) => d >= today), next = upcoming[0];
  const opens = next && addDays(parseYmd(next[0]), -COZY.bookAheadDays), bookable = next && ymd(opens) <= today;
  $('#hero-next').hidden = false;
  $('#hero-next').innerHTML = next ? `Next Cozy Wednesday: <b>${fmtDate(next[0], false)}</b> · ${esc(next[1])}` : 'The next Cozy Wednesday will be announced soon.';
  $('#wed-dates').innerHTML = upcoming.length
    ? upcoming.map(([d, label], i) => `<li><time datetime="${d}">${fmtDate(d)}</time>${i ? '' : '<b class="next">Next</b>'}<span>${esc(label)}</span></li>`).join('')
    : '<li><span>The next Cozy Wednesday dates will be announced here soon.</span></li>';
  $('#wed-note').textContent = next && !bookable ? `Booking for ${fmtDate(next[0], false)} opens on ${fmtDate(opens, false)}, ${COZY.bookAheadDays} days before.` : '';
  if (bookable) { $('#wed-book').href = `book.html?date=${next[0]}`; $('#wed-book').textContent = 'Book a Cozy Wednesday'; }
  $('#wed-tiles').innerHTML = services.map(s => `<li class="wed-tile tilt"><span class="off" data-pop>${money(s.wedOff)} off</span><b>${esc(s.name)}</b>
    <small><s>${money(s.price)}</s> <span>${money(s.price - s.wedOff)}</span></small>
    <a href="book.html?service=${encodeURIComponent(s.id)}${bookable ? '&date=' + next[0] : ''}">Book<span class="sr"> ${esc(s.name)}</span></a></li>`).join('');

  $('#hours').insertAdjacentHTML('beforeend', hoursText.map(([d, h]) => `<tr><td>${esc(d)}</td><td>${esc(h)}</td></tr>`).join(''));

  // ----- Cozy Deals: the example card shows the dates a member joining today would get -----
  const start = new Date(), end = addMonths(start, deals.trialMonths);
  const qualifying = deals.qualifying.map(id => services.find(s => s.id === id)?.name).filter(Boolean).join(', ');
  $('#deals-price').innerHTML = `${money(deals.price)} <small>once-off, no monthly fees</small>`;
  $('#deals-benefits').innerHTML = [
    `${deals.trialMonths}-month free-wash trial`,
    `${deals.freeWashes} free washes included`,
    'See your activation and trial end dates in your account',
    "We'll remind you before your trial ends",
  ].map(b => `<li>${esc(b)}</li>`).join('');
  $('#member-card').innerHTML = `
    <div class="mc-top"><span>Cozy Deals</span><em>Example</em></div>
    <dl>
      <div><dt>Status</dt><dd>Active</dd></div>
      <div><dt>Free washes</dt><dd>${deals.freeWashes} included</dd></div>
      <div><dt>Activated</dt><dd>${fmtDate(start, false)}</dd></div>
      <div><dt>Trial ends</dt><dd>${fmtDate(end, false)}</dd></div>
    </dl>
    <p class="hint" style="color:#9FB6CE;margin-top:1rem">If you joined today. Dates are calculated automatically.</p>`;
  $('#deals-rules').innerHTML = [
    ['Qualifying wash', qualifying],
    ['Redemption limit', `1 free wash every ${deals.minDaysBetween} days`],
    ['Payment', `${money(deals.price)} once-off`],
    ['After the trial', 'Standard prices apply. Nothing renews automatically.'],
  ].map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('');

  // ----- News: only announcements whose publication date has arrived (so scheduled ones stay hidden) -----
  const published = announcements.filter(a => a.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  const cats = categories.filter(c => published.some(a => a.category === c));
  let active = 'All';
  const notice = a => `
    <details><summary>View official notice</summary><div class="official">
      <p class="org">COZY K.C CAR WASH<br>OFFICIAL CUSTOMER ANNOUNCEMENT</p>
      <p>Subject: ${esc(a.headline)}</p><p>Dear Cozy K.C Customers,</p>
      <p>We would like to inform you of an important update regarding ${esc(a.topic)}.</p>
      ${a.body.map(p => `<p>${esc(p)}</p>`).join('')}
      <p>We appreciate your continued support and look forward to providing you with excellent service.</p>
      <p>Thank you for choosing Cozy K.C Car Wash.</p><p>Kind regards,<br>The Cozy K.C Car Wash Management Team</p>
      <p><b>${esc(COZY.tagline)}</b></p></div></details>`;
  function renderNews() {
    const list = published.filter(a => active === 'All' || a.category === active);
    $('#news-filter').innerHTML = ['All', ...cats].map(c => `<button class="chip-btn" type="button" aria-pressed="${c === active}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    $('#news-list').innerHTML = list.length ? list.map(a => `
      <article class="card news">
        <header><span class="cat">${esc(a.category)}</span><time datetime="${a.date}">${fmtDate(a.date, false)}</time></header>
        <p class="co">${esc(COZY.name)}${a.branch ? ' · ' + esc(a.branch) : ''}</p>
        <h3>${esc(a.headline)}</h3>
        ${a.body.map(p => `<p>${esc(p)}</p>`).join('')}
        ${notice(a)}
      </article>`).join('') : '<p class="empty">No announcements yet. Check back soon.</p>';
  }
  $('#news-filter').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    active = b.dataset.cat; renderNews(); $(`[data-cat="${CSS.escape(active)}"]`).focus();
  });
  renderNews();

  // ----- Contact -----
  $('#contact-list').innerHTML = [
    ['Phone', `<a href="tel:${esc(contact.phone.replace(/[^+\d]/g, ''))}">${esc(contact.phone)}</a>`],
    ['Email', `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>`],
    ['Address', `<span>${esc(contact.address)}</span>`],
  ].map(([k, v]) => `<li><small>${k}</small>${v}</li>`).join('');

  // No backend yet: the form hands the message to the visitor's own email app.
  FORMS.contact = f => {
    const g = id => f.elements[id].value.trim();
    const body = `${g('c-message')}\n\n— ${g('c-name')} (${g('c-email')})`;
    location.href = `mailto:${contact.email}?subject=${encodeURIComponent('Website message from ' + g('c-name'))}&body=${encodeURIComponent(body)}`;
    toast('Opening your email app…');
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ----- hero headline types itself in (letters keep their final text; screen readers get the whole sentence) -----
  const h1 = $('#hero-title');
  if (!calm) {
    h1.setAttribute('aria-label', h1.textContent);
    let n = 0;
    const walk = el => [...el.childNodes].forEach(c => {
      if (c.nodeType !== 3) return walk(c);
      c.replaceWith(...c.textContent.split(/(\s+)/).filter(Boolean).map(w => {
        if (!w.trim()) return document.createTextNode(w);
        const o = document.createElement('span'); o.className = 'w'; o.setAttribute('aria-hidden', 'true');
        o.innerHTML = [...w].map(ch => `<span class="ch" style="--i:${n++}">${esc(ch)}</span>`).join(''); return o;
      }));
    });
    walk(h1); h1.classList.add('typing');
    setTimeout(() => h1.classList.replace('typing', 'typed'), n * 36 + 750);
  }

  // ----- 3D hero: fetched once the page is idle. Without WebGL (or with Data Saver) the static illustration stays. -----
  const stage = $('#hero-stage');
  const boot3d = () => {
    const el = document.createElement('script'); el.src = 'js/hero3d.bundle.js';
    el.onload = () => {
      const car = window.CozyHero3D.start(stage, $('#hero-canvas'), { reduced: calm });
      if (!car) return; // no WebGL: the illustration stays
      stage.classList.add('is-3d');
      $('.views').addEventListener('click', e => {
        const b = e.target.closest('[data-view]'); if (!b) return;
        car.view(b.dataset.view); $$('.views button').forEach(x => x.setAttribute('aria-pressed', x === b));
      });
    };
    document.head.append(el);
  };
  if (!navigator.connection?.saveData) addEventListener('load', () => (window.requestIdleCallback || setTimeout)(boot3d, { timeout: 1500 }));
})();
