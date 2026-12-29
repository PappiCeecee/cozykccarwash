/* Cozy K.C Car Wash — motion layer: click ripple, magnetic buttons, card tilt, scroll-velocity lean, number pop-in,
   hero parallax and the header search. Loaded last; the site works the same without it, just still. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const root = document.documentElement;

  /** Replays the pop animation on `el` (booking.js uses it when the price changes). */
  window.popIn = el => { if (!el || calm) return; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };

  // ---------- header search (works with or without motion) ----------
  const today = ymd(new Date());
  const INDEX = () => [
    ['Book a wash', 'Service, vehicle, date and time', 'book.html'],
    ...COZY.services.map(s => [s.name, `from ${money(s.price)}`, `book.html?service=${s.id}`]),
    ['Cozy Wednesday specials', 'Discount days', 'index.html#wednesday'],
    ['Cozy Deals membership', `${money(COZY.deals.price)} once-off`, 'index.html#deals'],
    ['Opening hours', 'About us', 'index.html#about'],
    ['Contact us', 'Call, email or message', 'index.html#contact'],
    ...COZY.announcements.filter(a => a.date <= today).map(a => [a.headline, 'News', 'index.html#news']),
  ];
  const find = q => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return INDEX().filter(([t, s]) => w.every(x => (t + ' ' + s).toLowerCase().includes(x))).slice(0, 6); };
  const shut = box => { box.classList.remove('open'); $('.s-btn', box).setAttribute('aria-expanded', 'false'); $('.results', box).hidden = true; };

  document.addEventListener('input', e => {
    const box = e.target.closest?.('.search'); if (!box) return;
    const q = e.target.value.trim(), ul = $('.results', box);
    ul.hidden = !q;
    ul.innerHTML = q ? (find(q).map(([t, s, h]) => `<li><a href="${esc(h)}">${esc(t)}<small>${esc(s)}</small></a></li>`).join('') || '<li class="none">No matches. Try “wash” or “deals”.</li>') : '';
  });
  document.addEventListener('submit', e => {
    const box = e.target.closest?.('.search'); if (!box) return;
    e.preventDefault();
    const first = $('.results a', box);
    if (first) first.click(); else { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
  });
  document.addEventListener('click', e => {
    const btn = e.target.closest?.('.s-btn');
    if (btn) { // desktop: the icon expands into the field
      const box = btn.closest('.search'), open = box.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
      if (open) $('input', box).focus(); else shut(box);
      return;
    }
    $$('.search').forEach(box => { if (!box.contains(e.target) || e.target.closest('.results a')) { if (matchMedia('(min-width: 1100px)').matches) shut(box); else $('.results', box).hidden = true; } });
  });
  document.addEventListener('keydown', e => {
    const box = e.target.closest?.('.search');
    if (e.key === 'Escape') return $$('.search.open').forEach(b => { shut(b); $('.s-btn', b).focus(); });
    if (!box || !/^Arrow(Up|Down)$/.test(e.key)) return;
    const items = [$('input', box), ...$$('.results a', box)], i = items.indexOf(document.activeElement), n = items[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (n) { e.preventDefault(); n.focus(); }
  });

  if (calm) return;
  root.classList.add('fx'); // from here on [data-pop] numbers wait for their moment

  // ---------- click ripple ----------
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('.btn'); if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--cx', e.clientX - r.left + 'px'); b.style.setProperty('--cy', e.clientY - r.top + 'px');
    b.classList.remove('rip'); void b.offsetWidth; b.classList.add('rip');
  });
  document.addEventListener('animationend', e => { if (e.animationName === 'rip') e.target.classList.remove('rip'); });

  // ---------- pointer effects: magnetic buttons, card tilt, hero parallax (mouse only) ----------
  if (fine) {
    const track = (sel, move, park) => {
      let hot;
      document.addEventListener('pointermove', e => {
        const el = e.target.closest?.(sel);
        if (el !== hot) { if (hot) park(hot); hot = el; }
        if (el) move(el, e, el.getBoundingClientRect());
      }, { passive: true });
      document.addEventListener('pointerout', e => { if (!e.relatedTarget && hot) { park(hot); hot = null; } });
    };
    const clear = (...k) => el => k.forEach(p => el.style.removeProperty(p));
    track('.btn:not([disabled])', (el, e, b) => {
      el.style.setProperty('--mx', (e.clientX - b.left - b.width / 2) * .18 + 'px');
      el.style.setProperty('--my', (e.clientY - b.top - b.height / 2) * .28 + 'px');
    }, clear('--mx', '--my'));
    track('.tilt', (el, e, b) => {
      el.style.setProperty('--ry', ((e.clientX - b.left) / b.width - .5) * 12 + 'deg');
      el.style.setProperty('--rx', (.5 - (e.clientY - b.top) / b.height) * 10 + 'deg');
    }, clear('--rx', '--ry'));
    track('.hero', (el, e, b) => {
      el.style.setProperty('--px', ((e.clientX - b.left) / b.width - .5) * 2);
      el.style.setProperty('--py', ((e.clientY - b.top) / b.height - .5) * 2);
    }, clear('--px', '--py'));
  }

  // ---------- scroll velocity: tilt cards lean into the scroll and settle ----------
  let y = scrollY, v = 0, raf = 0;
  const lean = () => {
    const d = scrollY - y; y = scrollY;
    v += (Math.max(-6, Math.min(6, d * .25)) - v) * .18;
    root.style.setProperty('--sv', v.toFixed(2) + 'deg');
    raf = Math.abs(v) > .02 || d ? requestAnimationFrame(lean) : (root.style.removeProperty('--sv'), 0);
  };
  addEventListener('scroll', () => { raf ||= requestAnimationFrame(lean); }, { passive: true });

  // ---------- number pop-in when a figure scrolls into view ----------
  const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('pop'); io.unobserve(en.target); } }), { threshold: .6 });
  $$('[data-pop]').forEach(el => io.observe(el));
})();
