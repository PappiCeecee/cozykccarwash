/* Cozy K.C Car Wash — site data and settings.
   Phase 1: static data + a localStorage demo store. Phase 3 moves services, bookings and announcements to
   Supabase; Phase 5 lets the owner edit them in the admin dashboard.
   TODO(owner) marks details only the business can supply. */
const COZY = {
  name: 'Cozy K.C Car Wash',
  tagline: 'Get Cozy with us.',
  demo: true, // shows "demo mode" notes wherever the backend is not connected yet; set false in Phase 3

  contact: { // TODO(owner): real details
    phone: '+27 00 000 0000',
    email: 'cozykc.carwash@gmail.com', // the owner's address: contact form, booking emails, footer
    address: 'Business address to be added',
  },
  social: { // TODO(owner): real profile links
    Facebook: 'https://www.facebook.com/',
    Instagram: 'https://www.instagram.com/',
    WhatsApp: 'https://wa.me/',
  },

  // TODO(owner): confirm opening hours. Keys are weekdays (0 = Sunday). Keep hoursText in sync.
  hours: {
    0: ['09:00', '14:00'], 1: ['08:00', '17:00'], 2: ['08:00', '17:00'], 3: ['08:00', '17:00'],
    4: ['08:00', '17:00'], 5: ['08:00', '17:00'], 6: ['08:00', '16:00'],
  },
  hoursText: [['Monday – Friday', '08:00 – 17:00'], ['Saturday', '08:00 – 16:00'], ['Sunday', '09:00 – 14:00']],
  closedDates: ['2026-12-25', '2026-12-26', '2027-01-01'], // TODO(owner): public holidays / shutdowns

  // TODO(owner): opening day as 'YYYY-MM-DD'. While today is earlier, only the booking page (and legal terms) opens and
  // bookings start from this date. null = already open. Browser-only gate: Phase 3 enforces it on the server too.
  opensOn: null,

  bays: 2,            // vehicles that can be washed at the same time (prevents double-booking)
  slotStep: 30,       // minutes between bookable start times
  leadMinutes: 60,    // earliest booking from "now" on the same day
  bookAheadDays: 60,

  vehicles: [ // price = service base price x mult, rounded to the nearest R5
    { id: 'sedan', label: 'Hatchback / Sedan', mult: 1 },
    { id: 'suv', label: 'SUV / Crossover', mult: 1.25 },
    { id: 'bakkie', label: 'Bakkie / Van', mult: 1.4 },
  ],

  // TODO(owner): sample prices and durations. Phase 5 edits these from the admin dashboard.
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

  // Cozy Wednesday: three special Wednesdays a year. On these dates each service is a flat amount cheaper (the service's
  // `wedOff`, taken off the price automatically when booking). TODO(owner): confirm the dates and which service gets which amount.
  wednesday: {
    dates: [['2027-09-01', 'Spring Day special'], ['2027-12-08', 'December special'], ['2027-12-22', 'December special']],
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

  // Sample announcements. Phase 5 replaces these with owner-published ones (immediate or scheduled).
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
             'Normal opening hours resume on the next trading day. Book online to secure your slot.'] },
    { id: 3, category: 'Company Updates', date: '2026-12-10', branch: '',
      headline: 'Book your wash online',
      topic: 'online booking',
      body: ['You can now choose your service, vehicle, date and time on our website and send us your booking request in about a minute.'] },
  ],
};

// ponytail: the date gate is read in the browser only; a visitor can bypass it until Phase 3 checks it on the server.
COZY.isOpen = (now = new Date()) => !COZY.opensOn || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` >= COZY.opensOn;
