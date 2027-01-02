/* Cozy K.C Car Wash — page content: every page loads this file and each block below fills in only if its element is on
   the page (services, Cozy Wednesday, gallery, Cozy Deals, about, news, contact), all from js/data.js. */
(() => {
  const { services, deals, announcements, categories, hoursText, contact, vehicles, wednesday } = COZY;
  const today = COZY.today(); // South African time, whatever the visitor's device clock says

  if ($('#service-grid')) $('#service-grid').innerHTML = services.map(s => `
    <article class="card service tilt" id="svc-${esc(s.id)}">
      <div class="svc-top"><small>From</small><b>${money(s.price)}</b><span class="chip">About ${duration(s.minutes)}</span></div>
      <div class="card-body">
        ${s.badge ? `<span class="badge">${esc(s.badge)}</span>` : ''}
        <h3>${esc(s.name)}</h3>
        <p>${esc(s.blurb)}</p>
        <p class="wed-tag">Cozy Wednesday: save ${money(s.wedOff)}</p>
        <a class="btn btn-dark" href="book.html?service=${encodeURIComponent(s.id)}">Book now<span class="sr"> ${esc(s.name)}</span></a>
      </div>
    </article>`).join('');
  if ($('#service-mini')) $('#service-mini').innerHTML = services.map(s => `<li><a href="services.html#svc-${esc(s.id)}"><b>${esc(s.name)}</b><span>From ${money(s.price)}</span></a></li>`).join('');

  // ----- quick-book bar (a plain GET form to book.html; booking.js reads service, vehicle and date). The days are the ones a request can ask for. -----
  const days = COZY.bookingDays(today);
  if ($('#quick-book')) {
    $('#qb-service').innerHTML = services.map(s => `<option value="${esc(s.id)}">${esc(s.name)} · from ${money(s.price)}</option>`).join('');
    $('#qb-vehicle').innerHTML = vehicles.map(v => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
    $('#qb-date').innerHTML = '<option value="">Any day</option>' + days.map(d => `<option value="${d}">${fmtShort(d)}</option>`).join('');
  }

  // ----- Cozy Wednesday: upcoming dates and the saving per service. A date can be requested once it is among the next open days. -----
  const upcoming = wednesday.dates.filter(([d]) => d >= today), next = upcoming[0], bookable = next && days.includes(next[0]);
  let opens = ''; // the first day on which that date enters the booking window
  if (next && !bookable) for (let d = today; d < next[0]; d = ymd(addDays(parseYmd(d), 1))) if (COZY.bookingDays(d).includes(next[0])) { opens = d; break; }
  const line = next ? `Next Cozy Wednesday: <b>${fmtDate(next[0], false)}</b> · ${esc(next[1])}` : 'The next Cozy Wednesday will be announced soon.';
  $$('[data-wed-next]').forEach(el => { el.hidden = false; el.innerHTML = line; });
  if ($('#wed-dates')) $('#wed-dates').innerHTML = upcoming.length
    ? upcoming.map(([d, label], i) => `<li><time datetime="${d}">${fmtDate(d)}</time>${i ? '' : '<b class="next">Next</b>'}<span>${esc(label)}</span></li>`).join('')
    : '<li><span>The next Cozy Wednesday dates will be announced here soon.</span></li>';
  if ($('#wed-note')) $('#wed-note').textContent = opens ? `Booking requests for ${fmtDate(next[0], false)} open on ${fmtDate(opens, false)}.` : '';
  if (bookable && $('#wed-book')) { $('#wed-book').href = `book.html?date=${next[0]}`; $('#wed-book').textContent = 'Book a Cozy Wednesday'; }
  if ($('#wed-tiles')) $('#wed-tiles').innerHTML = services.map(s => `<li class="wed-tile tilt"><span class="off" data-pop>${money(s.wedOff)} off</span><b>${esc(s.name)}</b>
    <small><s>${money(s.price)}</s> <span>${money(s.price - s.wedOff)}</span></small>
    <a href="book.html?service=${encodeURIComponent(s.id)}${bookable ? '&date=' + next[0] : ''}">Book<span class="sr"> ${esc(s.name)}</span></a></li>`).join('');

  if ($('#hours')) $('#hours').insertAdjacentHTML('beforeend', hoursText.map(([d, h]) => `<tr><td>${esc(d)}</td><td>${esc(h)}</td></tr>`).join(''));

  // ----- Cozy Deals: the example card shows the dates a member joining today would get -----
  if ($('#member-card')) {
    const start = new Date(), end = addMonths(start, deals.trialMonths);
    const qualifying = deals.qualifying.map(id => services.find(s => s.id === id)?.name).filter(Boolean).join(', ');
    $('#deals-price').innerHTML = `${money(deals.price)} <small>once-off, no monthly fees</small>`;
    $('#deals-benefits').innerHTML = [
      `${deals.trialMonths}-month free-wash trial`,
      `${deals.freeWashes} free washes included`,
      'We confirm your start and end dates by email',
    ].map(b => `<li>${esc(b)}</li>`).join('');
    $('#member-card').innerHTML = `
      <div class="mc-top"><span>Cozy Deals</span><em>Example</em></div>
      <dl>
        <div><dt>Status</dt><dd>Active</dd></div>
        <div><dt>Free washes</dt><dd>${deals.freeWashes} included</dd></div>
        <div><dt>Activated</dt><dd>${fmtDate(start, false)}</dd></div>
        <div><dt>Trial ends</dt><dd>${fmtDate(end, false)}</dd></div>
      </dl>
      <p class="hint" style="color:#9FB6CE;margin-top:1rem">Example only. We confirm your real dates by email.</p>`;
    $('#deals-rules').innerHTML = [
      ['Qualifying wash', qualifying],
      ['Redemption limit', `1 free wash every ${deals.minDaysBetween} days`],
      ['Payment', `${money(deals.price)} once-off`],
      ['After the trial', 'Standard prices apply. Nothing renews automatically.'],
    ].map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('');
  }

  // ----- News: only announcements whose publication date has arrived (so scheduled ones stay hidden) -----
  if ($('#news-list')) {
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
        <article class="card news" id="n-${a.id}">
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
  }

  // ----- Contact -----
  if ($('#contact-list')) $('#contact-list').innerHTML = [
    ['Phone', `<a href="tel:${esc(contact.phone.replace(/[^+\d]/g, ''))}">${esc(contact.phone)}</a>`],
    ['Email', `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>`],
    ['Address', `<span>${esc(contact.address)}</span>`],
  ].map(([k, v]) => `<li><small>${k}</small>${v}</li>`).join('');

  // ----- Gallery: photos and clips from COZY.gallery. The home page shows the first three photos. -----
  const fig = p => `<figure><img src="${esc(p.src)}" width="${p.w}" height="${p.h}" loading="lazy" alt="${esc(p.alt)}"><figcaption>${esc(p.caption)}</figcaption></figure>`;
  if ($('#gallery-grid')) $('#gallery-grid').innerHTML = COZY.gallery.photos.map(fig).join('');
  if ($('#gallery-teaser')) $('#gallery-teaser').innerHTML = COZY.gallery.photos.slice(0, 3).map(fig).join('');
  if ($('#gallery-videos')) $('#gallery-videos').innerHTML = COZY.gallery.videos.map(v => `<figure><video controls muted playsinline preload="none" width="${v.w}" height="${v.h}" poster="${esc(v.poster)}"><source src="${esc(v.src)}" type="video/mp4">Your browser cannot play this video.</video><figcaption><b>${esc(v.title)}</b> ${esc(v.note)}</figcaption></figure>`).join('');

  // ----- hero headline types itself in (letters keep their final text; screen readers get the whole sentence) -----
  const h1 = $('#hero-title');
  if (h1 && !calm) {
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
})();
