// Offline checks for everything that has no server: forms, booking requests, honeypot, errors, dark mode, footer, clean-up.
// Runs the real pages in jsdom with a mocked fetch (nothing touches the network):  npm test
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { closeAll, PAGES, ROOT, NOW, OK, REJECT, read, load, wait, until, type, body, $, $$ } from './harness.mjs';

const fillContact = (w, v = {}) => {
  type(w, $(w, '#c-name'), v.name ?? 'Jane Doe'); type(w, $(w, '#c-email'), v.email ?? 'jane@example.com'); type(w, $(w, '#c-message'), v.message ?? 'Do you wash bakkies?');
};

// ---------- clean-up and footer ----------
test('no Supabase, /api route or admin page is left anywhere in the repo', () => {
  const skip = new Set(['node_modules', '.git', 'package-lock.json', 'forms.test.mjs']), hits = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js|mjs|css|md|json|py|webmanifest|svg|txt)$/.test(e.name) && /supabase|(?<![:/])\/api\b|admin\.html/i.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(ROOT, p));
    }
  })(ROOT);
  assert.deepEqual(hits, []);
});

test('the ROASOD-websites credit is exactly as specified, on every page, with the year filled in by script', async () => {
  assert.ok(read('js/site.js').includes('<p><a href="https://roasod.vercel.app/websites/">&copy; <span id="copyright-year">2026</span> ROASOD-websites.</a></p>'));
  for (const f of PAGES) {
    const { w } = await load(f);
    const a = $(w, '.f-bottom p a');
    assert.equal(a.href, 'https://roasod.vercel.app/websites/', f);
    assert.equal(a.textContent, '© 2026 ROASOD-websites.', f);
    assert.equal($(w, '#copyright-year').textContent, '2026');
    assert.match($(w, '.f-note').textContent, /Cozy K\.C Car Wash\..*estimates.*not confirmed/);
  }
});

test('the theme script sits in <head> before the stylesheet on every page (no flash)', () => {
  for (const f of PAGES) {
    const s = read(f);
    assert.ok(s.indexOf("localStorage.getItem('ckc_theme')") > 0 && s.indexOf("localStorage.getItem('ckc_theme')") < s.indexOf('<link rel="stylesheet" href="css/styles.css">'), f);
    assert.ok(s.indexOf('<script src="config.js">') < s.indexOf('<script src="js/site.js">') || !s.includes('config.js'), f);
  }
});

// ---------- dates ----------
test('"today" is South African time whatever the host time zone is', async () => {
  const { ev } = await load('book.html');
  assert.equal(ev("COZY.today(new Date('2026-12-30T21:59:00Z'))"), '2026-12-30');
  assert.equal(ev("COZY.today(new Date('2026-12-30T22:00:00Z'))"), '2026-12-31'); // midnight in Johannesburg
});

test('booking days: the next 15 open days from tomorrow, closed dates and closed weekdays never offered', async () => {
  const { ev } = await load('book.html');
  const days = JSON.parse(ev('JSON.stringify(COZY.bookingDays())'));
  assert.equal(days.length, 15);
  assert.equal(days[0], '2026-12-31'); // tomorrow
  assert.deepEqual(days, [...new Set(days)].sort());
  assert.ok(!days.includes('2027-01-01'), 'a closed date is skipped');
  assert.ok(days.includes('2027-01-02'), 'Saturday is open in the default hours');
  // a business that is closed at weekends: no Saturday or Sunday is ever offered
  const wk = JSON.parse(ev('COZY.hours[0] = null; COZY.hours[6] = null; JSON.stringify(COZY.bookingDays())'));
  assert.equal(wk.length, 15);
  assert.ok(wk.every(d => ![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())));
  // before opening day the window starts on opening day
  assert.equal(ev("COZY.opensOn = '2027-03-01'; COZY.bookingDays()[0]"), '2027-03-01');
});

// ---------- contact form ----------
test('message form: every validation message, and nothing is sent', async () => {
  const { w, calls } = await load('contact.html');
  const f = $(w, '[data-form=contact]');
  f.requestSubmit(); await wait(20);
  assert.equal($(w, '#c-name-e').textContent, 'Please enter your full name.');
  assert.equal($(w, '#c-email-e').textContent, 'Please enter a valid email address.');
  assert.equal($(w, '#c-message-e').textContent, 'Please write a message.');
  type(w, $(w, '#c-name'), 'J'); $(w, '#c-name').dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
  assert.equal($(w, '#c-name-e').textContent, 'Please enter your full name.', 'one character is too short');
  fillContact(w, { email: 'not-an-email', message: 'x'.repeat(2001) });
  f.requestSubmit(); await wait(20);
  assert.equal($(w, '#c-email-e').textContent, 'Please enter a valid email address.');
  assert.equal($(w, '#c-message-e').textContent, 'Please keep this under 2000 characters.');
  assert.equal($$(w, '#c-message').length && $(w, '#c-message').maxLength, 2000);
  assert.equal(calls.length, 0);
});

test('message form: sends the exact JSON to Web3Forms and shows the same reference', async () => {
  const { w, calls } = await load('contact.html');
  fillContact(w);
  $(w, '[data-form=contact]').requestSubmit();
  await until(() => $(w, '.form-done'), 'success screen');
  assert.equal(calls.length, 1);
  const [url, opts] = calls[0], b = body(calls[0]);
  assert.equal(url, 'https://api.web3forms.com/submit');
  assert.equal(opts.method, 'POST'); assert.equal(opts.headers['Content-Type'], 'application/json');
  assert.match(b.Reference, /^CKC-\d{5}$/);
  assert.deepEqual(b, { access_key: 'test-key', subject: `Message ${b.Reference}: Jane Doe`, from_name: 'Cozy K.C Car Wash website', replyto: 'jane@example.com',
    Reference: b.Reference, Type: 'Message', Name: 'Jane Doe', Email: 'jane@example.com', Message: 'Do you wash bakkies?' });
  assert.deepEqual(Object.keys(b).slice(0, 4), ['access_key', 'subject', 'from_name', 'replyto']);
  assert.equal($(w, '.form-done .ref').textContent, b.Reference, 'the screen and the email show the same reference');
  assert.match($(w, '.form-done [data-t=text]').textContent, /Thanks, Jane\./);
  assert.equal($(w, '[data-form=contact]').hidden, true);
});

test('message form: a visitor-typed name is shown as text, never as markup', async () => {
  const { w } = await load('contact.html');
  fillContact(w, { name: '<img src=x onerror=alert(1)> Bob' });
  $(w, '[data-form=contact]').requestSubmit();
  await until(() => $(w, '.form-done'));
  assert.equal($$(w, '.form-done img').length, 0);
  assert.match($(w, '.form-done [data-t=text]').textContent, /Thanks, <img\./); // the markup characters arrive as plain text
});

test('honeypot: a filled hidden "website" field looks like success but sends nothing', async () => {
  const { w, calls } = await load('contact.html');
  fillContact(w); type(w, $(w, '[name=website]'), 'http://spam.example');
  $(w, '[data-form=contact]').requestSubmit();
  await until(() => $(w, '.form-done'));
  assert.equal(calls.length, 0);
  assert.match($(w, '.form-done .ref').textContent, /^CKC-\d{5}$/);
});

test('key not set: friendly "being set up" message with the phone number, nothing sent', async () => {
  const { w, calls } = await load('contact.html', { key: '' });
  fillContact(w);
  $(w, '[data-form=contact]').requestSubmit();
  await until(() => !$(w, '.form-err').hidden);
  assert.match($(w, '.form-err').textContent, /^Online forms are being set up\. Please call us on \+27 84 693 0400/);
  assert.equal(calls.length, 0);
  assert.equal($(w, '#c-name').value, 'Jane Doe');
});

for (const [label, impl] of [['network failure', () => Promise.reject(new TypeError('Failed to fetch'))], ['Web3Forms rejection', REJECT]]) {
  test(`${label}: friendly message with the phone number, the form stays filled, the button works again`, async () => {
    const { w, calls } = await load('contact.html', { fetchImpl: impl });
    fillContact(w);
    const btn = $(w, '[data-form=contact] [type=submit]');
    $(w, '[data-form=contact]').requestSubmit();
    await until(() => !$(w, '.form-err').hidden);
    assert.match($(w, '.form-err').textContent, /We couldn't send that just now\. Please try again, or call us on \+27 84 693 0400/);
    await wait(250);
    assert.equal(btn.hasAttribute('aria-busy'), false); assert.equal(btn.textContent, 'Send message');
    assert.equal($(w, '#c-message').value, 'Do you wash bakkies?');
    // a retry reuses the same reference so a double send is recognisable
    $(w, '[data-form=contact]').requestSubmit(); await until(() => calls.length === 2);
    assert.equal(body(calls[0]).Reference, body(calls[1]).Reference);
  });
}

test('a request that never answers is given up after the timeout', async () => {
  const hang = (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted'))));
  const { w } = await load('contact.html', { fetchImpl: hang });
  w.CKC_FORM.timeout = 40; fillContact(w);
  $(w, '[data-form=contact]').requestSubmit();
  await until(() => !$(w, '.form-err').hidden, 'timeout message');
  assert.match($(w, '.form-err').textContent, /call us on/);
});

// ---------- Cozy Deals request ----------
test('Cozy Deals request opens from the page, validates the phone and emails the business', async () => {
  const { w, calls } = await load('deals.html');
  $(w, '[data-open=deals]').click();
  assert.ok($(w, '#dlg-deals').hasAttribute('open'));
  const f = $(w, '[data-form=deals]');
  type(w, $(w, '#d-name'), 'Sam Khumalo'); type(w, $(w, '#d-email'), 'sam@example.com'); type(w, $(w, '#d-phone'), 'abc');
  f.requestSubmit(); await wait(20);
  assert.equal($(w, '#d-phone-e').textContent, 'Enter a valid phone number, e.g. 082 123 4567.');
  assert.equal(calls.length, 0);
  type(w, $(w, '#d-phone'), '+27 (82) 123-4567');
  f.requestSubmit(); await until(() => $(w, '#dlg-deals .form-done'));
  const b = body(calls[0]);
  assert.equal(b.Type, 'Cozy Deals request'); assert.equal(b.Phone, '+27 (82) 123-4567'); assert.equal(b.replyto, 'sam@example.com');
  assert.match(b.Service, /Cozy Deals membership \(R250 once-off\)/);
  assert.equal(b.subject, `Cozy Deals request ${b.Reference}: Sam Khumalo`);
  assert.ok(!('Message' in b), 'blank optional fields are dropped');
});

// ---------- booking request ----------
async function bookThrough(o = {}) {
  const page = await load('book.html', { query: '?service=full&vehicle=sedan', ...o });
  const { w } = page;
  const days = $$(w, '[data-day]');
  days[o.day ?? 0].click(); $$(w, '[data-time]')[o.time ?? 1].click();
  $(w, '#book-form').requestSubmit(); await until(() => $(w, '#b-name'), 'details step');
  type(w, $(w, '#b-name'), o.name ?? 'Thandi Nkosi'); type(w, $(w, '#b-email'), 'thandi@example.com'); type(w, $(w, '#b-phone'), '082 123 4567'); type(w, $(w, '#b-notes'), o.notes ?? 'Dog hair on the back seat');
  if (o.hp) type(w, $(w, '[name=website]'), o.hp);
  $(w, '#book-form').requestSubmit(); await until(() => $(w, '.review'), 'review step');
  return page;
}

test('booking: day and time are required, with the exact messages', async () => {
  const { w } = await load('book.html', { query: '?service=full&vehicle=sedan' });
  $(w, '#book-form').requestSubmit(); await wait(20);
  assert.equal($(w, '#step-err').textContent, 'Please choose a day.');
  $$(w, '[data-day]')[0].click(); $(w, '#book-form').requestSubmit(); await wait(20);
  assert.equal($(w, '#step-err').textContent, 'Please choose a time.');
  $$(w, '[data-time]')[0].click(); $(w, '#book-form').requestSubmit(); await until(() => $(w, '#b-name'));
  $(w, '#book-form').requestSubmit(); await wait(20);
  assert.equal($(w, '#b-name-e').textContent, 'Please enter your full name.');
  assert.equal($(w, '#b-phone-e').textContent, 'Enter a valid phone number, e.g. 082 123 4567.');
});

test('booking: only the next 15 open days are offered, never a closed one; times are hourly and end before closing', async () => {
  const { w, ev } = await load('book.html', { query: '?service=detailing&vehicle=sedan' });
  const offered = $$(w, '[data-day]').map(b => b.dataset.day);
  assert.deepEqual(offered, JSON.parse(ev('JSON.stringify(COZY.bookingDays())')));
  assert.equal(offered.length, 15);
  assert.ok(!offered.includes('2027-01-01'));
  $$(w, '[data-day]')[0].click(); // Thursday 31 Dec: 08:00-17:00, a 3 hour detail must finish by 17:00
  assert.deepEqual($$(w, '[data-time]').map(b => b.dataset.time), ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00']);
});

test('booking: sends the exact fields, the success screen promises a confirmation call not a reserved slot, and the references match', async () => {
  const { w, calls, ev } = await bookThrough();
  $(w, '#book-form').requestSubmit();
  await until(() => $(w, '.done .ref'), 'success screen');
  assert.equal(calls.length, 1);
  const b = body(calls[0]), day = $$(w, '.review dd')[2].textContent;
  assert.deepEqual(Object.keys(b), ['access_key', 'subject', 'from_name', 'replyto', 'Reference', 'Type', 'Name', 'Phone', 'Email', 'Service', 'Vehicle', 'Preferred date', 'Preferred time', 'Estimated price', 'Message']);
  assert.equal(b.Type, 'Booking request'); assert.equal(b.subject, `Booking request ${b.Reference}: Thandi Nkosi`);
  assert.equal(b.replyto, 'thandi@example.com'); assert.equal(b.Phone, '082 123 4567'); assert.equal(b.Service, 'Full Wash'); assert.equal(b.Vehicle, 'Hatchback / Sedan');
  assert.equal(b['Preferred date'], ev("fmtDate('2026-12-31')")); assert.equal(b['Preferred time'], '09:00'); assert.equal(b['Estimated price'], 'R150'); assert.equal(b.Message, 'Dog hair on the back seat');
  assert.equal($(w, '.done .ref').textContent, b.Reference);
  const text = $(w, '.done').textContent;
  assert.match(text, /received your request and will contact you to confirm the time/);
  assert.match(text, /not reserved until we confirm/);
  assert.doesNotMatch(text, /booking is confirmed|slot is reserved|you are booked/i);
  assert.ok(day.length > 0);
});

test('booking: what the visitor typed is rendered as text, never as HTML', async () => {
  const { w } = await bookThrough({ name: '<b id=pwn>Eve</b><img src=x>', notes: '<script>window.hacked=1</script>' });
  assert.equal($$(w, '#book-root #pwn, #book-root img, #book-root script').length, 0);
  assert.equal(w.hacked, undefined);
  assert.ok($(w, '[data-t=name]').textContent.includes('<b id=pwn>'));
});

test('booking: honeypot sends nothing but shows the normal success screen', async () => {
  const { w, calls } = await bookThrough({ hp: 'http://spam.example' });
  $(w, '#book-form').requestSubmit(); await until(() => $(w, '.done .ref'));
  assert.equal(calls.length, 0);
  assert.match($(w, '.done .ref').textContent, /^CKC-\d{5}$/);
});

test('booking: key not set, offline and rejected all keep the request filled and usable', async () => {
  for (const [opts, re] of [[{ key: '' }, /^Online forms are being set up\. Please call us on \+27 84 693 0400/], [{ fetchImpl: () => Promise.reject(new Error('offline')) }, /call us on \+27 84 693 0400/], [{ fetchImpl: REJECT }, /call us on \+27 84 693 0400/]]) {
    const { w, calls } = await bookThrough(opts);
    const btn = $(w, '[type=submit]');
    $(w, '#book-form').requestSubmit();
    await until(() => !$(w, '#step-err').hidden, 'error message');
    assert.match($(w, '#step-err').textContent, re);
    assert.ok(!$(w, '.done .ref'), 'still on the review step');
    await wait(250); assert.equal(btn.hasAttribute('aria-busy'), false); assert.equal(btn.textContent, 'Send booking request');
    if (!opts.key && opts.key !== '') assert.equal(calls.length, 1);
  }
});

test('Cozy Wednesday: the first one is Wednesday 6 January 2027, offered for booking, and the saving comes off the estimate', async () => {
  const { ev } = await load('book.html');
  assert.equal(ev('COZY.wednesday.dates[0][0]'), '2027-01-06');
  assert.ok(ev('COZY.wednesday.dates.every(([d]) => new Date(d + "T12:00:00Z").getUTCDay() === 3)'), 'every Cozy Wednesday is a Wednesday');
  assert.ok(ev("COZY.bookingDays().includes('2027-01-06')"));
  assert.equal(ev("__ckcBooking.priceOf(COZY.services[0], COZY.vehicles[0], '2027-01-06')"), 55);
  assert.equal(ev("__ckcBooking.priceOf(COZY.services[0], COZY.vehicles[0], '2027-09-01')"), 55);
  assert.equal(ev("__ckcBooking.priceOf(COZY.services[0], COZY.vehicles[0], '2027-09-02')"), 80);
});

// ---------- Calendly + phone bar ----------
test('Calendly stays hidden until the owner sets a link; then it loads only on request, in the page theme', async () => {
  assert.equal($$((await load('book.html')).w, '[data-cal]').length, 0);
  const { w } = await load('book.html', { patch: "\nCOZY.calendly.url = 'https://calendly.com/cozy/wash';" });
  assert.equal($$(w, '#cal-frame iframe').length, 0);
  $(w, '[data-cal]').click();
  const src = $(w, '#cal-frame iframe').src;
  assert.ok(src.startsWith('https://calendly.com/cozy/wash?embed_type=Inline&embed_domain=localhost'), src);
  assert.match(src, /background_color=ffffff/);
});

test('phone bar: Call always, WhatsApp when a number is set, Book now hidden on the booking page', async () => {
  const home = await load('index.html');
  assert.match($(home.w, '.m-bar a[href^="tel:"]').href, /^tel:\+27846930400$/);
  assert.equal($(home.w, '.m-bar a[href*="wa.me"]').href, 'https://wa.me/27846930400');
  const none = await load('index.html', { patch: "\nCOZY.contact.whatsapp = '';" });
  assert.equal($$(none.w, '.m-bar a[href*="wa.me"]').length, 0);
  assert.equal($(home.w, '.m-bar a.primary').getAttribute('href'), 'book.html');
  const wa = await load('book.html', { patch: "\nCOZY.contact.whatsapp = '27821234567';" });
  assert.equal($(wa.w, '.m-bar a[href*="wa.me"]').href, 'https://wa.me/27821234567');
  assert.equal($$(wa.w, '.m-bar a.primary').length, 0);
});

// ---------- dark mode ----------
test('dark mode: toggles, relabels, saves, updates theme-color, and is restored on the next visit', async () => {
  const { w } = await load('index.html');
  const btn = $(w, '.theme-toggle'), meta = $(w, 'meta[name=theme-color]');
  assert.equal(w.document.documentElement.dataset.theme, undefined, 'light by default');
  assert.equal(btn.getAttribute('aria-label'), 'Switch to night mode');
  btn.click();
  assert.equal(w.document.documentElement.dataset.theme, 'dark');
  assert.equal(btn.getAttribute('aria-label'), 'Switch to day mode');
  assert.equal(w.localStorage.getItem('ckc_theme'), 'dark');
  assert.equal(meta.content, '#0A1626');
  btn.click();
  assert.equal(w.document.documentElement.dataset.theme, 'light'); assert.equal(w.localStorage.getItem('ckc_theme'), 'light'); assert.equal(meta.content, '#F8FAFC');
  // next visit
  for (const f of PAGES) {
    const again = await load(f, { setup: x => x.localStorage.setItem('ckc_theme', 'dark') });
    assert.equal(again.w.document.documentElement.dataset.theme, 'dark', f);
    assert.equal($(again.w, '.theme-toggle').getAttribute('aria-label'), 'Switch to day mode', f);
    assert.equal($(again.w, 'meta[name=theme-color]').content, '#0A1626', f);
  }
});

test('dark mode still works when the browser blocks storage', async () => {
  const { w, errors } = await load('about.html', { setup: x => Object.defineProperty(x, 'localStorage', { get() { throw new Error('blocked'); } }) });
  $(w, '.theme-toggle').click();
  assert.equal(w.document.documentElement.dataset.theme, 'dark');
  assert.deepEqual(errors, []);
});

test('pages load without script errors', async () => {
  for (const f of PAGES) assert.deepEqual((await load(f)).errors, [], f);
});

// ---------- the multi-page site ----------
test('every menu, footer and search link leads to a real page and a real anchor, and the current page is marked', async () => {
  const seen = new Map();
  for (const f of PAGES.filter(x => x !== 'verify.html' && x !== 'book.html' && x !== 'legal.html')) {
    const { w } = await load(f);
    const links = [...$$(w, '.nav a.link, .f-cols a, .f-bottom a, .brand, .hero a, .cta-band a, .svc-mini a')].map(a => a.getAttribute('href'));
    for (const h of links) if (!/^(https?:|tel:|mailto:)/.test(h)) seen.set(h, f);
    const here = $$(w, '.nav a.link[aria-current]').map(a => a.getAttribute('href'));
    assert.deepEqual(here, f === 'news.html' ? [] : [f], `${f} marks itself in the menu (News is reached from the footer)`);
  }
  for (const [h] of seen) {
    const [file, hash] = h.split('#'), page = file.split('?')[0];
    assert.ok(fs.existsSync(path.join(ROOT, page)), `${h} has a page`);
    if (hash) assert.ok((await load(page)).w.document.getElementById(hash), `${h} has its anchor`);
  }
  assert.ok(!PAGES.some(f => /index\.html#/.test(read(f))) && !/index\.html#/.test(read('js/site.js') + read('js/fx.js') + read('js/booking.js')), 'no links into the old single page');
});

test('search finds pages and news, and every result opens a real page and anchor', async () => {
  const { w } = await load('about.html');
  const q = $(w, '.search input');
  for (const term of ['gallery', 'wednesday', 'deals', 'hours', 'contact', 'introducing', 'exterior']) {
    q.value = term; q.dispatchEvent(new w.Event('input', { bubbles: true }));
    const hrefs = $$(w, '.search .results a').map(a => a.getAttribute('href'));
    assert.ok(hrefs.length, term);
    for (const h of hrefs) {
      const [file, hash] = h.split('#'), page = file.split('?')[0];
      assert.ok(fs.existsSync(path.join(ROOT, page)), h);
      if (hash) assert.ok((await load(page)).w.document.getElementById(hash), h);
    }
  }
});

test('no pictures of cars are drawn on the site: no illustrations, no service or hero art files', async () => {
  const img = fs.readdirSync(path.join(ROOT, 'assets/img'));
  assert.deepEqual(img.filter(f => /\.svg$/.test(f)), []);
  assert.ok(!/img:\s*'assets/.test(read('js/data.js')));
  const { w } = await load('services.html');
  assert.equal($$(w, '.service img').length, 0);
  assert.equal($$(w, '.service').length, 5);
  const home = await load('index.html');
  assert.match($(home.w, '.hero-photo').getAttribute('src'), /hero\.jpg$/);
});

test('gallery: every picture and clip exists, has a description, and clips are silent and load only on request', async () => {
  const { w } = await load('gallery.html');
  const { photos, videos } = w.eval('COZY.gallery');
  assert.equal($$(w, '#gallery-grid figure').length, photos.length);
  for (const p of photos) { assert.ok(fs.existsSync(path.join(ROOT, p.src)), p.src); assert.ok(p.alt.length > 15 && p.caption, p.src); }
  const vids = $$(w, '#gallery-videos video');
  assert.equal(vids.length, videos.length);
  for (const [i, v] of videos.entries()) {
    assert.ok(fs.existsSync(path.join(ROOT, v.src)) && fs.existsSync(path.join(ROOT, v.poster)));
    assert.ok(vids[i].hasAttribute('muted') && vids[i].hasAttribute('controls') && vids[i].getAttribute('preload') === 'none' && vids[i].hasAttribute('playsinline'));
    assert.ok(fs.statSync(path.join(ROOT, v.src)).size < 8e6, 'clip is small enough for a phone');
    assert.ok(!fs.readFileSync(path.join(ROOT, v.src)).includes('soun'), 'the clip has no sound track (the original recording had voices)');
  }
  assert.equal($$((await load('index.html')).w, '#gallery-teaser figure').length, 3);
});

test('before opening day every page except booking, terms and verification sends visitors to the booking page', () => {
  for (const f of PAGES) {
    const gated = read(f).includes("if (!COZY.isOpen()) location.replace('book.html')");
    assert.equal(gated, !['book.html', 'legal.html', 'verify.html'].includes(f), f);
  }
});

test('news: each article has an anchor, the filter works, and Cozy Deals dates show on its page', async () => {
  const { w } = await load('news.html');
  const arts = $$(w, '#news-list article');
  assert.ok(arts.length >= 3 && arts.every(a => /^n-\d+$/.test(a.id)));
  $(w, '[data-cat="Operating Hours"]').click();
  assert.ok($$(w, '#news-list article').length < arts.length);
  const d = await load('deals.html');
  assert.match($(d.w, '#member-card').textContent, /Trial ends/);
});

after(closeAll);
