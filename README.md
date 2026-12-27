# Cozy K.C Car Wash — website (Phase 1: frontend)

Static HTML, CSS and vanilla JavaScript. No build step.

| Page | What it has |
|---|---|
| `index.html` | Hero, services, about + hours, Cozy Deals, news & updates, contact |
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

## Replace before launch (search for `TODO(owner)` in `js/data.js`)

1. Phone, email, address, social links.
2. Opening hours and closed dates (public holidays). Keep `hours` and `hoursText` in sync.
3. Services: names, prices, durations, descriptions. Number of washing bays (`bays`) controls how many cars can be booked at the same time.
4. **Cozy Deals rules.** Proposed defaults: R250 once-off, no auto-renewal, 6 free Exterior Washes, one per 14 days, standard prices after the 3 months. Confirm or change them (`deals` in `data.js`, and the wording in `legal.html`).
5. Photography. The images are original illustrations. Drop real photos into `assets/img/` and change each `img` path in `js/data.js` (and the hero `<img>` in `index.html`). `node tools/make-art.js` regenerates the illustrations.
6. Have a South African legal adviser review `legal.html` (POPIA).
7. Add the live domain: `<link rel="canonical">`, `robots.txt`, `sitemap.xml`, and make the `og:image` URL in `index.html` absolute (`https://your-domain/assets/logo/og-image.png`) so link previews work.
8. Logo: the supplied artwork is in `assets/logo/` (`logo.png` is the full-size transparent master; `logo-240.webp` / `logo-640.webp` are the page sizes; favicon, touch and share images are generated from it). The original file is kept in `brand/`; it had a checkerboard baked into the pixels instead of real transparency, so the background was cut out. A transparent PNG or SVG from the designer would be cleaner, and a square icon-only mark would make a sharper favicon.

## Check it

`python3 tools/smoke-test.py [screenshot_folder]` needs Playwright and Chrome. It runs about 65 checks: validation, booking flow, double-booking prevention, trial-date maths, the ROASOD credit on every page, no horizontal scroll at 320 to 1280 px, and no console errors.

## Hand-off notes for the next phases

- **Phase 2 (auth):** replace `FORMS.register / login / forgot` in `js/site.js` and the `user` / `users` storage with Supabase Auth. Keep the dialog markup and `validate()`.
- **Phase 3 (backend):** replace `loadBookings()` and `saveBooking()` at the top of `js/booking.js` with API calls, and enforce the same bay-conflict rule server-side (the database must be the final authority). Move `COZY.services` and `COZY.announcements` into tables; `home.js` already hides announcements whose `date` is in the future, which is the scheduled-publishing rule.
- **Phase 4 (payments):** the "Register to join Cozy Deals" button becomes a Paystack checkout. Activate the membership only from the server-side payment verification, never from the browser.
- **Phase 5 (owner dashboard):** a separate page and role; it should reuse `site.js` so the ROASOD credit stays on every page.
