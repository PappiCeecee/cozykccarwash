# Cozy K.C Car Wash — website

A static site: plain HTML, CSS and JavaScript. No build step, no framework, no server and no database. It is served by GitHub Pages. Forms are emailed to the business by [Web3Forms](https://web3forms.com) straight from the visitor's browser. (A real back end, with confirmation emails to customers, is deliberately the last project.)

| Page | What it has |
|---|---|
| `index.html` | Hero picture, quick-book bar, services, Cozy Wednesday, about + hours, Cozy Deals, news, contact form |
| `book.html` | 5-step booking **request** (service, vehicle, day and time, details, review) |
| `legal.html` | Privacy Policy and Terms (drafts) |

The header, day/night toggle, footer, phone bar and the Cozy Deals dialog are built once in `js/site.js`, so every page gets them (including the **ROASOD-websites** credit, which must stay).

## The one thing you must do: switch the forms on

1. Go to https://web3forms.com, enter `cozykc.carwash@gmail.com` and they email you an **Access Key**.
2. Paste it into `config.js` (`window.CKC_FORM = { key: '…' }`) and push. The key is public by design; it can only send email *to your inbox*.
3. Send one test booking and one test message on the live site, and check your **Spam** folder the first time.

Until the key is set, every form says "Online forms are being set up. Please call us…" and sends nothing.

## How the forms behave

- **Booking is a request, not a held slot.** The visitor picks one of the next 15 *open* days (from tomorrow, South African time, skipping `closedDates`) and an hourly start time that finishes before closing. The success screen says we received the request and will contact them to confirm; nothing is reserved.
- Every submission is emailed to you with a reference (`CKC-12345`), the type (Booking request / Message / Cozy Deals request), name, phone, email, service, vehicle, preferred day and time, estimated price and message. The same reference is shown on the visitor's screen. `replyto` is the visitor's email, so you just press Reply.
- Checked in the browser first: name 2+ characters, phone 7–30 digits/`+`/spaces/brackets/dashes, valid email, message required, a day and a time for bookings, every text field at most 2000 characters.
- A hidden `website` field catches bots: if it is filled the visitor sees a normal success screen and nothing is sent.
- If the network fails or Web3Forms refuses, the visitor gets a friendly message with the phone number, the form stays filled and the button works again.
- Anything a visitor types is put on screen with `textContent`, never as HTML.

### Emails to the customer, and notifying you

- **You** are notified by the Web3Forms email itself (subject: `Booking request CKC-12345: Jane Doe`, `Message CKC-…`, `Cozy Deals request CKC-…`).
- **The customer** can get an automatic "we received your request" email with Web3Forms' **Autoresponder**, which is a paid (Pro) setting in their dashboard; no code change is needed because the forms already use an `Email` field. The free plan cannot email the customer.
- **Calendly** (optional): put *your own* Calendly event link in `COZY.calendly.url` in `js/data.js`. The booking page then shows "Book instantly with Calendly", and Calendly emails the customer and you itself. Left empty, the option is hidden. (The Calendly account that was connected while building this belongs to the web agency, not the car wash, so it was **not** used.)
- Branded confirmation/feedback emails, status updates and a customer database need a real back end. That is the last project.

## Day / night mode

Light by default. The sun/moon button in the header switches, saves the choice in `localStorage` (`ckc_theme`, inside try/catch) and a tiny script in each page's `<head>` applies it before the first paint, so there is no flash. It also updates `<meta name="theme-color">`. Where the browser supports view transitions the new theme grows out of the button.

## Phones

Mobile-first layout, safe-area padding for notched phones, finger-sized tap targets, the right keyboard per field, and a bottom bar with **Call**, **WhatsApp** (set `COZY.contact.whatsapp`, e.g. `'27821234567'`) and **Book now**. The bar hides while the keyboard is open and on wide screens.

## Cozy Wednesday and opening day (both in `js/data.js`)

- `COZY.wednesday.dates`: the first Cozy Wednesday is **6 January 2027**; Spring Day (1 Sep 2027) and the two December dates (8 and 22 Dec 2027) are still my guesses: **confirm them**. Each service's `wedOff` is its Rand discount (R25 Exterior, R50 Full, R75 Interior, R125 Packages, R150 Detailing). The saving shows on the home page, the booking summary and the confirmation.
- `COZY.opensOn`: `null` = open. Set a date such as `'2027-02-01'` and, until then, `index.html` redirects to `book.html`, the header and footer shrink to the brand and booking link, and requests can only be for that date or later. This gate runs in the browser, so it hides pages; it is not security.
- Owner email is `COZY.contact.email` (`cozykc.carwash@gmail.com`; the brief said "gmai.com", which looked like a typo, so check).

## Replace before launch (search for `TODO(owner)`)

1. `config.js` access key (above).
2. `js/data.js`: address, Facebook and Instagram links, Calendly link (the phone and WhatsApp number, 084 693 0400, are set and show in the form error messages, footer, contact list and phone bar).
3. Opening hours and closed dates (public holidays). Keep `hours` and `hoursText` in sync.
4. Services: names, prices, durations. **Cozy Deals rules**: R250 once-off, no auto-renewal, 6 free Exterior Washes, one per 14 days: confirm or change (`deals`, and the wording in `legal.html`). Joining is a request; you reply with how to pay and activate the member after payment.
5. **Hero picture**: put your photo in `assets/img/` and change `src` and `alt` of the `.hero-photo` image in `index.html` (landscape, about 1200 × 900). The default is an illustration; the other card images in `assets/img/` are illustrations too (`node tools/make-art.js` regenerates them).
6. Have a South African legal adviser review `legal.html` (POPIA).
7. Add the live domain: `<link rel="canonical">`, `robots.txt`, `sitemap.xml`, and make the `og:image` URL in `index.html` absolute so link previews work.
8. Logo pack (`assets/logo/`): `logo.svg`, `logo.png`, `logo-136/272/408.webp` (header), `logo-360/720/1080.webp` (hero and footer), favicon and app icons (wired through `site.webmanifest`), `og-image.png`, `avatar-800.png`. The original file is in `brand/`; the background was cut out and the SVG auto-traced, so a designer's own vector would be crisper.

## Run and test

```
python3 -m http.server 8000     # then open http://localhost:8000
npm install && npm test         # jsdom suite, ~25 checks, no network
python3 tools/smoke-test.py     # real Chrome via Playwright: layout, phones, contrast, no console errors
```

`npm test` loads the real pages in jsdom with a mocked `fetch` and checks every validation message, the exact JSON sent to Web3Forms, the honeypot, the key-unset / offline / rejected / timeout cases, that the reference on screen equals the one in the email, that closed days are never offered, South African "today", dark-mode saving and restoring (also when storage is blocked), the footer credit, Calendly and the phone bar, and that no leftover back-end code (old database client, API route or admin page) remains.

## Deploy

Push to `main`. In the GitHub repo: Settings → Pages → Deploy from a branch → `main` / root.
