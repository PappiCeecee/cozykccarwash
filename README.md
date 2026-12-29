# Cozy K.C Car Wash — website (Phase 1: frontend)

Static HTML, CSS and vanilla JavaScript. No build step to run the site. The only built file is the 3D hero (`js/hero3d.bundle.js`, committed): edit `src/hero3d.js`, then `npm install && npm run build:3d` (Three.js 0.160.1 + esbuild).

| Page | What it has |
|---|---|
| `index.html` | Hero (3D car, Book and Cozy Wednesday buttons), quick-book bar, services, Cozy Wednesday, about + hours, Cozy Deals, news & updates, contact |
| `book.html` | 5-step booking wizard (service, vehicle, date and time, details, review) |
| `legal.html` | Privacy Policy and Terms (drafts) |

The header, footer (with the **Powered by ROASOD** credit), and the Log in / Register / Forgot-password dialogs are built once in `js/site.js`, so every page gets them.

## Run it

```
python3 -m http.server 8000     # then open http://localhost:8000
```

Deploy: push the folder to a Git repo and import it in Vercel (Framework: Other, no build command, output directory = the folder root), or run `vercel` inside the folder.

## Preview mode (what is real and what is not yet)

Nothing is sent to a server yet. Phase 1 stores accounts and bookings **in the visitor's browser only**, and every place that matters says so (`COZY.demo` in `js/data.js`; set it to `false` in Phase 3 to hide the notes).

- Registration, login, bookings and the availability / double-booking check all work end to end in the browser. Passwords are validated and then discarded, never stored.
- Forgot-password, booking confirmation emails, Cozy Deals payment and owner approval are **not** connected yet. The site says so instead of pretending.
- The contact form opens the visitor's email app (`mailto:`).

## Cozy Wednesday and opening day (both in `js/data.js`)

- `COZY.wednesday.dates`: the three discount days (Spring Day 1 Sep 2027, 8 Dec 2027, 22 Dec 2027). **Confirm them**: the brief said "December before the 25th and on Spring Day and December", so the third date is a guess. Each service's `wedOff` is its Rand discount (R25 Exterior, R50 Full, R75 Interior, R125 Packages, R150 Detailing); change the mapping if it should be different. The saving is shown on the home page, the booking summary and the confirmation.
- `COZY.opensOn`: `null` = open. Set it to a date such as `'2027-02-01'` and, until then, `index.html` redirects to `book.html`, the header and footer shrink to the brand and the booking link, and bookings can only be made from that date. `legal.html` stays reachable because the booking consent links to it. This gate runs in the browser; Phase 3 must enforce the same rule on the server.
- Owner email is `COZY.contact.email` (`cozykc.carwash@gmail.com`; the brief said "gmai.com", which looks like a typo, so check). While nothing is sent from a server, the booking confirmation has an "Email this booking to us" button that opens a ready-made email to this address.

## Replace before launch (search for `TODO(owner)` in `js/data.js`)

1. Phone, email, address, social links.
2. Opening hours and closed dates (public holidays). Keep `hours` and `hoursText` in sync.
3. Services: names, prices, durations, descriptions. Number of washing bays (`bays`) controls how many cars can be booked at the same time.
4. **Cozy Deals rules.** Proposed defaults: R250 once-off, no auto-renewal, 6 free Exterior Washes, one per 14 days, standard prices after the 3 months. Confirm or change them (`deals` in `data.js`, and the wording in `legal.html`).
5. Photography. The images are original illustrations. Drop real photos into `assets/img/` and change each `img` path in `js/data.js` (and the hero `<img>` in `index.html`). `node tools/make-art.js` regenerates the illustrations.
6. Have a South African legal adviser review `legal.html` (POPIA).
7. Add the live domain: `<link rel="canonical">`, `robots.txt`, `sitemap.xml`, and make the `og:image` URL in `index.html` absolute (`https://your-domain/assets/logo/og-image.png`) so link previews work.
8. Logo pack (`assets/logo/`, built from the supplied artwork): `logo.svg` (vector), `logo.png` (full-size transparent master), `logo-136/272/408.webp` (header, 1x/2x/3x), `logo-360/720/1080.webp` (hero and footer), `favicon.svg` + `favicon.ico` + `apple-touch-icon.png` + `icon-192/512/maskable-512.png` (the stacked K / C mark, wired up through `site.webmanifest`), `og-image.png` (link previews) and `avatar-800.png` (social profile picture). The original file is in `brand/`. It had a checkerboard baked into the pixels, so the background was cut out and `logo.svg` was auto-traced from it (the windscreen shine was restored by hand). A designer's own vector file, and an official icon mark, would be crisper; swap them in under the same names.

## Check it

`python3 tools/smoke-test.py [screenshot_folder]` needs Playwright and Chrome. It runs about 130 checks: validation, booking flow, double-booking prevention, trial-date maths, Cozy Wednesday pricing, the pre-opening gate, the 3D hero (with and without WebGL and with reduced motion), search, motion hooks, text contrast, no gradients except the hero glow, the ROASOD credit on every page, no horizontal scroll at 320 to 1280 px, and no console errors.

## Hand-off notes for the next phases

- **Phase 2 (auth):** replace `FORMS.register / login / forgot` in `js/site.js` and the `user` / `users` storage with Supabase Auth. Keep the dialog markup and `validate()`.
- **Phase 3 (backend):** replace `loadBookings()` and `saveBooking()` at the top of `js/booking.js` with API calls, and enforce the same bay-conflict rule server-side (the database must be the final authority). Move `COZY.services` and `COZY.announcements` into tables; `home.js` already hides announcements whose `date` is in the future, which is the scheduled-publishing rule.
- **Phase 4 (payments):** the "Register to join Cozy Deals" button becomes a Paystack checkout. Activate the membership only from the server-side payment verification, never from the browser.
- **Phase 5 (owner dashboard):** a separate page and role; it should reuse `site.js` so the ROASOD credit stays on every page.
