// Seasonal themes: colours, a cute header scene and falling (or floating) particles.

const INK = '#2b1a14';
const face = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
  <circle cx="-6" cy="0" r="2.6" fill="${INK}"/><circle cx="6" cy="0" r="2.6" fill="${INK}"/>
  <circle cx="-5.2" cy="-.9" r=".9" fill="#fff"/><circle cx="6.8" cy="-.9" r=".9" fill="#fff"/>
  <path d="M-4 5 Q0 9 4 5" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>
  <ellipse cx="-11" cy="5" rx="3.2" ry="2" fill="#ff8fa3" opacity=".85"/><ellipse cx="11" cy="5" rx="3.2" ry="2" fill="#ff8fa3" opacity=".85"/></g>`;

const flower = (x, y, r, c) => `<g transform="translate(${x} ${y})">${[0, 72, 144, 216, 288].map(a =>
  `<ellipse rx="${r}" ry="${r * .6}" cx="${r * .8}" transform="rotate(${a})" fill="${c}"/>`).join('')}<circle r="${r * .45}" fill="#ffd23f"/></g>`;

const SCENES = {
  winter: `
    <path d="M0 200V156Q100 120 210 150T420 132V200Z" fill="#fff"/>
    <path d="M150 200V172Q260 150 420 170V200Z" fill="#eaf3ff"/>
    <g transform="translate(292 34)">
      <polygon points="0,-12 4,-3 13,-3 6,3 9,12 0,6 -9,12 -6,3 -13,-3 -4,-3" fill="#f6c445"/>
      <polygon points="0,4 -26,44 26,44" fill="#1f7a4d"/><polygon points="0,26 -36,76 36,76" fill="#1f7a4d"/>
      <polygon points="0,54 -46,108 46,108" fill="#1f7a4d"/><rect x="-7" y="108" width="14" height="14" fill="#7a4a2a"/>
      <circle cx="-12" cy="66" r="4.5" fill="#f6c445"/><circle cx="14" cy="88" r="4.5" fill="#ff5a6e"/>
      <circle cx="8" cy="40" r="4" fill="#ff5a6e"/><circle cx="-20" cy="98" r="4.5" fill="#7fd3ff"/></g>
    <g transform="translate(372 0)">
      <circle cy="164" r="27" fill="#fff" stroke="#dbe7f5" stroke-width="2"/><circle cy="120" r="19" fill="#fff" stroke="#dbe7f5" stroke-width="2"/>
      ${face(0, 116, .9)}<polygon points="0,122 15,125 0,127" fill="#ff8a2a"/>
      <path d="M-17 132Q0 142 17 132L19 139Q0 149 -19 139Z" fill="#c8102e"/><rect x="8" y="136" width="7" height="18" rx="2" fill="#c8102e"/>
      <rect x="-14" y="90" width="28" height="16" rx="3" fill="#2b1a14"/><rect x="-20" y="104" width="40" height="5" rx="2" fill="#2b1a14"/></g>
    <g transform="translate(206 128)">
      <rect x="-24" y="0" width="48" height="38" rx="5" fill="#f6c445"/><rect x="-5" y="0" width="10" height="38" fill="#c8102e"/>
      <path d="M0 0C-14-16-28-4-16 2Z M0 0C14-16 28-4 16 2Z" fill="#c8102e"/>${face(0, 20, .9)}
      <path d="M-24 0 Q-12 -6 0 -2" fill="none"/></g>`,
  spring: `
    <path d="M0 200V160Q120 122 240 152T420 140V200Z" fill="#8bd17c"/>
    <path d="M140 200V178Q280 156 420 176V200Z" fill="#6bbf59"/>
    <path d="M420 8Q330 20 290 70" stroke="#7a4a2a" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M350 22Q340 40 316 46" stroke="#7a4a2a" stroke-width="4" fill="none" stroke-linecap="round"/>
    ${flower(300, 66, 9, '#ffc2d6')}${flower(334, 34, 8, '#fff')}${flower(318, 46, 7, '#ffc2d6')}${flower(380, 18, 9, '#ffc2d6')}${flower(360, 30, 6, '#fff')}
    ${[[190, '#ff5a6e'], [214, '#ffd23f'], [238, '#ff8fb8']].map(([x, c]) => `<path d="M${x} 196V158" stroke="#3f9a3a" stroke-width="4"/>
      <path d="M${x - 11} 146Q${x - 11} 166 ${x} 166Q${x + 11} 166 ${x + 11} 146L${x + 5} 152L${x} 142L${x - 5} 152Z" fill="${c}"/>`).join('')}
    <g transform="translate(345 150)">
      <ellipse cx="0" cy="22" rx="30" ry="22" fill="#fff"/><circle cx="26" cy="30" r="8" fill="#fff"/>
      <ellipse cx="-10" cy="-26" rx="7" ry="22" fill="#fff"/><ellipse cx="-10" cy="-26" rx="3.5" ry="15" fill="#ffc2d6"/>
      <ellipse cx="10" cy="-26" rx="7" ry="22" fill="#fff"/><ellipse cx="10" cy="-26" rx="3.5" ry="15" fill="#ffc2d6"/>
      <circle cx="0" cy="4" r="20" fill="#fff"/>${face(0, 4, .95)}<circle cx="0" cy="9" r="2" fill="#ff8fa3"/></g>
    <g transform="translate(262 112)"><ellipse rx="13" ry="11" fill="#ffd23f"/><circle cx="10" cy="-6" r="8" fill="#ffd23f"/>
      <polygon points="17,-6 24,-4 17,-2" fill="#ff8a2a"/><circle cx="12" cy="-8" r="1.6" fill="${INK}"/><path d="M-4 -2Q-12 -12 -16 -2" fill="#ffb703"/></g>`,
  summer: `
    <g transform="translate(350 58)">
      ${Array.from({ length: 12 }, (_, i) => `<rect x="-3" y="-58" width="6" height="16" rx="3" fill="#ffd23f" transform="rotate(${i * 30})"/>`).join('')}
      <circle r="38" fill="#ffd23f"/>
      <rect x="-24" y="-8" width="20" height="12" rx="5" fill="${INK}"/><rect x="4" y="-8" width="20" height="12" rx="5" fill="${INK}"/>
      <rect x="-4" y="-5" width="8" height="3" fill="${INK}"/><path d="M-9 12Q0 20 9 12" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <ellipse cx="-20" cy="12" rx="4" ry="2.5" fill="#ff8a65"/><ellipse cx="20" cy="12" rx="4" ry="2.5" fill="#ff8a65"/></g>
    <path d="M0 200V170Q150 150 270 172T420 160V200Z" fill="#f5d58a"/>
    <path d="M0 184Q20 176 40 184T80 184T120 184T160 184T200 184" stroke="#fff" stroke-width="5" fill="none" opacity=".8"/>
    <g transform="translate(232 98)"><path d="M0 74Q6 30 -4 0" stroke="#8a5a2b" stroke-width="8" fill="none" stroke-linecap="round"/>
      <path d="M-4 0Q-40 -10 -52 14Q-30 -2 -4 0Z M-4 0Q30 -18 48 4Q22 -6 -4 0Z M-4 0Q-26 -30 -10 -44Q-12 -20 -4 0Z M-4 0Q20 -36 38 -26Q14 -22 -4 0Z" fill="#2fa86b"/>
      <circle cx="-8" cy="4" r="5" fill="#8a5a2b"/><circle cx="2" cy="6" r="5" fill="#7a4a2a"/></g>
    <g transform="translate(300 128)">
      <polygon points="-16,10 16,10 0,60" fill="#e8a75c"/><path d="M-12 18L8 38M-6 12L12 30M-14 30L2 46" stroke="#c98a40" stroke-width="2"/>
      <circle cx="0" cy="0" r="19" fill="#ffb3c7"/><circle cx="-12" cy="-16" r="13" fill="#fff4d6"/><circle cx="12" cy="-16" r="13" fill="#9be2c5"/>
      ${face(0, 0, .85)}<rect x="-2" y="-40" width="4" height="12" rx="2" fill="#ff5a6e"/></g>`,
  autumn: `
    <path d="M0 200V160Q110 130 220 156T420 140V200Z" fill="#e8a24a"/>
    <path d="M160 200V178Q290 156 420 174V200Z" fill="#c9782f"/>
    <g transform="translate(330 40)"><rect x="-7" y="40" width="14" height="80" rx="4" fill="#7a4a2a"/>
      <circle cx="-26" cy="30" r="30" fill="#e2552c"/><circle cx="22" cy="22" r="32" fill="#f2a03a"/><circle cx="0" cy="-4" r="30" fill="#d9442b"/>
      <circle cx="-4" cy="40" r="22" fill="#f2b134"/></g>
    <g transform="translate(236 162)">
      <path d="M-30 18Q-30 -18 0 -20Q30 -18 32 18Z" fill="#8a5a2b"/>
      ${Array.from({ length: 9 }, (_, i) => `<path d="M${-28 + i * 7} ${-4 - Math.sin(i / 8 * Math.PI) * 14}l-3 -10l7 6z" fill="#6b4220"/>`).join('')}
      <ellipse cx="26" cy="10" rx="14" ry="10" fill="#f3d4a8"/>${face(24, 8, .75)}<circle cx="39" cy="11" r="3" fill="${INK}"/></g>
    ${[[170, 176, '#e2552c'], [190, 186, '#f2a03a'], [392, 182, '#e2552c']].map(([x, y, c]) => `<g transform="translate(${x} ${y})">
      <rect x="-4" y="-4" width="8" height="14" rx="3" fill="#fff4e0"/><path d="M-13 -2Q0 -22 13 -2Z" fill="${c}"/>
      <circle cx="-5" cy="-8" r="2" fill="#fff"/><circle cx="4" cy="-11" r="1.8" fill="#fff"/></g>`).join('')}`
};

const PARTICLE = {
  winter: (i) => `<i style="--w:${4 + (i % 4) * 2}px;--c:#fff;--r:50%"></i>`,
  spring: (i) => `<i style="--w:${8 + (i % 3) * 3}px;--h:${5 + (i % 3) * 2}px;--c:${i % 2 ? '#ffc2d6' : '#fff'};--r:60% 0"></i>`,
  summer: (i) => `<i style="--w:${5 + (i % 3) * 2}px;--c:${i % 2 ? '#fff6c4' : '#fff'};--r:50%"></i>`,
  autumn: (i) => `<i style="--w:${10 + (i % 3) * 3}px;--h:${7 + (i % 3) * 2}px;--c:${['#e2552c', '#f2a03a', '#f2b134'][i % 3]};--r:0 70%"></i>`
};

// light / dark pairs: [band, band2, accent, accentInk, page, soft, line]
export const THEMES = {
  winter: { up: false, c: { band: '#b8142f', band2: '#14603f', accent: '#f6c445', accentInk: '#2a1d00',
    bg: ['#fffaf8', '#160c10'], soft: ['#fdeeee', '#2a161c'], line: ['#efd9dc', '#43262e'], link: ['#b8142f', '#ff8a9a'] } },
  spring: { up: false, c: { band: '#c93a76', band2: '#3f9a3a', accent: '#ffd23f', accentInk: '#2a2000',
    bg: ['#fffafc', '#170d13'], soft: ['#fdebf3', '#2b1622'], line: ['#f2d4e1', '#452637'], link: ['#b02c63', '#ff9cc6'] } },
  summer: { up: true, c: { band: '#007fa8', band2: '#f06a3f', accent: '#ffc93c', accentInk: '#2a2000',
    bg: ['#f8fdff', '#0b141a'], soft: ['#e5f6fb', '#132631'], line: ['#cfe9f1', '#23404e'], link: ['#006a8c', '#6fd3f5'] } },
  autumn: { up: false, c: { band: '#b6481c', band2: '#7a4a2a', accent: '#f2b134', accentInk: '#2a1a00',
    bg: ['#fffaf5', '#17100b'], soft: ['#fbeee2', '#2c1d13'], line: ['#efdcc9', '#47301f'], link: ['#a03d14', '#ffad7a'] } }
};

export function seasonFor(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate();
  if ((m === 11 && day >= 15) || m === 12 || m <= 2) return 'winter';
  if (m <= 5) return 'spring';
  if (m <= 8) return 'summer';
  return 'autumn';
}

export function applyTheme(id) {
  const th = THEMES[id] || THEMES.winter, c = th.c, root = document.documentElement;
  const v = { band: c.band, band2: c.band2, accent: c.accent, 'accent-ink': c.accentInk };
  for (const k of ['bg', 'soft', 'line', 'link']) v[k] = `light-dark(${c[k][0]},${c[k][1]})`;
  for (const [k, val] of Object.entries(v)) root.style.setProperty('--' + k, val);
  root.dataset.season = id;
  document.getElementById('scene').innerHTML =
    `<svg viewBox="0 0 420 200" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">${SCENES[id]}</svg>`;
  const p = document.getElementById('particles');
  p.classList.toggle('up', th.up);
  p.innerHTML = Array.from({ length: 22 }, (_, i) => PARTICLE[id](i)).join('');
  p.querySelectorAll('i').forEach((el, i) => {
    el.style.left = ((i * 37) % 100) + '%';
    el.style.animationDuration = (7 + (i % 5) * 1.7) + 's';
    el.style.animationDelay = (-(i * 1.3) % 9) + 's';
  });
}

// Small mascot for empty states: a gift box with a seasonal accessory.
export function mascot(id) {
  const hat = {
    winter: '<path d="M-22 -18Q0 -52 26 -30L20 -18Z" fill="#c8102e"/><rect x="-26" y="-22" width="50" height="8" rx="4" fill="#fff"/><circle cx="28" cy="-32" r="6" fill="#fff"/>',
    spring: `${flower(-16, -22, 7, '#ffc2d6')}${flower(0, -26, 7, '#fff')}${flower(16, -22, 7, '#ffc2d6')}`,
    summer: '<ellipse cx="0" cy="-20" rx="34" ry="7" fill="#f5d58a"/><path d="M-18 -20Q-16 -40 0 -40Q16 -40 18 -20Z" fill="#f5d58a"/><rect x="-18" y="-26" width="36" height="5" fill="#ff5a6e"/>',
    autumn: '<path d="M0 -20C-20 -26 -18 -48 2 -46C4 -36 4 -28 0 -20Z" fill="#e2552c"/><path d="M0 -20C18 -30 24 -44 8 -46C6 -36 4 -28 0 -20Z" fill="#f2b134"/>'
  }[id] || '';
  return `<svg class="mascot" viewBox="-50 -60 100 110" aria-hidden="true">
    <rect x="-34" y="-16" width="68" height="58" rx="8" fill="var(--accent)"/><rect x="-7" y="-16" width="14" height="58" fill="var(--band)"/>
    ${face(0, 14, 1.2)}${hat}</svg>`;
}
