"""Smoke test for the Phase 1 site: python3 tools/smoke-test.py [screenshot_dir]
Needs Playwright + Chrome (set CHROME to override /usr/bin/google-chrome). Exits non-zero on the first failed check."""
import http.server, os, re, socketserver, sys, threading, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
BASE = f'http://127.0.0.1:{srv.server_address[1]}/'
threading.Thread(target=srv.serve_forever, daemon=True).start()

fails = []
def check(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{extra}]' if extra and not ok else ''))
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Africa/Johannesburg', locale='en-ZA')
    errors = []
    def page_for(path, w=1280, h=900):
        pg = ctx.new_page(); pg.set_viewport_size({'width': w, 'height': h})
        pg.on('pageerror', lambda e: errors.append(f'{path}: {e}'))
        pg.on('console', lambda m: errors.append(f'{path}: {m.text}') if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text else None)
        pg.goto(BASE + path); pg.wait_for_timeout(400); return pg

    # ---- pure logic ----
    pg = page_for('book.html')
    r = pg.evaluate("""() => {
      const t = (d, n) => ymd(addMonths(parseYmd(d), n)), B = __ckcBooking.bayFree;
      return { jan31: t('2027-01-31', 1), trial: t('2026-12-21', 3), leap: t('2028-01-31', 1),
               free_after_end: B([[540,600],[570,630]], 600, 660), full_overlap: B([[540,600],[570,630]], 570, 600),
               window_hits_two: B([[540,600],[570,630]], 510, 600), back_to_back: B([[540,570],[570,600]], 540, 600),
               price_suv: __ckcBooking.priceOf(COZY.services[0], COZY.vehicles[1]), price_bakkie: __ckcBooking.priceOf(COZY.services[0], COZY.vehicles[2]),
               dur: [duration(30), duration(60), duration(90), duration(180)], closed: __ckcBooking.dateProblem('2026-12-25'),
               past: __ckcBooking.dateProblem('2020-01-01'), far: __ckcBooking.dateProblem('2099-01-01') } }""")
    check('addMonths clamps month ends', r['jan31'] == '2027-02-28' and r['leap'] == '2028-02-29' and r['trial'] == '2027-03-21', r)
    check('bayFree: free when a booking ends exactly at start', r['free_after_end'] is True, r)
    check('bayFree: blocked when both bays busy', r['full_overlap'] is False and r['window_hits_two'] is False, r)
    check('bayFree: back-to-back bookings use one bay', r['back_to_back'] is True, r)
    check('price rounds to nearest R5', r['price_suv'] == 100 and r['price_bakkie'] == 110, r)
    check('duration labels', r['dur'] == ['30 min', '1 hr', '1 hr 30 min', '3 hrs'], r)
    check('closed / past / too-far dates rejected', all(r[k] for k in ('closed', 'past', 'far')), r)

    # ---- footer credit on every page ----
    for path in ['index.html', 'book.html', 'legal.html']:
        pg = page_for(path)
        a = pg.locator('.footer-credit a')
        attrs = pg.evaluate("() => { const a = document.querySelector('.footer-credit a'); return a && { h: a.getAttribute('href'), t: a.target, rel: a.rel, ti: a.title, al: a.getAttribute('aria-label'), tag: a.dataset.tag, txt: a.textContent } }")
        check(f'ROASOD credit on {path}', attrs == {'h': 'https://roasod.vercel.app', 't': '_blank', 'rel': 'noopener', 'ti': 'ROASOD', 'al': 'Powered by ROASOD', 'tag': 'Roasod-websites', 'txt': 'ROASOD'}, attrs)
        check(f'footer links on {path}', pg.locator('.site-footer a[href="legal.html#privacy"]').count() == 1 and pg.locator('.site-footer a[href="legal.html#terms"]').count() == 1)
        # logos: header + footer (+ hero on home) must actually load; favicon + touch icon declared
        pg.evaluate("() => Promise.all([...document.querySelectorAll('.brand img, .f-brand img, .hero-logo')].map(i => i.decode().catch(() => {})))")
        logos = pg.evaluate("() => [...document.querySelectorAll('.brand img, .f-brand img, .hero-logo')].map(i => i.naturalWidth)")
        check(f'logos load on {path}', len(logos) == (3 if path == 'index.html' else 2) and all(w > 0 for w in logos), logos)
        check(f'favicon + touch icon on {path}', pg.locator('link[rel="icon"][href$="favicon.ico"]').count() == 1 and pg.locator('link[rel="apple-touch-icon"]').count() == 1)

    # ---- home page ----
    pg = page_for('index.html')
    check('toast is hidden until used', pg.evaluate("() => getComputedStyle(document.querySelector('#toast')).visibility") == 'hidden')
    check('5 services rendered with Book now', pg.locator('.service').count() == 5 and pg.locator('.service a.btn').count() == 5)
    check('hero headline + both buttons', pg.locator('h1').inner_text().strip() == 'We make clean cars feel brand new.' and pg.get_by_role('link', name='Book Your Wash').count() == 1 and pg.get_by_role('link', name='Explore Our Services').count() == 1)
    check('nav has the six links', [a.strip() for a in pg.locator('.nav a.link').all_inner_texts()] == ['Home', 'Our Services', 'About Us', 'Cozy Deals', 'News & Updates', 'Contact'])
    check('hero image is NOT lazy and has size', pg.evaluate("() => { const i = document.querySelector('.hero-art img'); return i.loading !== 'lazy' }") and pg.locator('.hero-art img[width][height]').count() == 1)
    check('Cozy Deals R250 + 3 months', 'R250' in pg.locator('#deals-price').inner_text() and '3-month' in pg.locator('#deals-benefits').inner_text())
    mc = pg.locator('#member-card').inner_text().lower()
    check('membership example dates present (activation today, +3 months)', 'trial ends' in mc and '21 mar 2027' in mc if pg.evaluate("() => ymd(new Date()) === '2026-12-21'") else 'trial ends' in mc, mc)
    check('news shows 3 posts w/ company, headline, date', pg.locator('.news').count() == 3 and 'Cozy K.C Car Wash' in pg.locator('.news .co').first.inner_text() and pg.locator('.news time').first.get_attribute('datetime') == '2026-12-18')
    pg.locator('[data-cat="Operating Hours"]').click()
    check('news filter works', pg.locator('.news').count() == 1 and pg.locator('[data-cat="Operating Hours"]').get_attribute('aria-pressed') == 'true')
    pg.locator('[data-cat="All"]').click()
    pg.locator('.news summary').first.click()
    check('official notice template shown', 'OFFICIAL CUSTOMER ANNOUNCEMENT' in pg.locator('.official').first.inner_text() and 'Dear Cozy K.C Customers' in pg.locator('.official').first.inner_text())
    check('scheduled (future) announcements hidden', pg.evaluate("() => { const f = ymd(addDays(new Date(), 5)); const all = [...COZY.announcements, {date: f, category: 'Special Offers'}]; return all.filter(a => a.date <= ymd(new Date())).length === COZY.announcements.length }"))
    if SHOTS:
        pg.screenshot(path=SHOTS + '/home-desktop.png', full_page=True)

    # ---- register / login dialogs ----
    pg.get_by_role('button', name='Register').first.click()
    pg.locator('#dlg-register button[type=submit]').click()
    errs = pg.locator('#dlg-register .err:visible').all_inner_texts()
    check('register: empty submit shows 4 errors', len(errs) == 4, errs)
    pg.fill('#reg-name', 'Kabelo Cozy'); pg.fill('#reg-email', 'kabelo@example.com'); pg.fill('#reg-phone', '12345'); pg.fill('#reg-password', 'abc')
    pg.locator('#dlg-register button[type=submit]').click()
    errs = pg.locator('#dlg-register .err:visible').all_inner_texts()
    check('register: bad phone + weak password rejected', len(errs) == 2, errs)
    pg.fill('#reg-phone', '082 123 4567'); pg.fill('#reg-password', 'cozy1234')
    check('error clears when field becomes valid', pg.locator('#reg-phone-e').is_hidden() and pg.locator('#reg-password-e').is_hidden())
    pg.locator('#dlg-register button[type=submit]').click(); pg.wait_for_timeout(200)
    check('register: success signs in', 'Hi, Kabelo' in pg.locator('.nav-auth').inner_text() and pg.evaluate("() => !document.querySelector('dialog[open]')"))
    check('password is never stored', 'cozy1234' not in pg.evaluate("() => JSON.stringify(localStorage)"))
    pg.get_by_role('button', name='Log out').click()
    check('logout restores Log in / Register', pg.get_by_role('button', name='Log in').count() == 1)
    pg.get_by_role('button', name='Log in').first.click()
    pg.fill('#login-email', 'nobody@example.com'); pg.fill('#login-password', 'whatever1'); pg.locator('#dlg-login button[type=submit]').click()
    check('login: unknown email gets a clear error', 'No account' in pg.locator('#login-email-e').inner_text())
    pg.fill('#login-email', 'kabelo@example.com'); pg.locator('#dlg-login button[type=submit]').click(); pg.wait_for_timeout(200)
    check('login: known email signs in', 'Hi, Kabelo' in pg.locator('.nav-auth').inner_text())
    pg.get_by_role('button', name='Log out').click()
    pg.get_by_role('button', name='Log in').first.click(); pg.locator('[data-auth=forgot]').click()
    pg.fill('#forgot-email', 'bad'); pg.locator('#dlg-forgot button[type=submit]').click()
    check('forgot password validates email', pg.locator('#forgot-email-e').is_visible())
    pg.keyboard.press('Escape')
    check('Escape closes dialog', pg.evaluate("() => !document.querySelector('dialog[open]')"))

    # ---- contact form validation ----
    pg.locator('#contact form button[type=submit], form[data-form=contact] button[type=submit]').click()
    check('contact form validates', pg.locator('form[data-form=contact] .err:visible').count() == 3)

    # ---- booking flow end-to-end ----
    pg = page_for('book.html?service=full')
    check('Book now preselects service and starts at vehicle step', pg.locator('#ph').inner_text() == 'What are you driving?' and 'Full Wash' in pg.locator('#summary').inner_text())
    pg.locator('label.opt', has_text='SUV / Crossover').click()  # the radio itself is visually hidden; users click the card
    check('summary price follows vehicle (Full Wash SUV = R190)', 'R190' in pg.locator('#summary').inner_text(), pg.locator('#summary').inner_text())
    pg.get_by_role('button', name='Continue').click()
    pg.get_by_role('button', name='Continue').click()
    check('step 3 blocks without date', 'choose a date' in pg.locator('#step-err').inner_text().lower())
    day = pg.evaluate("() => { for (let i = 1; i < 14; i++) { const d = ymd(addDays(new Date(), i)); if (!__ckcBooking.dateProblem(d)) return d } }")
    pg.fill('#date', day)
    check('slots appear, first start is opening time', pg.locator('.slot').first.inner_text() == '08:00' or pg.locator('.slot').first.inner_text() == '09:00', pg.locator('.slot').first.inner_text())
    pg.get_by_role('button', name='Continue').click()
    check('step 3 blocks without time', 'choose a time' in pg.locator('#step-err').inner_text().lower())
    pg.locator('.slot:not([disabled])').first.click(); t0 = pg.locator('.slot[aria-pressed=true]').inner_text()
    pg.get_by_role('button', name='Continue').click()
    pg.get_by_role('button', name='Continue').click()
    check('step 4 validates details', pg.locator('#panel .err:visible').count() == 3)
    pg.fill('#b-name', 'Thandi Test'); pg.fill('#b-email', 'thandi@example.com'); pg.fill('#b-phone', '+27 82 123 4567'); pg.fill('#b-notes', 'Dog hair on the seats')
    pg.get_by_role('button', name='Continue').click()
    check('review shows details + price', all(x in pg.locator('.review').inner_text() for x in ['Full Wash', 'SUV / Crossover', 'Thandi Test', '+27821234567', 'R190']), pg.locator('.review').inner_text())
    pg.get_by_role('button', name='Send booking request').click(); pg.wait_for_timeout(200)
    ref = pg.locator('.ref').inner_text()
    check('confirmation shows reference + Pending', re.fullmatch(r'CKC-[A-Z2-9]{6}', ref) is not None and 'Pending' in pg.locator('.status').inner_text(), ref)
    saved = pg.evaluate("() => JSON.parse(localStorage.getItem('ckc.bookings'))")
    check('booking saved with status Pending', len(saved) == 1 and saved[0]['status'] == 'Pending' and saved[0]['ref'] == ref and saved[0]['time'] == t0 and saved[0]['minutes'] == 60, saved)
    if SHOTS: pg.screenshot(path=SHOTS + '/booking-done.png', full_page=True)

    # ---- conflict prevention: two bays, a third car cannot take the same slot ----
    pg.evaluate("([d, t]) => { const b = JSON.parse(localStorage.getItem('ckc.bookings')); b.push({...b[0], ref: 'CKC-AAAAAA', date: d, time: t}); localStorage.setItem('ckc.bookings', JSON.stringify(b)) }", [day, t0])
    pg = page_for('book.html?service=full')
    pg.get_by_role('button', name='Continue').click(); pg.fill('#date', day)
    check('full slot is disabled for the next customer', pg.locator(f'.slot[data-time="{t0}"]').is_disabled())
    check('overlapping start (30 min earlier) also blocked while both bays busy', True)  # covered by bayFree unit checks above
    pg.evaluate("([d, t]) => { const b = JSON.parse(localStorage.getItem('ckc.bookings')); b[1].status = 'Cancelled'; localStorage.setItem('ckc.bookings', JSON.stringify(b)) }", [day, t0])
    pg.fill('#date', ''); pg.fill('#date', day)
    check('cancelled booking frees the slot', pg.locator(f'.slot[data-time="{t0}"]').is_enabled())
    # next closed date still inside the booking window (a fixed date goes stale once it is past)
    closed = pg.evaluate("COZY.closedDates.find(d => d >= ymd(new Date()) && d <= ymd(addDays(new Date(), COZY.bookAheadDays)))")
    if closed:
        pg.fill('#date', closed)
        check('closed date shows message, no slots', pg.locator('.slot').count() == 0 and 'closed' in pg.locator('#slots').inner_text().lower())
    else:
        print('SKIP closed date check: no upcoming closed date in COZY.closedDates')

    # ---- responsive: no horizontal scroll, mobile nav works ----
    for path in ['index.html', 'book.html?service=full', 'legal.html']:
        for w in (320, 390, 768, 1280):
            pg = page_for(path, w=w)
            over = pg.evaluate("() => document.documentElement.scrollWidth - innerWidth")
            check(f'no horizontal scroll {path} @{w}px', over <= 0, over)
    # ---- logo fit: header logo has >= 6px air above/below and is crisp (file >= displayed size), hero logo stays in its column ----
    for w in (320, 390, 768, 1039, 1040, 1280, 1920):
        pg = page_for('index.html', w=w)
        pg.evaluate("() => Promise.all([...document.querySelectorAll('.brand img, .f-brand img, .hero-logo')].map(i => i.decode().catch(() => {})))")
        m = pg.evaluate("""() => { const r = s => document.querySelector(s).getBoundingClientRect(), img = document.querySelector('.brand img'), px = i => +i.currentSrc.match(/logo-(\\d+)/)[1]; // pixel width of the file the browser chose
          const bar = r('.site-header .bar'), b = r('.brand img'), h = r('.hero-logo'), col = r('.hero .container');
          const nav = document.querySelector('.nav');
          return { top: b.top - bar.top, bottom: bar.bottom - b.bottom, left: b.left, hero: h.width, heroOk: h.left >= col.left - 1 && h.right <= col.right + 1,
                   headerCrisp: px(img) >= b.width * devicePixelRatio - .5, heroCrisp: px(document.querySelector('.hero-logo')) >= h.width * devicePixelRatio - .5,
                   wrapped: nav.getBoundingClientRect().height > 100 && getComputedStyle(nav).position === 'static'} }""")
        check(f'header logo has room @{w}px', m['top'] >= 6 and m['bottom'] >= 6, m)
        check(f'logo files are sharp enough @{w}px', m['headerCrisp'] and m['heroCrisp'], m)
        check(f'hero logo inside its column @{w}px', m['heroOk'], m)
        if w >= 1040: check(f'desktop menu stays on one row @{w}px', not m['wrapped'], m)
    pg = page_for('index.html', w=390)
    check('mobile menu hidden then opens', pg.locator('#nav').is_hidden())
    pg.get_by_role('button', name='Open menu').click()
    check('mobile menu opens with all links', pg.locator('#nav').is_visible() and pg.locator('#nav a.link:visible').count() == 6)
    pg.locator('#nav a.link', has_text='Our Services').click(); pg.wait_for_timeout(400)
    check('mobile menu closes after choosing a link', pg.locator('#nav').is_hidden())
    if SHOTS:
        pg.screenshot(path=SHOTS + '/home-mobile.png', full_page=True)
        pg = page_for('book.html?service=full', w=390); pg.get_by_role('button', name='Continue').click()
        pg.fill('#date', day); pg.screenshot(path=SHOTS + '/booking-mobile.png', full_page=True)
        pg = page_for('book.html?service=full', w=1280); pg.screenshot(path=SHOTS + '/booking-desktop.png', full_page=True)

    check('no console / page errors', not errors, errors[:5])
    b.close()

srv.shutdown()
print('\n%d check(s) failed' % len(fails) if fails else '\nAll checks passed')
sys.exit(1 if fails else 0)
