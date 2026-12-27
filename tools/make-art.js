// Generates the original SVG illustrations in assets/img/ (placeholders until real photography is added).
// Run: node tools/make-art.js
// To use a photo instead, drop it in assets/img/ and change `img` in js/data.js (and the hero <img> in index.html).
const fs = require('fs');
const path = require('path');

const spark = (x, y, s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-12 3-3 12 0 3 3 0 12-3 3-12 0-3-3Z" fill="#E3C15A"/>`;

const BODY = 'M46 196V152q0-12 14-16l58-10 34-38q6-8 18-8h76q12 0 20 8l34 36 44 8q14 4 14 18v46z';
const wheel = cx => `<path d="M${cx - 33} 187a33 33 0 0 1 66 0z" fill="#06152A"/><circle cx="${cx}" cy="187" r="27" fill="#0A1220"/><circle cx="${cx}" cy="187" r="15" fill="#CBD7E2"/><circle cx="${cx}" cy="187" r="5" fill="#7C93A8"/>`;
const car = (extra = '') =>
  `<ellipse cx="202" cy="216" rx="172" ry="8" fill="#06152A" fill-opacity=".4"/><path d="${BODY}" fill="#EAF1F7"/>${extra}` +
  `<path d="M130 124l28-31q3-3 8-3h34v34zM208 124V90h36q6 0 10 4l30 30z" fill="#8ED8E4"/>` +
  `<path d="M204 126v58M58 150h288" stroke="#A9BCCD" stroke-width="2" fill="none"/>` +
  `<rect x="214" y="133" width="16" height="4" rx="2" fill="#0A8DA1"/><rect x="342" y="140" width="14" height="9" rx="4" fill="#F4DE9A"/><rect x="46" y="142" width="9" height="9" rx="3" fill="#E58C8C"/>` +
  wheel(112) + wheel(292);
const check = x => `<g transform="translate(${x} 58)"><circle r="13" fill="#2EC4D6"/><path d="M-6 0l4 5 8-9" stroke="#0B2545" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;

const scenes = {
  exterior: () => car() + spark(92, 70, 1.2) + spark(330, 78) + spark(60, 150, .7),
  full: () => car() + spark(92, 70, 1.2) + spark(330, 78) + spark(60, 150, .7),
  interior: () => `<path d="M0 214Q200 168 400 214V260H0Z" fill="#06152A" fill-opacity=".35"/>` +
    `<g stroke="#EAF1F7" stroke-linecap="round" fill="none"><circle cx="200" cy="132" r="62" stroke-width="14"/><path d="M200 132L146 150M200 132l54 18M200 132v58" stroke-width="12"/></g>` +
    `<circle cx="200" cy="132" r="19" fill="#EAF1F7"/><circle cx="200" cy="132" r="8" fill="#0A8DA1"/>` +
    spark(300, 80, 1.3) + spark(104, 70) + spark(320, 170, .7),
  detailing: id => `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="46" y1="80" x2="358" y2="196"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".48" stop-color="#fff" stop-opacity=".9"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
    car(`<path d="${BODY}" fill="url(#${id})"/>`) + spark(168, 62, 1.4) + spark(300, 100, 1) + spark(70, 120, .9) + spark(340, 54, .7),
  packages: () => `<g transform="translate(36 40) scale(.85)">${car()}</g>` +
    `<g transform="translate(34 50)"><rect y="14" width="52" height="40" rx="4" fill="#D9B44A"/><rect x="-4" width="60" height="16" rx="4" fill="#E6C867"/><path d="M26 0v54" stroke="#0B2545" stroke-width="7"/><path d="M26 0q-16-14-22 0 8 6 22 0zM26 0q16-14 22 0-8 6-22 0z" fill="#0B2545"/></g>` +
    check(290) + check(324) + check(358) + spark(250, 40, .8),
};
scenes.hero = () => scenes.full();

const svg = (kind, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260" width="400" height="260" role="img" aria-label="${label}">` +
  `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1B4B82"/><stop offset="1" stop-color="#0B2545"/></linearGradient></defs>` +
  `<rect width="400" height="260" fill="url(#bg)"/>` +
  scenes[kind]('shine') + '</svg>\n';

const labels = {
  hero: 'Illustration of a sparkling clean car',
  exterior: 'Exterior wash illustration', full: 'Full wash illustration', interior: 'Interior cleaning illustration',
  detailing: 'Premium detailing illustration', packages: 'Special packages illustration',
};
const out = path.join(__dirname, '..', 'assets', 'img');
fs.mkdirSync(out, { recursive: true });
for (const k of Object.keys(labels)) fs.writeFileSync(path.join(out, k + '.svg'), svg(k, labels[k]));
console.log('wrote', Object.keys(labels).length, 'illustrations to', out);
