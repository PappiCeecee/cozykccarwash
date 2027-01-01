/* Cozy K.C Car Wash — site data and settings. The site is static: there is no database or login. Forms email the
   business through Web3Forms (see config.js). Edit this file to change services, prices, hours and news.
   TODO(owner) marks details only the business can supply. */
const COZY = {
  name: 'Cozy K.C Car Wash',
  tagline: 'Get Cozy with us.',
  tz: 'Africa/Johannesburg', // "today", opening day and booking days are always read in South African time

  contact: { // TODO(owner): real details
    phone: '+27 84 693 0400', // 084 693 0400
    email: 'cozykc.carwash@gmail.com', // the owner's address: contact form, booking emails, footer
    address: 'Business address to be added',
    whatsapp: '27846930400', // WhatsApp number in international form without +. Empty hides the WhatsApp button on phones.
  },
  // TODO(owner): your own Calendly event link, e.g. 'https://calendly.com/cozykc/wash'. Empty hides the "book an exact time" option.
  // Calendly itself emails the customer and you when someone books, with no server of ours.
  calendly: { url: '' },
  social: { // TODO(owner): real profile links
    Facebook: '', // TODO(owner): your page link. Empty hides it from the footer.
    Instagram: '', // TODO(owner): your profile link. Empty hides it from the footer.
    WhatsApp: 'https://wa.me/27846930400',
  },

  // TODO(owner): confirm opening hours. Keys are weekdays (0 = Sunday). Keep hoursText in sync.
  hours: {
    0: ['09:00', '14:00'], 1: ['08:00', '17:00'], 2: ['08:00', '17:00'], 3: ['08:00', '17:00'],
    4: ['08:00', '17:00'], 5: ['08:00', '17:00'], 6: ['08:00', '16:00'],
  },
  hoursText: [['Monday – Friday', '08:00 – 17:00'], ['Saturday', '08:00 – 16:00'], ['Sunday', '09:00 – 14:00']],
  closedDates: ['2026-12-25', '2026-12-26', '2027-01-01'], // TODO(owner): public holidays / shutdowns

  // TODO(owner): opening day as 'YYYY-MM-DD'. While today is earlier, only the booking page (and legal terms) opens and
  // booking requests start from this date. null = already open.
  opensOn: null,

  slotStep: 60,       // minutes between the start times offered (60 = hourly)
  bookingWindow: 15,  // a request can ask for any of the next 15 open days, starting tomorrow

  vehicles: [ // price = service base price x mult, rounded to the nearest R5
    { id: 'sedan', label: 'Hatchback / Sedan', mult: 1 },
    { id: 'suv', label: 'SUV / Crossover', mult: 1.25 },
    { id: 'bakkie', label: 'Bakkie / Van', mult: 1.4 },
  ],

  // TODO(owner): sample prices and durations.
  services: [
    { id: 'exterior', name: 'Exterior Wash', price: 80, minutes: 30, img: 'assets/img/exterior.svg', wedOff: 25,
      blurb: 'A careful hand wash and rinse, wheel and tyre clean, exterior glass and a streak-free dry.' },
    { id: 'full', name: 'Full Wash', price: 150, minutes: 60, img: 'assets/img/full.svg', wedOff: 50,
      blurb: 'Our Exterior Wash plus an interior vacuum, dashboard and console wipe-down, and glass cleaned inside and out.' },
    { id: 'interior', name: 'Interior Cleaning', price: 180, minutes: 90, img: 'assets/img/interior.svg', wedOff: 75,
      blurb: 'A thorough vacuum, seat and carpet spot clean, and a wipe-down of the dashboard, door panels and vents.' },
    { id: 'detailing', name: 'Premium Detailing', price: 650, minutes: 180, img: 'assets/img/detailing.svg', wedOff: 150,
      blurb: 'A deep clean inside and out, paint decontamination, hand polish and wax for a long-lasting showroom finish.' },
    { id: 'packages', name: 'Special Packages', price: 320, minutes: 120, img: 'assets/img/packages.svg', badge: 'Best value', wedOff: 125,
      blurb: 'Bundles that bring our services together at a better price, such as the Cozy Combo: Full Wash, Interior Cleaning and a hand wax.' },
  ],

  // Cozy Wednesday: special Wednesdays. On these dates each service is a flat amount cheaper (the service's
  // `wedOff`, taken off the price automatically when booking). TODO(owner): confirm the dates and which service gets which amount.
  wednesday: {
    dates: [['2027-01-06', 'Our first Cozy Wednesday'], ['2027-09-01', 'Spring Day special'], ['2027-12-08', 'December special'], ['2027-12-22', 'December special']],
  },

  // Cozy Deals membership. TODO(owner): these rules are proposals to confirm before launch.
  deals: {
    price: 250,           // once-off, no recurring debit
    trialMonths: 3,
    freeWashes: 6,        // free washes included in the trial
    qualifying: ['exterior'],
    minDaysBetween: 14,   // redemption limit: at most one free wash per this many days
  },

  categories: ['Company Updates', 'Special Offers', 'Operating Hours', 'Service Updates', 'Important Notices', 'Membership Promotions'],

  // Sample announcements. A post whose date is in the future stays hidden until that day (SA time), so you can schedule one by editing this list.
  announcements: [
    { id: 1, category: 'Membership Promotions', date: '2026-12-18', branch: '',
      headline: 'Introducing Cozy Deals',
      topic: 'our new Cozy Deals membership',
      body: ['Cozy Deals is our optional membership. Join once for R250 and enjoy a three-month free-wash trial.',
             'Membership is entirely your choice. You can still book any service without it.'] },
    { id: 2, category: 'Operating Hours', date: '2026-12-15', branch: '',
      headline: 'Festive season trading hours',
      topic: 'our festive season trading hours',
      body: ['We will be closed on 25 and 26 December and on 1 January.',
             'Normal opening hours resume on the next trading day. Send a booking request online and we will confirm your time.'] },
    { id: 3, category: 'Company Updates', date: '2026-12-10', branch: '',
      headline: 'Book your wash online',
      topic: 'online booking',
      body: ['You can now choose your service, vehicle, date and time on our website and send us your booking request in about a minute.'] },
  ],
};

/** Today in South Africa as "YYYY-MM-DD", whatever time zone the visitor's device is set to. */
COZY.today = (now = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: COZY.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
// ponytail: the date gate is read in the browser, so it hides pages but is not security.
COZY.isOpen = (today = COZY.today()) => !COZY.opensOn || today >= COZY.opensOn;

/** The days a booking request may ask for: the next `bookingWindow` open days, starting tomorrow (or on opening day if later).
    Days with no opening hours and `closedDates` are skipped. A booking is a request, not a held slot. */
COZY.bookingDays = (today = COZY.today()) => {
  const first = COZY.opensOn && COZY.opensOn > today ? COZY.opensOn : null, d = new Date((first || today) + 'T12:00:00Z'), out = []; // noon UTC: whole-day steps never slip a date
  if (!first) d.setUTCDate(d.getUTCDate() + 1);
  for (let i = 0; out.length < COZY.bookingWindow && i < 400; i++, d.setUTCDate(d.getUTCDate() + 1)) {
    const s = d.toISOString().slice(0, 10);
    if (COZY.hours[d.getUTCDay()] && !COZY.closedDates.includes(s)) out.push(s);
  }
  return out;
};
