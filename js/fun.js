// Glitter mode, confetti and a few hidden surprises.
// Everything respects "reduce motion": sparkles then stay still and bursts are skipped.

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colours = () => [css('--accent'), css('--band2'), '#fff', css('--band'), '#ffd6f0'].filter(Boolean);

// a small symbol per theme for the glitter trail, mixed with plain sparkles
const GLYPH = { winter: '❅', spring: '✿', summer: '✺', autumn: '❦', disco: '✦', space: '★', candy: '♥', ocean: '◦' };

let ctx = null;          // { toast, t, store, season, applyTheme }

/* ---------------- confetti ---------------- */
export function confetti(n = 90, from = null) {
  if (calm()) return;
  const box = document.createElement('div');
  box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const c = colours(), W = innerWidth;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const x = from ? from.x + (Math.random() - .5) * 80 : Math.random() * W;
    p.style.cssText = `left:${x}px;top:${from ? from.y : -20}px;background:${c[i % c.length]};`
      + `--dx:${(Math.random() - .5) * 260}px;--rot:${Math.random() * 720 - 360}deg;`
      + `width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px;`
      + `animation-duration:${1.8 + Math.random() * 1.6}s;animation-delay:${Math.random() * .3}s;border-radius:${i % 3 ? '2px' : '50%'}`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4000);
}

/* ---------------- glitter mode ---------------- */
const glitterOn = () => document.documentElement.classList.contains('glitter');
function setGlitter(on, say = true) {
  document.documentElement.classList.toggle('glitter', on);
  ctx.store.set('glitter', on ? 1 : null);
  const b = document.getElementById('glitterBtn');
  if (b) { b.setAttribute('aria-pressed', String(on)); b.title = ctx.t(on ? 'glitterOff' : 'glitterOn'); }
  drawSparkles();
  if (on && say) { ctx.toast(ctx.t('glitterToast')); confetti(40); }
}
// twinkling sparkles over the header, in the theme's colours
export function drawSparkles() {
  const box = document.getElementById('glitter');
  if (!box) return;
  if (!glitterOn()) { box.innerHTML = ''; return; }
  const c = colours();
  box.innerHTML = Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 29 + 7) % 100}%;top:${(i * 53 + 11) % 92}%;`
    + `--s:${6 + (i % 4) * 5}px;background:${c[i % c.length]};animation-delay:${-(i * .37) % 3}s;animation-duration:${1.8 + (i % 5) * .5}s"></i>`).join('');
}
let last = 0, alive = 0;
function trail(x, y, burst = 1) {
  if (!glitterOn() || calm()) return;
  const c = colours(), g = GLYPH[document.documentElement.dataset.season] || '✦';
  for (let k = 0; k < burst && alive < 40; k++) {
    const s = document.createElement('i');
    s.className = 'trail'; s.setAttribute('aria-hidden', 'true');
    s.textContent = Math.random() < .35 ? g : '✦';
    s.style.cssText = `left:${x + (burst > 1 ? (Math.random() - .5) * 50 : 0)}px;top:${y + (burst > 1 ? (Math.random() - .5) * 50 : 0)}px;`
      + `color:${c[Math.floor(Math.random() * c.length)]};font-size:${10 + Math.random() * 12}px;--dx:${(Math.random() - .5) * 40}px`;
    document.body.appendChild(s); alive++;
    setTimeout(() => { s.remove(); alive--; }, 900);
  }
}

/* ---------------- hidden surprises ---------------- */
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let keys = [], typed = '', party = null;

function partyMode() {
  if (party) return;
  ctx.applyTheme('disco');
  document.documentElement.classList.add('party');
  ctx.toast(ctx.t('partyToast'));
  confetti(140);
  party = setTimeout(() => { party = null; document.documentElement.classList.remove('party'); ctx.applyTheme(ctx.season()); drawSparkles(); }, 12000);
  drawSparkles();
}
function snowstorm() {
  if (calm()) return ctx.toast(ctx.t('snowToast'));
  const box = document.createElement('div');
  box.className = 'confetti snow'; box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 120; i++) {
    const p = document.createElement('i');
    p.textContent = i % 4 ? '•' : '❅';
    p.style.cssText = `left:${Math.random() * innerWidth}px;top:-20px;font-size:${8 + Math.random() * 16}px;--dx:${(Math.random() - .5) * 120}px;--rot:0deg;`
      + `animation-duration:${3 + Math.random() * 3}s;animation-delay:${Math.random() * 2}s`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  ctx.toast(ctx.t('snowToast'));
  setTimeout(() => box.remove(), 8500);
}
function shakePresents() {
  const cards = document.querySelectorAll('#view .card');
  if (!cards.length) return;
  ctx.toast(ctx.t('shakeToast'));
  if (calm()) return;
  cards.forEach((c, i) => { c.style.animationDelay = (i % 6) * 40 + 'ms'; c.classList.add('shake'); });
  setTimeout(() => cards.forEach(c => c.classList.remove('shake')), 1300);
}
// tap the same thing quickly n times
function taps(el, n, fn) {
  let count = 0, timer = null;
  el.addEventListener('click', e => {
    count++; clearTimeout(timer); timer = setTimeout(() => { count = 0; }, 900);
    if (count >= n) { count = 0; fn(e); }
  });
}

// once a day: birthday of the person signed in, Christmas Day, New Year's Day
export function greet(me) {
  if (!me) return;
  const d = new Date(), today = d.toISOString().slice(0, 10), key = 'greeted';
  if (ctx.store.get(key) === today + me.id) return;
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const msg = me.birthday && me.birthday.slice(5) === md ? ctx.t('bdayToast', { name: me.name })
    : md === '12-25' ? ctx.t('xmasToast') : md === '01-01' ? ctx.t('newYearToast') : null;
  if (!msg) return;
  ctx.store.set(key, today + me.id);
  setTimeout(() => { ctx.toast(msg); confetti(160); }, 600);
}

export function initFun(c) {
  ctx = c;
  const btn = document.getElementById('glitterBtn');
  btn.addEventListener('click', () => setGlitter(!glitterOn()));
  setGlitter(!!ctx.store.get('glitter'), false);

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const now = performance.now(); if (now - last < 45) return; last = now;
    trail(e.clientX, e.clientY);
  }, { passive: true });
  addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') trail(e.clientX, e.clientY, 6); }, { passive: true });

  addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    keys = [...keys, e.key.length === 1 ? e.key.toLowerCase() : e.key].slice(-KONAMI.length);
    if (keys.join() === KONAMI.join()) { keys = []; partyMode(); }
    if (e.key.length !== 1) return;
    typed = (typed + e.key.toLowerCase()).slice(-12);
    if (typed.endsWith('glitter') || typed.endsWith('paillettes')) { typed = ''; setGlitter(!glitterOn()); }
    else if (typed.endsWith('snow') || typed.endsWith('neige')) { typed = ''; snowstorm(); }
    else if (typed.endsWith('party') || typed.endsWith('fete')) { typed = ''; partyMode(); }
  });

  // the header character: five quick taps make it jump and throw confetti
  taps(document.getElementById('scene'), 5, e => {
    const s = document.getElementById('scene');
    s.classList.remove('boing'); void s.offsetWidth; s.classList.add('boing');
    confetti(60, { x: e.clientX, y: e.clientY });
  });
  // the title: seven quick taps shake all the presents
  taps(document.getElementById('familyTitle'), 7, shakePresents);
}
