"""Browser smoke test: python3 tools/smoke-test.py [screenshot_dir]
Real Chrome through Playwright, for what jsdom cannot judge: layout on phones, the day/night look, contrast, motion, the opening gate.
(The forms and booking logic are covered by `npm test`.) Needs Playwright + Chrome (CHROME overrides /usr/bin/google-chrome)."""
import http.server, os, re, socketserver, sys, threading, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
HEADLINE = 'We make dirty cars feel brand new.'

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
BASE = f'http://127.0.0.1:{srv.server_address[1]}/'
threading.Thread(target=srv.serve_forever, daemon=True).start()

fails = []
def check(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{extra}]' if extra and not ok else ''))
    if not ok: fails.append(name)

NOFONTS = re.compile(r'https://fonts\.(googleapis|gstatic)\.com')  # unreachable from sandboxes and can stall the load event
def new_ctx(b, **kw): c = b.new_context(timezone_id='Africa/Johannesburg', locale='en-ZA', **kw); c.route(NOFONTS, lambda r: r.abort()); return c
def shot(pg, name): SHOTS and pg.screenshot(path=f'{SHOTS}/{name}.png', full_page=True)

CONTRAST = """() => {
  const num = c => c.match(/[\\d.]+/g).map(Number), f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = ([r, g, b]) => .2126 * f(r) + .7152 * f(g) + .0722 * f(b);
  const bg = el => { const c = num(getComputedStyle(el).backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0, 3);
    if (c[3] === 0) return el.parentElement ? bg(el.parentElement) : [255, 255, 255]; const u = bg(el.parentElement); return [0, 1, 2].map(i => c[i] * c[3] + u[i] * (1 - c[3])); };
  const ratio = el => { const a = lum(num(getComputedStyle(el).color).slice(0, 3)), b = lum(bg(el)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
  const out = {}; for (const s of ['.hero h1', '.hero .lead', '.hero a.btn-primary', '.hero a.btn-wed', '.page-head h1', '.page-head .lead', '.svc-top b', '.svc-top small', '.svc-mini span', '.wed-card p', '.wed-tile b', '.deals p', '.member-card dd', '.gal figcaption', '.hours td', '.why-item span', '.contact-list a', '.cta-band h2', '.site-footer a', '.site-footer .f-note', '.news .cat', '.qb label', '.nav a.link', '.chip'])
    { const e = document.querySelector(s); if (e) out[s] = +ratio(e).toFixed(2); } return out; }"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = new_ctx(b, viewport={'width': 1280, 'height': 900})
    errors, opened = [], []
    def page_for(path, w=1280, h=900, c=None):
        while opened: opened.pop().close()
        pg = (c or ctx).new_page(); opened.append(pg); pg.set_viewport_size({'width': w, 'height': h})
        pg.on('pageerror', lambda e: errors.append(f'{path}: {e}'))
        pg.on('console', lambda m: errors.append(f'{path}: {m.text}') if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text else None)
        pg.goto(BASE + path); pg.wait_for_timeout(500); return pg

    # ---- home, desktop, light ----
    pg = page_for('index.html'); pg.wait_for_timeout(1800)
    check('headline is the slogan', pg.locator('h1').text_content().strip() == HEADLINE and pg.locator('h1').get_attribute('aria-label') == HEADLINE)
    check('no 3D canvas or view chips left', pg.locator('canvas, .views, #hero-stage').count() == 0)
    pg.evaluate("() => document.querySelector('.hero-photo').decode().catch(() => {})")
    ph = pg.evaluate("() => { const i = document.querySelector('.hero-photo'), r = i.getBoundingClientRect(); return { w: i.naturalWidth, ratio: +(r.width / r.height).toFixed(2), lazy: i.loading === 'lazy', alt: i.alt } }")
    check('hero picture loads, 4:3, not lazy, has alt text', ph['w'] > 0 and abs(ph['ratio'] - 4 / 3) < .05 and not ph['lazy'] and ph['alt'], ph)
    check('hero has Book and Cozy Wednesday buttons', pg.locator('.hero a.btn-primary').get_attribute('href') == 'book.html' and pg.locator('.hero a.btn-wed').get_attribute('href') == 'cozy-wednesday.html')
    check('nav has the seven page links, Home marked', [a.strip() for a in pg.locator('.nav a.link').all_inner_texts()] == ['Home', 'Services', 'Cozy Wednesday', 'Gallery', 'Cozy Deals', 'About', 'Contact'] and pg.locator('.nav a.link[aria-current=page]').inner_text().strip() == 'Home')
    check('no login / register anywhere', pg.locator('.nav-auth, [data-auth]').count() == 0 and 'Log in' not in pg.locator('body').inner_text())
    check('home shows the 5 services as links, the next Cozy Wednesday, and 3 gallery photos', pg.locator('.svc-mini a').count() == 5 and '06 Jan 2027' in pg.locator('.hero-next').inner_text() and pg.locator('#gallery-teaser img').count() == 3)
    check('no pictures of cars: only the logo and photos are images', pg.evaluate("() => [...document.images].every(i => !/\\.svg/.test(i.src) && !/service|exterior|detailing/.test(i.src))"))
    check('Calendly stays hidden until a link is set', pg.locator('iframe[src*="calendly"]').count() == 0)
    g = pg.evaluate("() => [...document.querySelectorAll('body *')].filter(e => getComputedStyle(e).backgroundImage.includes('gradient')).map(e => e.className)")
    check('gradients only in the hero glow and the footer glow, grid and light', set(g) <= {'hero-glow', 'f-glow', 'f-lines', 'f-lit'}, g)
    check('footer credit is exactly the ROASOD-websites link', pg.evaluate("() => { const a = document.querySelector('.site-footer a[href=\"https://roasod.vercel.app/websites/\"]'); return !!a && a.parentElement.tagName === 'P' && a.textContent.trim() === '© ' + new Date().getFullYear() + ' ROASOD-websites.' }"))
    bad = {k: v for k, v in pg.evaluate(CONTRAST).items() if v < (3 if k == '.hero h1' else 4.5)}
    check('light: text contrast meets WCAG AA', not bad, bad)
    shot(pg, 'home-desktop-light')

    # ---- the other pages: content, no car illustrations, contrast in both themes ----
    pg = page_for('services.html'); pg.wait_for_timeout(600)
    check('services: 5 price cards with Book now, no pictures', pg.locator('.service').count() == 5 and pg.locator('.service a.btn').count() == 5 and pg.locator('.service img').count() == 0 and pg.locator('.svc-top b').first.inner_text() == 'R80')
    check('services: Best value badge sits inside its card, clear of the price panel', pg.evaluate("() => { const b = document.querySelector('.badge').getBoundingClientRect(), t = document.querySelector('#svc-packages .svc-top').getBoundingClientRect(), c = document.querySelector('#svc-packages').getBoundingClientRect(); return b.top >= t.bottom - 1 && b.left >= c.left && b.right <= c.right }"))
    pg = page_for('cozy-wednesday.html'); pg.wait_for_timeout(600)
    check('Cozy Wednesday: first date 6 Jan 2027, savings R25 R50 R75 R125 R150', '6 January 2027' in pg.locator('#wed-dates').inner_text() and sorted(pg.locator('.wed-tile .off').all_text_contents()) == sorted(f'R{n} off' for n in (25, 50, 75, 125, 150)))
    pg = page_for('gallery.html'); pg.wait_for_timeout(600)
    pg.evaluate("() => document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager')"); pg.wait_for_timeout(900)
    check('gallery: every photo loads', pg.evaluate("() => [...document.querySelectorAll('#gallery-grid img')].every(i => i.complete && i.naturalWidth > 0)") and pg.locator('#gallery-grid img').count() == 4)
    check('gallery: the clip does not download until asked (preload none) and has a poster', pg.locator('video').get_attribute('preload') == 'none' and pg.locator('video').get_attribute('poster').endswith('.jpg'))
    pg.locator('video').evaluate("v => v.play()"); pg.wait_for_timeout(1500)
    st = pg.locator('video').evaluate("v => ({ t: v.currentTime, rs: v.readyState, err: !!v.error, muted: v.muted })")
    check('gallery: the clip plays (silent)', st['t'] > 0.3 and not st['err'] and st['muted'], st)
    check('gallery: the video frame is a 16:9 box, not stretched', pg.evaluate("() => { const r = document.querySelector('video').getBoundingClientRect(); return Math.abs(r.width / r.height - 16 / 9) < .05 }"))
    shot(pg, 'gallery-desktop')
    pg = page_for('deals.html'); pg.wait_for_timeout(600)
    check('deals: price, 3 benefits, request button', 'R250' in pg.locator('#deals-price').inner_text() and pg.locator('#deals-benefits li').count() == 3 and pg.locator('[data-open=deals]').count() == 1)
    pg = page_for('about.html'); pg.wait_for_timeout(600)
    check('about: opening hours table and four reasons', pg.locator('#hours tr').count() == 3 and pg.locator('.why-item').count() == 4)
    pg = page_for('news.html'); pg.wait_for_timeout(600)
    check('news: articles with filter chips', pg.locator('#news-list article').count() >= 3 and pg.locator('#news-filter button').count() >= 3)
    pg = page_for('contact.html'); pg.wait_for_timeout(600)
    check('contact: details and the message form', pg.locator('#contact-list li').count() == 3 and pg.locator('form[data-form=contact]').count() == 1)
    for path in ('services.html', 'cozy-wednesday.html', 'gallery.html', 'deals.html', 'about.html', 'news.html', 'contact.html'):
        pg = page_for(path); pg.wait_for_timeout(600)
        bad = {k: v for k, v in pg.evaluate(CONTRAST).items() if v < 4.5}
        check(f'light: text contrast meets WCAG AA on {path}', not bad, bad)
    for w in (1100, 1180, 1280):
        pg = page_for('about.html', w=w)
        row = pg.evaluate("() => { const t = [...document.querySelectorAll('.nav a.link')].map(a => Math.round(a.getBoundingClientRect().top)); const h = document.querySelector('.site-header').getBoundingClientRect().height; return { one: new Set(t).size === 1, h } }")
        check(f'menu stays on one line in a {row["h"]:.0f}px header at {w}px', row['one'] and row['h'] <= 82, row)

    # ---- day / night ----
    pg.locator('.theme-toggle').click(); pg.wait_for_timeout(900)
    check('toggle switches to night: data-theme, label, theme-color, saved',
          pg.evaluate("() => document.documentElement.dataset.theme") == 'dark' and pg.locator('.theme-toggle').get_attribute('aria-label') == 'Switch to day mode'
          and pg.evaluate("() => document.querySelector('meta[name=theme-color]').content") == '#0A1626' and pg.evaluate("() => localStorage.getItem('ckc_theme')") == 'dark')
    check('night: page background is dark', pg.evaluate("() => getComputedStyle(document.body).backgroundColor") == 'rgb(10, 22, 38)', pg.evaluate("() => getComputedStyle(document.body).backgroundColor"))
    bad = {k: v for k, v in pg.evaluate(CONTRAST).items() if v < (3 if k == '.hero h1' else 4.5)}
    check('night: text contrast meets WCAG AA', not bad, bad)
    shot(pg, 'home-desktop-dark')
    for path in ('services.html', 'cozy-wednesday.html', 'gallery.html', 'deals.html', 'about.html', 'news.html', 'contact.html'):
        pg = page_for(path); pg.wait_for_timeout(600)
        bad = {k: v for k, v in pg.evaluate(CONTRAST).items() if v < 4.5}
        check(f'night: text contrast meets WCAG AA on {path}', not bad, bad)
    for path in ('book.html', 'legal.html'):
        pg2 = page_for(path)
        check(f'night mode is remembered on {path} before first paint', pg2.evaluate("() => document.documentElement.dataset.theme") == 'dark' and pg2.locator('.theme-toggle').get_attribute('aria-label') == 'Switch to day mode')
    pg = page_for('index.html'); pg.locator('.theme-toggle').click(); pg.wait_for_timeout(900)
    check('toggle back to day mode', pg.evaluate("() => document.documentElement.dataset.theme") != 'dark' and pg.evaluate("() => localStorage.getItem('ckc_theme')") == 'light')
    ctx.clear_cookies(); pg.evaluate("() => localStorage.clear()")

    # ---- phones: no sideways scroll, the bottom bar, finger-sized targets ----
    for path in ['index.html', 'book.html?service=full', 'legal.html', 'services.html', 'cozy-wednesday.html', 'gallery.html', 'deals.html', 'about.html', 'news.html', 'contact.html', 'verify.html']:
        for w in ((320, 360, 390, 430, 768, 1280) if path == 'index.html' else (320, 390, 768, 1280)):
            pg = page_for(path, w=w)
            check(f'no horizontal scroll {path} @{w}px', pg.evaluate("() => document.documentElement.scrollWidth - innerWidth") <= 0)
    for dark in (False, True):
        pg = page_for('index.html', w=390, h=844)
        if dark: pg.locator('.theme-toggle').click(); pg.wait_for_timeout(900)
        m = pg.evaluate("() => { const r = s => document.querySelector(s).getBoundingClientRect(), bar = r('.m-bar'); return { vis: getComputedStyle(document.querySelector('.m-bar')).display !== 'none', bottom: bar.bottom <= innerHeight + 1 && bar.bottom > innerHeight - 4, links: [...document.querySelectorAll('.m-bar a')].map(a => a.textContent.trim()), h: [...document.querySelectorAll('.m-bar a, .theme-toggle, .nav-toggle')].map(e => Math.round(e.getBoundingClientRect().height)) } }")
        check(f'phone bar sits at the bottom with Call + Book now ({"night" if dark else "day"})', m['vis'] and m['bottom'] and m['links'][0] == 'Call' and m['links'][-1] == 'Book now', m)
        check(f'tap targets are at least 44px ({"night" if dark else "day"})', min(m['h']) >= 44, m)
        shot(pg, 'home-mobile-' + ('dark' if dark else 'light'))
    pg = page_for('index.html', w=1280)
    check('phone bar is hidden on desktop', pg.evaluate("() => getComputedStyle(document.querySelector('.m-bar')).display") == 'none')
    pg = page_for('book.html', w=390, h=844)
    check('phone bar has no duplicate Book now on the booking page', 'Book now' not in pg.locator('.m-bar').inner_text())
    for w in (320, 390):
        pg = page_for('index.html', w=w)
        check(f'header fits at {w}px: brand, theme toggle and menu button all on screen', pg.evaluate("() => ['.brand', '.theme-toggle', '.nav-toggle'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 0 })"))
    pg = page_for('index.html', w=390)
    check('mobile menu hidden, then opens with all links', pg.locator('#nav').is_hidden())
    pg.get_by_role('button', name='Open menu').click()
    check('mobile menu shows the links', pg.locator('#nav').is_visible() and pg.locator('#nav a.link:visible').count() == 7)
    pg.locator('#nav a.link', has_text='Gallery').click(); pg.wait_for_timeout(900)
    check('choosing a menu link opens that page with the menu closed', pg.url.endswith('gallery.html') and pg.locator('#nav').is_hidden())
    pg = page_for('contact.html', w=390, h=844)
    pg.locator('input#c-email').focus(); pg.wait_for_timeout(200)
    check('phone bar steps aside while typing', pg.evaluate("() => getComputedStyle(document.querySelector('.m-bar')).display") == 'none' or pg.evaluate("() => document.querySelector('.m-bar').getBoundingClientRect().top >= innerHeight"))
    check('email field brings up the email keyboard', pg.locator('#c-email').get_attribute('inputmode') == 'email' and pg.locator('#c-email').get_attribute('autocapitalize') == 'off')

    # ---- booking page on a phone: the new day and hour chips ----
    pg = page_for('book.html?service=full', w=390, h=844)
    pg.locator('label.opt', has_text='SUV / Crossover').click()
    pg.get_by_role('button', name='Continue').click(); pg.get_by_role('button', name='Continue').click()
    n = pg.locator('[data-day]').count()
    check('15 day chips, none on a closed day', n == 15 and all(pg.locator('[data-day]').nth(i).get_attribute('data-day') >= '2026-12-30' for i in range(n)), n)
    pg.locator('[data-day]').first.click()
    check('hourly time chips appear after choosing a day', pg.locator('[data-time]').count() >= 4)
    check('time chips fit the phone width', pg.evaluate("() => document.documentElement.scrollWidth <= innerWidth"))
    shot(pg, 'booking-mobile')
    pg.locator('[data-time]').first.click()
    pg.get_by_role('button', name='Continue').click()
    pg.fill('#b-name', 'Thandi Test'); pg.fill('#b-email', 'thandi@example.com'); pg.fill('#b-phone', '+27 82 123 4567')
    pg.get_by_role('button', name='Continue').click()
    check('review step says it is a request', 'request' in pg.locator('body').inner_text().lower())
    pg = page_for('book.html?service=full', w=1280); shot(pg, 'booking-desktop')

    # ---- interactions (desktop) ----
    pg = page_for('index.html'); pg.wait_for_timeout(2500)
    box = pg.locator('.hero a.btn-primary').bounding_box()
    pg.mouse.move(box['x'] + box['width'] - 6, box['y'] + box['height'] - 4); pg.wait_for_timeout(120)
    check('magnetic button leans toward the pointer', float(pg.evaluate("() => parseFloat(document.querySelector('.hero a.btn-primary').style.getPropertyValue('--mx'))")) > 3)
    pg = page_for('contact.html'); pg.wait_for_timeout(300)
    pg.locator('form[data-form=contact] button[type=submit]').click()
    check('empty contact form shakes and focuses the first bad field', pg.evaluate("() => document.activeElement.id === 'c-name'") and pg.locator('form[data-form=contact] .err:visible').count() >= 3)
    pg = page_for('index.html'); pg.locator('.s-btn').click(); pg.wait_for_timeout(700); pg.keyboard.type('full'); pg.wait_for_timeout(150)
    check('search finds Full Wash', 'Full Wash' in pg.locator('.results').inner_text())
    pg = page_for('deals.html'); pg.locator('[data-open=deals]').first.click(); pg.wait_for_timeout(300)
    check('Cozy Deals opens a request dialog (no sign-up)', pg.locator('dialog[open]').count() == 1 and pg.locator('dialog[open] input[type=password]').count() == 0)
    pg.keyboard.press('Escape')
    check('Escape closes the dialog', pg.locator('dialog[open]').count() == 0)

    # ---- reduced motion ----
    rm = new_ctx(b, viewport={'width': 1280, 'height': 900}, reduced_motion='reduce'); rp = rm.new_page(); rp.goto(BASE + 'index.html'); rp.wait_for_timeout(800)
    plain = rp.locator('h1 .ch').count() == 0
    rp.goto(BASE + 'cozy-wednesday.html'); rp.wait_for_timeout(600)
    check('reduced motion: headline is plain text, numbers visible', plain and rp.locator('.wed-tile .off').first.evaluate("e => getComputedStyle(e).opacity") == '1')
    rp.locator('.theme-toggle').click(); rp.wait_for_timeout(300)
    check('reduced motion: theme still switches', rp.evaluate("() => document.documentElement.dataset.theme") == 'dark')
    rm.close()

    # ---- before opening day: only the booking page (and the legal page) are reachable ----
    gctx = new_ctx(b, viewport={'width': 1280, 'height': 900})
    gctx.route('**/js/data.js', lambda r: r.fulfill(body=r.fetch().text().replace('opensOn: null', "opensOn: '2099-01-01'"), content_type='text/javascript'))
    gp = gctx.new_page(); gp.goto(BASE + 'index.html'); gp.wait_for_url('**/book.html'); gp.wait_for_timeout(400)
    check('closed: home redirects to booking', gp.url.endswith('book.html'))
    gp.goto(BASE + 'services.html'); gp.wait_for_url('**/book.html'); gp.goto(BASE + 'gallery.html'); gp.wait_for_url('**/book.html')
    check('closed: the other pages redirect to booking too', gp.url.endswith('book.html'))
    check('closed: header is brand + theme toggle only', gp.locator('.nav, .book-cta, .search').count() == 0 and gp.locator('.theme-toggle').count() == 1)
    check('closed: first offered day is the opening day', gp.evaluate("() => COZY.bookingDays()[0]") == '2099-01-01')
    gp.goto(BASE + 'legal.html'); gp.wait_for_timeout(300)
    check('closed: legal page stays reachable', gp.url.endswith('legal.html'))
    gctx.close()

    check('no console / page errors', not errors, errors[:5])
    b.close()

srv.shutdown()
print('\n%d check(s) failed' % len(fails) if fails else '\nAll checks passed')
sys.exit(1 if fails else 0)
