// Kids' mode: a full-screen picture catalogue a child taps to build their own list.
// A grown-up opens it (signed in as themselves); the child never sees surprises, who is
// getting what, or anything they did not pick. Leaving needs a long press.

// [emoji, english, french, category, interests]
const RAW = [
  ['🧸', 'Cuddly toy', 'Peluche', 'toys', 'toys'],
  ['🧱', 'Building blocks', 'Jeu de construction', 'toys', 'toys'],
  ['🚂', 'Toy train', 'Petit train', 'toys', 'toys'],
  ['🚗', 'Toy cars', 'Petites voitures', 'toys', 'toys'],
  ['🪆', 'Doll', 'Poupée', 'toys', 'toys'],
  ['🤖', 'Robot', 'Robot', 'toys', 'toys tech'],
  ['🦖', 'Dinosaurs', 'Dinosaures', 'toys', 'toys animals'],
  ['🏰', 'Castle with figures', 'Château et figurines', 'toys', 'toys'],
  ['🚀', 'Space rocket', 'Fusée', 'toys', 'toys science'],
  ['🧩', 'Puzzle', 'Puzzle', 'toys', 'boardgames toys'],
  ['🎲', 'Board game', 'Jeu de société', 'toys', 'boardgames'],
  ['🪀', 'Yo-yo', 'Yo-yo', 'toys', 'toys'],
  ['🎮', 'Video game', 'Jeu vidéo', 'toys', 'gaming'],
  ['🚲', 'Bike', 'Vélo', 'outside', 'cycling toys'],
  ['🛴', 'Scooter', 'Trottinette', 'outside', 'toys sport'],
  ['🛼', 'Roller skates', 'Rollers', 'outside', 'sport'],
  ['⚽', 'Football', 'Ballon de foot', 'outside', 'sport'],
  ['🏀', 'Basketball hoop', 'Panier de basket', 'outside', 'sport'],
  ['🪁', 'Kite', 'Cerf-volant', 'outside', 'toys outdoors'],
  ['🛷', 'Sled', 'Luge', 'outside', 'outdoors'],
  ['🏕️', 'Play tent', 'Tente', 'outside', 'outdoors'],
  ['🔦', 'Explorer kit', "Kit d'explorateur", 'outside', 'outdoors science'],
  ['🏊', 'Swimming goggles and toys', 'Lunettes et jeux de piscine', 'outside', 'sport'],
  ['🎨', 'Paints', 'Peinture', 'create', 'art'],
  ['🖍️', 'Crayons and colouring book', 'Crayons et coloriages', 'create', 'art'],
  ['✂️', 'Craft kit', 'Kit de bricolage', 'create', 'crafts'],
  ['📿', 'Bead kit', 'Perles à enfiler', 'create', 'crafts'],
  ['🧶', 'Knitting or sewing kit', 'Kit tricot ou couture', 'create', 'crafts'],
  ['🎹', 'Keyboard', 'Piano', 'create', 'music'],
  ['🥁', 'Drum', 'Tambour', 'create', 'music'],
  ['🎸', 'Guitar', 'Guitare', 'create', 'music'],
  ['🎤', 'Karaoke microphone', 'Micro karaoké', 'create', 'music'],
  ['📷', 'Camera', 'Appareil photo', 'create', 'photography'],
  ['📚', 'Books', 'Livres', 'learn', 'reading'],
  ['📖', 'Comics', 'BD', 'learn', 'reading'],
  ['🧪', 'Science kit', 'Kit de science', 'learn', 'science'],
  ['🔬', 'Microscope', 'Microscope', 'learn', 'science'],
  ['🔭', 'Telescope', 'Télescope', 'learn', 'science'],
  ['🧲', 'Magnet set', 'Jeu d’aimants', 'learn', 'science'],
  ['🌍', 'Globe', 'Globe', 'learn', 'travel'],
  ['⌚', 'Watch', 'Montre', 'learn', 'fashion'],
  ['🐠', 'Aquarium', 'Aquarium', 'animals', 'animals'],
  ['🌱', 'Gardening kit', 'Kit de jardinage', 'animals', 'gardening'],
  ['🐴', 'Pony ride', 'Balade à poney', 'animals', 'animals experiences'],
  ['🦁', 'Trip to the zoo', 'Sortie au zoo', 'animals', 'animals experiences'],
  ['🎢', 'Theme park', "Parc d'attractions", 'animals', 'experiences'],
  ['🎬', 'Cinema', 'Cinéma', 'animals', 'movies experiences'],
  ['🎒', 'Backpack', 'Sac à dos', 'more', 'fashion'],
  ['🧦', 'Funny socks', 'Chaussettes rigolotes', 'more', 'fashion'],
  ['👕', 'Cool T-shirt', 'T-shirt trop cool', 'more', 'fashion'],
  ['🌙', 'Night light', 'Veilleuse', 'more', 'home'],
  ['🍫', 'Chocolate', 'Chocolat', 'more', ''],
  ['🍭', 'Sweets', 'Bonbons', 'more', '']
];
export const KID_IDEAS = RAW.map(([e, en, fr, cat, tags]) => ({ e, en, fr, cat, tags: tags.split(' ').filter(Boolean) }));
const CATS = [['all', '⭐'], ['toys', '🧸'], ['outside', '⚽'], ['create', '🎨'], ['learn', '📚'], ['animals', '🦁'], ['more', '🎁']];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

let K = null;   // { person, ctx, cat, speak }

// ctx: { t, lang(), me, items(), act(name, args), confetti(n, at), store }
export function openKids(person, ctx) {
  K = { person, ctx, cat: 'all', speak: ctx.store.get('kidsSpeak') !== 0 };
  let box = document.getElementById('kids');
  if (!box) {
    box = document.createElement('div');
    box.id = 'kids';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    document.body.appendChild(box);
    box.addEventListener('click', onClick);
    box.addEventListener('submit', onSubmit);
    box.addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault(); });
  }
  box.hidden = false;
  document.documentElement.classList.add('kidsOn');
  draw();
  box.querySelector('h2')?.focus();
}

// the child's own wishes only: ones they can see, not given, never surprises
const wishes = () => K.ctx.items().filter(i => (i.recipient_id === K.person.id || (i.also_for || []).includes(K.person.id)) && i.visible && !i.given_at && !i.archived);
const name = x => (K.ctx.lang() === 'fr' ? x.fr : x.en);
// a picture counts as picked only when the wish is exactly that picture (not "a red bike" for Bike)
const has = x => wishes().find(i => [x.en, x.fr].some(n => fold(i.title) === fold(n)));

function say(text) {
  if (!K.speak || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = K.ctx.lang() === 'fr' ? 'fr-FR' : 'en-GB'; u.rate = .95; u.pitch = 1.15;
  speechSynthesis.speak(u);
}

function draw() {
  const { t } = K.ctx, box = document.getElementById('kids'), list = wishes();
  const tiles = KID_IDEAS.filter(x => K.cat === 'all' || x.cat === K.cat);
  box.innerHTML = `
  <div class="kHead">
    <h2 tabindex="-1">${t('kidsTitle', { name: esc(K.person.name) })}</h2>
    <button type="button" class="kBtn" data-k="speak" aria-pressed="${K.speak}" aria-label="${t('kidsSpeak')}">${K.speak ? '🔊' : '🔇'}</button>
    <button type="button" class="kBtn kExit" data-k="exit">🔒 <span>${t('kidsExit')}</span><i></i></button>
  </div>
  <p class="kHint">${t('kidsHint')}</p>
  <div class="kCats" role="tablist">${CATS.map(([c, e]) => `<button type="button" role="tab" data-k="cat" data-c="${c}" aria-selected="${c === K.cat}" aria-label="${t('kidsCat_' + c)}">${e}<small>${t('kidsCat_' + c)}</small></button>`).join('')}</div>
  <div class="kGrid">${tiles.map((x, n) => {
    const on = has(x);
    return `<button type="button" class="kTile${on ? ' on' : ''}" data-k="tile" data-n="${KID_IDEAS.indexOf(x)}" aria-pressed="${!!on}"><span class="kE">${x.e}</span><span class="kN">${esc(name(x))}</span>${on ? '<span class="kTick">💖</span>' : ''}</button>`;
  }).join('')}</div>
  <form class="kOwn"><label for="kOwnIn">${t('kidsOwn')}</label><div><input id="kOwnIn" maxlength="80" autocomplete="off" placeholder="${t('kidsOwnPh')}"><button type="submit" class="kBtn">➕</button></div></form>
  <h3>${t('kidsMine', { n: list.length })}</h3>
  <div class="kMine">${list.map(i => `<div class="kWish">
      <span class="kWt">${esc(i.title)}</span>
      <span class="kStars" role="group" aria-label="${t('kidsHowMuch')}">${[3, 2, 1].map((s, k) => `<button type="button" data-k="star" data-id="${esc(i.id)}" data-p="${s}" aria-label="${'⭐'.repeat(k + 1)}"${i.added_by_id === K.ctx.me() ? '' : ' disabled'}>${(4 - i.priority) > k ? '⭐' : '☆'}</button>`).join('')}</span>
      ${i.added_by_id === K.ctx.me() ? `<button type="button" class="kDel" data-k="del" data-id="${esc(i.id)}" aria-label="${t('remove')}">🗑️</button>` : ''}
    </div>`).join('') || `<p class="kHint">${t('kidsNone')}</p>`}</div>`;
}

async function add(title, tags, at) {
  const r = await K.ctx.act('save_item', { p_id: null, p_recipient: K.person.id, p_title: title, p_url: null, p_image_url: null, p_price: null,
    p_notes: K.ctx.t('kidsPicked'), p_priority: 2, p_tags: tags, p_shop: null, p_city: null, p_occasion: null, p_visible: true });
  if (r === false) return;
  K.ctx.confetti(30, at); say(K.ctx.t('kidsYay'));
  draw();
}

async function onClick(e) {
  const b = e.target.closest('[data-k]'); if (!b || b.disabled) return;
  const k = b.dataset.k, at = { x: e.clientX, y: e.clientY };
  if (k === 'cat') { K.cat = b.dataset.c; say(b.querySelector('small').textContent); return draw(); }
  if (k === 'speak') { K.speak = !K.speak; K.ctx.store.set('kidsSpeak', K.speak ? null : 0); return draw(); }
  if (k === 'exit') return;    // handled by the long press below
  if (k === 'tile') {
    const x = KID_IDEAS[+b.dataset.n], on = has(x);
    say(name(x));
    if (on) {
      if (on.added_by_id !== K.ctx.me()) return;
      if ((await K.ctx.act('delete_item', { p_id: on.id })) !== false) draw();
      return;
    }
    return add(`${x.e} ${name(x)}`, x.tags, at);
  }
  const it = wishes().find(i => i.id === b.dataset.id); if (!it) return;
  if (k === 'del') { if ((await K.ctx.act('delete_item', { p_id: it.id })) !== false) draw(); return; }
  if (k === 'star') {
    const r = await K.ctx.act('save_item', { p_id: it.id, p_recipient: it.recipient_id, p_title: it.title, p_url: it.url, p_image_url: it.image_url, p_price: it.price,
      p_notes: it.notes, p_priority: +b.dataset.p, p_tags: it.tags, p_shop: it.shop, p_city: it.city, p_occasion: it.occasion_id, p_visible: true });
    if (r !== false) { say(K.ctx.t(+b.dataset.p === 1 ? 'kidsLove' : 'kidsOk')); draw(); }
  }
}
async function onSubmit(e) {
  e.preventDefault();
  const v = document.getElementById('kOwnIn').value.trim();
  if (v.length < 2) return;
  const r = document.getElementById('kOwnIn').getBoundingClientRect();
  await add('✏️ ' + v, [], { x: r.left + r.width / 2, y: r.top });
}

// grown-ups leave with a long press (1.5 s), so a child cannot leave by accident
let hold = null;
function startHold(e) {
  const b = e.target.closest('.kExit'); if (!b) return;
  e.preventDefault();
  b.classList.add('holding');
  hold = setTimeout(close, 1500);
}
function stopHold() { clearTimeout(hold); document.querySelector('#kids .kExit')?.classList.remove('holding'); }
addEventListener('pointerdown', e => { if (K && e.target.closest?.('#kids .kExit')) startHold(e); });
addEventListener('pointerup', stopHold); addEventListener('pointercancel', stopHold);
addEventListener('keydown', e => { if (K && e.key === 'Enter' && e.target.closest?.('#kids .kExit')) { e.preventDefault(); if (!e.repeat) startHold(e); } });
addEventListener('keyup', e => { if (e.key === 'Enter') stopHold(); });

function close() {
  stopHold();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  const box = document.getElementById('kids'); if (box) box.hidden = true;
  document.documentElement.classList.remove('kidsOn');
  const done = K.ctx.onClose; K = null; done?.();
}
