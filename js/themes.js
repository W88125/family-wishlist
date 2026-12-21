// Seasonal themes: colours, a cute header scene and falling (or floating) particles.

const INK = '#2b1a14';
const face = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
  <circle cx="-6" cy="0" r="2.6" fill="${INK}"/><circle cx="6" cy="0" r="2.6" fill="${INK}"/>
  <circle cx="-5.2" cy="-.9" r=".9" fill="#fff"/><circle cx="6.8" cy="-.9" r=".9" fill="#fff"/>
  <path d="M-4 5 Q0 9 4 5" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>
  <ellipse cx="-11" cy="5" rx="3.2" ry="2" fill="#ff8fa3" opacity=".85"/><ellipse cx="11" cy="5" rx="3.2" ry="2" fill="#ff8fa3" opacity=".85"/></g>`;

const flower = (x, y, r, c) => `<g transform="translate(${x} ${y})">${[0, 72, 144, 216, 288].map(a =>
  `<ellipse rx="${r}" ry="${r * .6}" cx="${r * .8}" transform="rotate(${a})" fill="${c}"/>`).join('')}<circle r="${r * .45}" fill="#ffd23f"/></g>`;

// a four-point sparkle
const star = (x, y, r, c) => `<path d="M${x} ${y - r}L${x + r * .3} ${y - r * .3}L${x + r} ${y}L${x + r * .3} ${y + r * .3}L${x} ${y + r}L${x - r * .3} ${y + r * .3}L${x - r} ${y}L${x - r * .3} ${y - r * .3}Z" fill="${c}"/>`;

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
,
  // ---- funky themes (pick them from the menu; never chosen automatically) ----
  disco: `
    <path d="M0 200V172Q210 150 420 172V200Z" fill="#2a0f4a"/>
    ${Array.from({ length: 7 }, (_, i) => `<rect x="${150 + i * 38}" y="176" width="34" height="24" fill="${['#ff3ea5', '#00e5ff', '#ffe600', '#8a5cff', '#3dff8a', '#ff7a00', '#ff3ea5'][i]}" opacity=".85"/>`).join('')}
    <path d="M330 0V70" stroke="#c9c9d9" stroke-width="2"/>
    <g transform="translate(330 104) scale(.8)"><circle r="42" fill="#b9bfd6"/>
      ${Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => `<rect x="${-36 + x * 12}" y="${-36 + y * 12}" width="10" height="10" fill="${(x + y) % 3 ? '#e8ecf8' : '#8f97b8'}" opacity=".9"/>`).join('')).join('')}
      <circle r="42" fill="none" stroke="#7d84a6" stroke-width="2"/>${face(0, 6, 1)}</g>
    ${[[250, 40, 9, '#fff'], [400, 120, 7, '#ffe600'], [270, 110, 6, '#00e5ff'], [395, 30, 8, '#ff3ea5']].map(([x, y, r, c]) => star(x, y, r, c)).join('')}
    <g transform="translate(230 150)"><rect x="-20" y="-8" width="40" height="34" rx="6" fill="#ff3ea5"/><rect x="-4" y="-8" width="8" height="34" fill="#ffe600"/>
      ${face(0, 10, .8)}<rect x="-14" y="-18" width="28" height="7" rx="3" fill="#ffe600"/></g>`,
  space: `
    ${Array.from({ length: 26 }, (_, i) => `<circle cx="${(i * 67) % 420}" cy="${(i * 41) % 150}" r="${i % 4 ? 1.2 : 2.2}" fill="#fff" opacity="${.4 + (i % 3) * .2}"/>`).join('')}
    <g transform="translate(340 70)"><ellipse rx="70" ry="14" fill="none" stroke="#ffc6ff" stroke-width="6" transform="rotate(-14)" opacity=".8"/>
      <circle r="40" fill="#8a5cff"/><path d="M-36 -12Q0 -2 38 -16" stroke="#b49cff" stroke-width="7" fill="none"/>${face(0, 8, 1)}
      <path d="M-70 4A70 14 0 0 0 68 -30" transform="rotate(-14)" stroke="#ffc6ff" stroke-width="6" fill="none"/></g>
    <g transform="translate(232 140) rotate(-35)"><path d="M0 -40Q16 -20 14 20H-14Q-16 -20 0 -40Z" fill="#f2f2f7"/>
      <circle cy="-8" r="8" fill="#5ec8ff" stroke="#c8102e" stroke-width="3"/><path d="M-14 6L-26 24H-14ZM14 6L26 24H14Z" fill="#ff5a6e"/>
      <path d="M-8 20Q0 48 8 20Z" fill="#ffb703"/><path d="M-4 20Q0 36 4 20Z" fill="#fff4b0"/></g>
    <path d="M0 200V184Q210 170 420 186V200Z" fill="#3b2a6b"/>${[[60, 190], [180, 186], [300, 192]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#2a1d52"/>`).join('')}`,
  candy: `
    <path d="M0 200V166Q100 140 210 164T420 150V200Z" fill="#ffd1e8"/>
    <path d="M120 200V182Q270 160 420 180V200Z" fill="#c8f1ff"/>
    ${[[300, 70, '#ff5fa2'], [370, 96, '#59d0ff']].map(([x, y, c]) => `<path d="M${x} ${y}V196" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
      <circle cx="${x}" cy="${y}" r="30" fill="${c}"/><path d="M${x} ${y}m-20 0a20 20 0 1 0 20 -20a14 14 0 1 1 -14 14a8 8 0 1 0 8 -8" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>`).join('')}
    <g transform="translate(220 152)"><circle r="30" fill="#f0b46a"/><circle r="24" fill="#ff8cc6"/><circle r="9" fill="#ffd1e8"/>
      ${Array.from({ length: 9 }, (_, i) => `<rect x="-2" y="-20" width="4" height="8" rx="2" fill="${['#fff', '#59d0ff', '#ffe066'][i % 3]}" transform="rotate(${i * 40}) translate(0 2)"/>`).join('')}${face(0, -2, .7)}</g>
    <g transform="translate(150 178)"><rect x="-16" y="-10" width="32" height="20" rx="10" fill="#7ee0a3"/><path d="M-16 0L-28 -9V9ZM16 0L28 -9V9Z" fill="#7ee0a3"/></g>`,
  ocean: `
    <path d="M0 200V170Q60 160 120 172T240 168T420 172V200Z" fill="#f2d49a"/>
    ${[[250, 196, 50], [270, 196, 70], [400, 196, 60]].map(([x, y, h]) => `<path d="M${x} ${y}Q${x - 12} ${y - h / 2} ${x} ${y - h}Q${x + 10} ${y - h / 2} ${x + 4} ${y}" stroke="#2fbf71" stroke-width="6" fill="none" stroke-linecap="round"/>`).join('')}
    <g transform="translate(330 84)"><path d="M-40 0Q0 -38 40 0Q0 38 -40 0Z" fill="#ff8a3d"/><path d="M38 0L64 -20V20Z" fill="#ff8a3d"/>
      <path d="M-6 -28V28M10 -22V22" stroke="#fff" stroke-width="7"/>${face(-18, -2, .8)}</g>
    <g transform="translate(210 150)"><path d="M-22 10Q-22 -22 0 -24Q22 -22 22 10Z" fill="#ff6f91"/>
      ${[-16, -8, 0, 8, 16].map(x => `<path d="M${x} 8Q${x - 4} 24 ${x + 2} 34" stroke="#ff6f91" stroke-width="5" fill="none" stroke-linecap="round"/>`).join('')}${face(0, -4, .8)}</g>
    <g transform="translate(150 182)">${star(0, 0, 14, '#ffcf4a')}</g>`
};

const PARTICLE = {
  winter: (i) => `<i style="--w:${4 + (i % 4) * 2}px;--c:#fff;--r:50%"></i>`,
  spring: (i) => `<i style="--w:${8 + (i % 3) * 3}px;--h:${5 + (i % 3) * 2}px;--c:${i % 2 ? '#ffc2d6' : '#fff'};--r:60% 0"></i>`,
  summer: (i) => `<i style="--w:${5 + (i % 3) * 2}px;--c:${i % 2 ? '#fff6c4' : '#fff'};--r:50%"></i>`,
  autumn: (i) => `<i style="--w:${10 + (i % 3) * 3}px;--h:${7 + (i % 3) * 2}px;--c:${['#e2552c', '#f2a03a', '#f2b134'][i % 3]};--r:0 70%"></i>`,
  disco: (i) => `<i class="spark" style="--w:${8 + (i % 3) * 4}px;--c:${['#ff3ea5', '#00e5ff', '#ffe600', '#fff'][i % 4]}"></i>`,
  space: (i) => `<i style="--w:${2 + (i % 3)}px;--c:#fff;--r:50%"></i>`,
  candy: (i) => `<i style="--w:${8 + (i % 3) * 2}px;--h:${4 + (i % 2) * 2}px;--c:${['#ff5fa2', '#59d0ff', '#ffe066', '#7ee0a3'][i % 4]};--r:4px"></i>`,
  ocean: (i) => `<i style="--w:${5 + (i % 4) * 3}px;--c:transparent;--r:50%;border:2px solid rgba(255,255,255,.7)"></i>`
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
    bg: ['#fffaf5', '#17100b'], soft: ['#fbeee2', '#2c1d13'], line: ['#efdcc9', '#47301f'], link: ['#a03d14', '#ffad7a'] } },
  disco: { up: false, fun: true, c: { band: '#5b1fa8', band2: '#d81b7f', accent: '#ffe600', accentInk: '#2a1d00',
    bg: ['#fdf9ff', '#120a1c'], soft: ['#f3e9ff', '#241536'], line: ['#e3d2f7', '#3d2758'], link: ['#7a2bd6', '#e0a8ff'] } },
  space: { up: true, fun: true, c: { band: '#1b1450', band2: '#4b2fa8', accent: '#7ff0ff', accentInk: '#0a1a2a',
    bg: ['#f7f8ff', '#090b1a'], soft: ['#e9ecff', '#151a35'], line: ['#d4daf5', '#283057'], link: ['#3b3bd1', '#9fb2ff'] } },
  candy: { up: false, fun: true, c: { band: '#ff4f9a', band2: '#2fb9f0', accent: '#ffe066', accentInk: '#2a2000',
    bg: ['#fffafd', '#1a0d15'], soft: ['#ffe9f4', '#2e1724'], line: ['#fbd2e6', '#4a2738'], link: ['#d4207a', '#ff9fd0'] } },
  ocean: { up: true, fun: true, c: { band: '#0a6f9e', band2: '#0aa39a', accent: '#ffcf4a', accentInk: '#2a1d00',
    bg: ['#f5fdff', '#06141a'], soft: ['#dff5fb', '#0f2a33'], line: ['#c6e8f1', '#1d4552'], link: ['#076a8f', '#6fe0f5'] } }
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
    autumn: '<path d="M0 -20C-20 -26 -18 -48 2 -46C4 -36 4 -28 0 -20Z" fill="#e2552c"/><path d="M0 -20C18 -30 24 -44 8 -46C6 -36 4 -28 0 -20Z" fill="#f2b134"/>',
    disco: '<circle cy="-30" r="14" fill="#c9cfe6"/><path d="M-14 -30H14M0 -44V-16M-10 -40L10 -20M10 -40L-10 -20" stroke="#8f97b8" stroke-width="2"/>',
    space: '<path d="M-26 -18Q0 -50 26 -18Z" fill="#5ec8ff" opacity=".6" stroke="#fff" stroke-width="3"/><path d="M0 -44V-54" stroke="#fff" stroke-width="3"/><circle cy="-56" r="4" fill="#ff5a6e"/>',
    candy: '<path d="M0 -20V-46" stroke="#fff" stroke-width="5"/><circle cy="-50" r="12" fill="#ff5fa2"/><path d="M-6 -50a6 6 0 1 0 6 -6" stroke="#fff" stroke-width="3" fill="none"/>',
    ocean: '<ellipse cx="0" cy="-22" rx="30" ry="6" fill="#ffcf4a"/><path d="M-14 -22Q-12 -40 0 -40Q12 -40 14 -22Z" fill="#ff6f91"/>'
  }[id] || '';
  return `<svg class="mascot" viewBox="-50 -60 100 110" aria-hidden="true">
    <rect x="-34" y="-16" width="68" height="58" rx="8" fill="var(--accent)"/><rect x="-7" y="-16" width="14" height="58" fill="var(--band)"/>
    ${face(0, 14, 1.2)}${hat}</svg>`;
}
