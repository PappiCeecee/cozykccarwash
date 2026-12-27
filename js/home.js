/* Cozy K.C Car Wash — home page: renders services, Cozy Deals, news, hours and contact from js/data.js. */
(() => {
  const { services, deals, announcements, categories, hoursText, contact } = COZY;

  $('#service-grid').innerHTML = services.map(s => `
    <article class="card service">
      <img src="${esc(s.img)}" width="400" height="260" loading="lazy" alt="">
      ${s.badge ? `<span class="badge">${esc(s.badge)}</span>` : ''}
      <div class="card-body">
        <h3>${esc(s.name)}</h3>
        <p class="meta"><span class="price">From ${money(s.price)}</span><span class="chip">About ${duration(s.minutes)}</span></p>
        <p>${esc(s.blurb)}</p>
        <a class="btn btn-dark" href="book.html?service=${encodeURIComponent(s.id)}">Book now<span class="sr"> ${esc(s.name)}</span></a>
      </div>
    </article>`).join('');

  $('#hours').insertAdjacentHTML('beforeend', hoursText.map(([d, h]) => `<tr><td>${esc(d)}</td><td>${esc(h)}</td></tr>`).join(''));

  // ----- Cozy Deals: the example card shows the dates a member joining today would get -----
  const start = new Date(), end = addMonths(start, deals.trialMonths);
  const qualifying = deals.qualifying.map(id => services.find(s => s.id === id)?.name).filter(Boolean).join(', ');
  $('#deals-price').innerHTML = `${money(deals.price)} <small>once-off, no monthly fees</small>`;
  $('#deals-benefits').innerHTML = [
    `${deals.trialMonths}-month free-wash trial`,
    `${deals.freeWashes} free ${qualifying} washes included`,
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
  const today = ymd(new Date());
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
})();
