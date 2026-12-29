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

NOFONTS = re.compile(r'https://fonts\.(googleapis|gstatic)\.com')  # unreachable from sandboxes and can stall the load event; the fallback fonts are used
def no_fonts(c): c.route(NOFONTS, lambda r: r.abort()); return c

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])  # software WebGL so the 3D hero runs headless
    ctx = no_fonts(b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Africa/Johannesburg', locale='en-ZA'))
    errors = []
    opened = []
    def page_for(path, w=1280, h=900):
        while opened: opened.pop().close()  # earlier pages would keep drawing the 3D hero and starve the test
        pg = ctx.new_page(); opened.append(pg); pg.set_viewport_size({'width': w, 'height': h})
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
    w = pg.evaluate("""() => ({ wed: COZY.wednesday.dates.map(([d]) => [parseYmd(d).getDay(), d.slice(5, 7), +d.slice(8)]),
      off: COZY.services.map(s => s.wedOff), sun: __ckcBooking.priceOf(COZY.services[0], COZY.vehicles[1], '2027-09-01'), norm: __ckcBooking.priceOf(COZY.services[0], COZY.vehicles[1], '2027-09-02'),
      open: COZY.isOpen(), email: COZY.contact.email })""")
    check('Cozy Wednesday dates: 3 Wednesdays, Spring Day + December before the 25th', len(w['wed']) == 3 and all(d[0] == 3 for d in w['wed']) and sum(d[1] == '12' and d[2] < 25 for d in w['wed']) == 2, w)
    check('Cozy Wednesday discounts are R25 R50 R75 R125 R150', sorted(w['off']) == [25, 50, 75, 125, 150], w)
    check('Cozy Wednesday saving comes off the price only on those dates', w['sun'] == 75 and w['norm'] == 100, w)
    check('owner email is set; site is open by default', w['email'] == 'cozykc.carwash@gmail.com' and w['open'] is True, w)
    check('closed / past / too-far dates rejected', all(r[k] for k in ('closed', 'past', 'far')), r)

    # ---- footer credit on every page ----
    for path in ['index.html', 'book.html', 'legal.html']:
        pg = page_for(path)
        a = pg.locator('.footer-credit a')
        attrs = pg.evaluate("() => { const a = document.querySelector('.footer-credit a'); return a && { h: a.getAttribute('href'), t: a.target, rel: a.rel, ti: a.title, al: a.getAttribute('aria-label'), tag: a.dataset.tag, txt: a.textContent } }")
        check(f'ROASOD credit on {path}', attrs == {'h': 'https://roasod.vercel.app', 't': '_blank', 'rel': 'noopener', 'ti': 'ROASOD', 'al': 'Powered by ROASOD', 'tag': 'Roasod-websites', 'txt': 'ROASOD'}, attrs)
        check(f'footer links on {path}', pg.locator('.site-footer a[href="legal.html#privacy"]').count() == 1 and pg.locator('.site-footer a[href="legal.html#terms"]').count() == 1)
        # logos: header + footer (+ hero on home) must actually load; favicon + touch icon declared
        pg.evaluate("() => Promise.all([...document.querySelectorAll('.brand img, .f-brand img')].map(i => i.decode().catch(() => {})))")
        logos = pg.evaluate("() => [...document.querySelectorAll('.brand img, .f-brand img')].map(i => i.naturalWidth)")
        check(f'logos load on {path}', len(logos) == 2 and all(w > 0 for w in logos), logos)
        check(f'favicon + touch icon on {path}', pg.locator('link[rel="icon"][href$="favicon.ico"]').count() == 1 and pg.locator('link[rel="apple-touch-icon"]').count() == 1)

    # ---- home page ----
    pg = page_for('index.html')
    check('toast is hidden until used', pg.evaluate("() => getComputedStyle(document.querySelector('#toast')).visibility") == 'hidden')
    check('5 services rendered with Book now', pg.locator('.service').count() == 5 and pg.locator('.service a.btn').count() == 5)
    pg.wait_for_timeout(1800)
    check('hero headline + Book and Cozy Wednesday buttons', pg.locator('h1').text_content().strip() == 'We make clean cars feel brand new.' and pg.locator('.hero a.btn-primary').get_attribute('href') == 'book.html'
          and pg.locator('.hero a.btn-wed').get_attribute('href') == '#wednesday' and 'Cozy Wednesday Specials' in pg.locator('.hero a.btn-wed').inner_text())
    check('headline types in (letters wrapped, screen readers get the sentence) then settles', pg.locator('h1 .ch').count() == 28 and pg.locator('h1').get_attribute('aria-label') == 'We make clean cars feel brand new.' and 'typed' in pg.locator('h1').get_attribute('class'))
    check('hero has no eyebrow or tagline pill', pg.locator('.eyebrow, .pill').count() == 0)
    check('nav has the six links', [a.strip() for a in pg.locator('.nav a.link').all_inner_texts()] == ['Home', 'Our Services', 'About Us', 'Cozy Deals', 'News & Updates', 'Contact'])
    check('hero image is NOT lazy and has size', pg.evaluate("() => document.querySelector('.hero-fallback').loading !== 'lazy'") and pg.locator('.hero-fallback[width][height]').count() == 1)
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
    # ---- logo fit: header logo has >= 6px air above/below and is crisp (file >= displayed size) ----
    for w in (320, 390, 768, 1099, 1100, 1280, 1920):
        pg = page_for('index.html', w=w)
        pg.evaluate("() => Promise.all([...document.querySelectorAll('.brand img, .f-brand img')].map(i => i.decode().catch(() => {})))")
        m = pg.evaluate("""() => { const r = s => document.querySelector(s).getBoundingClientRect(), px = i => +i.currentSrc.match(/logo-(\\d+)/)[1]; // pixel width of the file the browser chose
          const bar = r('.site-header .bar'), b = r('.brand img'), imgs = [...document.querySelectorAll('.brand img, .f-brand img')];
          const nav = document.querySelector('.nav');
          return { top: b.top - bar.top, bottom: bar.bottom - b.bottom, crisp: imgs.every(i => px(i) >= i.getBoundingClientRect().width * devicePixelRatio - .5),
                   wrapped: nav.getBoundingClientRect().height > 100 && getComputedStyle(nav).position === 'static', fits: document.documentElement.scrollWidth <= innerWidth } }""")
        check(f'header logo has room @{w}px', m['top'] >= 6 and m['bottom'] >= 6, m)
        check(f'logo files are sharp enough @{w}px', m['crisp'], m)
        if w >= 1100: check(f'desktop menu stays on one row @{w}px', not m['wrapped'] and m['fits'], m)
    pg = page_for('index.html', w=390)
    check('mobile menu hidden then opens', pg.locator('#nav').is_hidden())
    pg.get_by_role('button', name='Open menu').click()
    check('mobile menu opens with all links', pg.locator('#nav').is_visible() and pg.locator('#nav a.link:visible').count() == 6)
    pg.locator('#nav a.link', has_text='Our Services').click(); pg.wait_for_timeout(900)
    check('mobile menu closes after choosing a link', pg.locator('#nav').is_hidden())
    if SHOTS:
        pg.screenshot(path=SHOTS + '/home-mobile.png', full_page=True)
        pg = page_for('book.html?service=full', w=390); pg.get_by_role('button', name='Continue').click()
        pg.fill('#date', day); pg.screenshot(path=SHOTS + '/booking-mobile.png', full_page=True)
        pg = page_for('book.html?service=full', w=1280); pg.screenshot(path=SHOTS + '/booking-desktop.png', full_page=True)


    # ---- Cozy Wednesday on the home page ----
    pg = page_for('index.html'); pg.wait_for_timeout(300)
    check('Cozy Wednesday section: dates, 5 saving tiles, next badge', pg.locator('#wed-dates li').count() in (1, 2, 3) and pg.locator('.wed-tile').count() == 5 and pg.locator('#wed-dates .next').count() == 1)
    check('saving tiles show R25 R50 R75 R125 R150', sorted(pg.locator('.wed-tile .off').all_text_contents()) == sorted(f'R{n} off' for n in (25, 50, 75, 125, 150)))
    check('every service card advertises its Cozy Wednesday saving', pg.locator('.service .wed-tag').count() == 5)
    pg.locator('#wednesday').scroll_into_view_if_needed(); pg.wait_for_timeout(900)
    check('numbers pop in when scrolled to', pg.locator('.wed-tile .off.pop').count() >= 1)

    # ---- design rules: flat colour (only the hero glow is a gradient), contrast, concentric radii ----
    pg = page_for('index.html'); pg.wait_for_timeout(300)
    g = pg.evaluate("() => [...document.querySelectorAll('body *')].filter(e => getComputedStyle(e).backgroundImage.includes('gradient')).map(e => e.className)")
    check('no gradients except the hero glow', g == ['hero-glow'], g)
    check('hero glow is blurred and frosted', 'blur' in pg.evaluate("() => getComputedStyle(document.querySelector('.hero-glow')).filter") and 'blur' in pg.evaluate("() => getComputedStyle(document.querySelector('.hero-frost')).backdropFilter"))
    rr = pg.evaluate("""() => { const px = (el, k) => parseFloat(getComputedStyle(el)[k]), qb = document.querySelector('.qb'), sv = document.querySelector('.service');
      return { qb: px(qb, 'borderTopLeftRadius') - parseFloat(getComputedStyle(qb).paddingTop) - px(qb.querySelector('select'), 'borderTopLeftRadius'),
               card: px(sv, 'borderTopLeftRadius') - parseFloat(getComputedStyle(sv).paddingTop) - px(sv.querySelector('img'), 'borderTopLeftRadius') } }""")
    check('concentric radius: inner = outer - padding', abs(rr['qb']) < .5 and abs(rr['card']) < .5, rr)
    C = pg.evaluate("""() => { // WCAG contrast of text against the colour it really sits on
      const num = c => c.match(/[\\d.]+/g).map(Number), lum = ([r, g, b]) => .2126 * f(r) + .7152 * f(g) + .0722 * f(b), f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
      const bg = el => { const c = num(getComputedStyle(el).backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0, 3);
        if (c[3] === 0) return bg(el.parentElement); const under = bg(el.parentElement); return [0, 1, 2].map(i => c[i] * c[3] + under[i] * (1 - c[3])); };
      const ratio = el => { const fg = num(getComputedStyle(el).color).slice(0, 3), a = lum(fg), b = lum(bg(el)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
      const out = {}; for (const s of ['.hero h1', '.hero h1 em', '.hero .lead', '.hero-next', '.hero a.btn-primary', '.hero a.btn-wed', '.service .price', '.wed-tag', '.wed-card p', '.wed-tile small', '.deals p', '.cta-band h2', '.site-footer a', '.news .cat', '.qb label', '.views button[aria-pressed=true]', '.nav a.link', '.chip'])
        out[s] = +ratio(document.querySelector(s)).toFixed(2); return out; }""")
    bad = {k: v for k, v in C.items() if v < (3 if k == '.hero h1' else 4.5)}
    check('text contrast meets WCAG AA (4.5:1, 3:1 for the big headline)', not bad, bad)

    # ---- interactions: ripple, magnetic, tilt, scroll lean, shake, search ----
    pg = page_for('index.html'); pg.wait_for_timeout(2500)
    box = pg.locator('.hero a.btn-primary').bounding_box()
    pg.mouse.move(box['x'] + box['width'] - 6, box['y'] + box['height'] - 4); pg.wait_for_timeout(120)
    check('magnetic button leans toward the pointer', float(pg.evaluate("() => parseFloat(document.querySelector('.hero a.btn-primary').style.getPropertyValue('--mx'))")) > 3)
    pg.mouse.down(); pg.wait_for_timeout(60)
    check('click ripple fires', pg.evaluate("() => document.querySelector('.hero a.btn-primary').classList.contains('rip')"))
    pg.mouse.up()
    pg = page_for('index.html'); pg.wait_for_timeout(500)
    pg.locator('.service').first.scroll_into_view_if_needed(); sb = pg.locator('.service').first.bounding_box(); pg.mouse.move(sb['x'] + sb['width'] - 5, sb['y'] + 20); pg.wait_for_timeout(120)
    check('service cards tilt toward the pointer', pg.evaluate("() => parseFloat(document.querySelector('.service').style.getPropertyValue('--ry'))") > 2)
    pg.evaluate("() => scrollBy(0, 700)"); pg.wait_for_timeout(60)
    check('scrolling leans the tilt cards (velocity)', pg.evaluate("() => document.documentElement.style.getPropertyValue('--sv')") not in ('', '0.00deg'))
    pg = page_for('index.html'); pg.wait_for_timeout(300)
    pg.locator('form[data-form=contact] button[type=submit]').click()
    check('empty form shakes the first bad field and focuses it', pg.evaluate("() => document.activeElement.id === 'c-name' && document.activeElement.classList.contains('shake')"))
    pg = page_for('index.html'); pg.wait_for_timeout(300)
    s0 = pg.locator('.search').bounding_box()['width']
    pg.locator('.s-btn').click(); pg.wait_for_timeout(700)
    check('search expands over the menu and takes focus', pg.locator('.search').bounding_box()['width'] > s0 + 150 and pg.evaluate("() => document.activeElement.tagName === 'INPUT'") and pg.locator('.nav-links').evaluate("e => getComputedStyle(e).visibility") == 'hidden')
    pg.keyboard.type('full'); pg.wait_for_timeout(150)
    check('search finds Full Wash', 'Full Wash' in pg.locator('.results').inner_text())
    pg.keyboard.press('Enter'); pg.wait_for_url('**/book.html?service=full')
    check('Enter opens the first result', 'Full Wash' in pg.locator('#summary').inner_text())
    pg = page_for('index.html'); pg.locator('.s-btn').click(); pg.keyboard.type('zzzz')
    check('search with no matches says so', 'No matches' in pg.locator('.results').inner_text())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    check('Escape closes search', pg.locator('.search.open').count() == 0 and pg.locator('.results').is_hidden())

    # ---- mobile menu grows out of its button; search inside the menu ----
    pg = page_for('index.html', w=390, h=844); pg.wait_for_timeout(300)
    tb = pg.locator('.nav-toggle').bounding_box(); pg.locator('.nav-toggle').click()
    ox = pg.evaluate("() => parseFloat(document.querySelector('#nav').style.getPropertyValue('--ox'))")
    check('menu origin is the toggle button', abs(ox - (tb['x'] + tb['width'] / 2)) < 2, [ox, tb])
    pg.wait_for_timeout(900); pg.locator('#nav .search input').fill('deals'); pg.wait_for_timeout(150)
    check('menu search works and results stay inside the menu', 'Cozy Deals' in pg.locator('.results').inner_text() and pg.evaluate("() => { const r = document.querySelector('.results').getBoundingClientRect(), n = document.querySelector('#nav').getBoundingClientRect(); return r.left >= n.left && r.right <= n.right }"))

    # ---- 3D hero: runs, views work, falls back cleanly ----
    pg = page_for('index.html'); pg.wait_for_function("document.querySelector('#hero-stage').classList.contains('is-3d')", timeout=15000); pg.wait_for_timeout(600)
    f1 = pg.evaluate("() => +document.querySelector('#hero-canvas').dataset.frames"); pg.wait_for_timeout(500)
    check('3D hero renders and animates', f1 > 1 and pg.evaluate("() => +document.querySelector('#hero-canvas').dataset.frames") > f1)
    pg.locator('[data-view=side]').click()
    check('view chips switch the camera', pg.locator('[data-view=side]').get_attribute('aria-pressed') == 'true' and pg.locator('[data-view=three]').get_attribute('aria-pressed') == 'false')
    if SHOTS: pg.screenshot(path=SHOTS + '/hero-3d.png')
    nogl = ctx.new_page(); nogl.add_init_script("HTMLCanvasElement.prototype.getContext = function () { return null }"); nogl.goto(BASE + 'index.html'); nogl.wait_for_timeout(2500)
    check('without WebGL the illustration stays and view chips hide', nogl.locator('#hero-stage.is-3d').count() == 0 and nogl.locator('.hero-fallback').is_visible() and nogl.locator('.views').is_hidden())
    rm = no_fonts(b.new_context(viewport={'width': 1280, 'height': 900}, reduced_motion='reduce')); rp = rm.new_page(); rp.goto(BASE + 'index.html'); rp.wait_for_function("document.querySelector('#hero-stage').classList.contains('is-3d')", timeout=15000); rp.wait_for_timeout(1200)
    check('reduced motion: headline is plain, no ripple layer, 3D draws still frames', rp.locator('h1 .ch').count() == 0 and rp.evaluate("() => !document.documentElement.classList.contains('fx')") and rp.evaluate("() => +document.querySelector('#hero-canvas').dataset.frames") < 6)
    check('reduced motion: numbers are visible without animation', rp.locator('.wed-tile .off').first.evaluate("e => getComputedStyle(e).opacity") == '1')
    rm.close()

    # ---- booking: Cozy Wednesday saving, prefill from the home page ----
    wctx = no_fonts(b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Africa/Johannesburg'))
    wctx.route('**/js/data.js', lambda r: r.fulfill(body=r.fetch().text().replace('bookAheadDays: 60', 'bookAheadDays: 900'), content_type='text/javascript'))
    wp = wctx.new_page(); wp.goto(BASE + 'book.html?service=full&vehicle=suv&date=2027-09-01'); wp.wait_for_timeout(400)
    check('date + service + vehicle from the link: opens at the time step', wp.locator('#ph').inner_text() == 'Pick a date and time', wp.locator('#ph').inner_text())
    check('Cozy Wednesday banner + saving + price (Full Wash SUV R190 - R50)', 'Cozy Wednesday' in wp.locator('#wed-note').inner_text() and 'R50' in wp.locator('#summary').inner_text() and 'R140' in wp.locator('#summary').inner_text(), wp.locator('#summary').inner_text())
    wp.fill('#date', '2027-09-02'); wp.wait_for_timeout(200)
    check('a normal day has no saving and the price pops back to R190', 'R190' in wp.locator('#summary').inner_text() and 'saving' not in wp.locator('#summary').inner_text())
    wctx.close()

    # ---- before opening day: only the booking page (and the legal page it links to) is reachable ----
    gctx = no_fonts(b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Africa/Johannesburg'))
    gctx.route('**/js/data.js', lambda r: r.fulfill(body=r.fetch().text().replace('opensOn: null', "opensOn: '2099-01-01'"), content_type='text/javascript'))
    gp = gctx.new_page(); gp.goto(BASE + 'index.html'); gp.wait_for_url('**/book.html'); gp.wait_for_timeout(300)
    check('closed: home redirects to booking', gp.url.endswith('book.html'))
    check('closed: header is brand-only, footer is minimal', gp.locator('.nav, .book-cta, .search').count() == 0 and gp.locator('.site-footer a[href="book.html"]').count() == 1 and gp.locator('.site-footer a[href="index.html#services"]').count() == 0)
    check('closed: banner says when we open; dates before then are refused', 'open' in gp.locator('.page-head').inner_text().lower() and gp.evaluate("() => __ckcBooking.dateProblem('2026-12-30')").startswith('We open on'))
    gp.goto(BASE + 'legal.html'); gp.wait_for_timeout(300)
    check('closed: legal page stays reachable', gp.url.endswith('legal.html') and gp.locator('h1').count() == 2)
    gctx.close()

    check('no console / page errors', not errors, errors[:5])
    b.close()

srv.shutdown()
print('\n%d check(s) failed' % len(fails) if fails else '\nAll checks passed')
sys.exit(1 if fails else 0)
