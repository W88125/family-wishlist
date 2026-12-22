import { makeBackend } from './backend.js';
import { t, getLang, setLang, applyStatic } from './i18n.js';
import { THEMES, seasonFor, applyTheme, mascot } from './themes.js';
import { IDEAS, TAGS, tagLabel, autoTags } from './ideas.js';
import { lookupSeries, lookupBook } from './lookup.js';
import { parseNotes } from './quickadd.js';
import { initFun, confetti, drawSparkles, greet } from './fun.js';
import { openKids } from './kids.js';
import { rankIdeas, SET_ASIDE } from './recs.js';
import { initUpdates } from './update.js';
import { PLATFORMS, platform, searchLinks, mapsLink } from './platforms.js';

const C = window.WISHLIST_CONFIG || {};
const api = makeBackend(C);
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('wl2.' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('wl2.' + k) : localStorage.setItem('wl2.' + k, JSON.stringify(v)); } catch {} }
};

const S = {
  me: null, people: [], items: [], series: [], openSer: {}, occasions: [], config: {},
  view: store.get('view'), shopCity: store.get('shopCity') || '',
  f: { q: '', sort: 'priority', occ: '', shop: '', city: '', avail: false },
  histPerson: '', recOffset: 0, ai: {}, photo: null
};
const SPECIAL = ['pool', 'shopping', 'history', 'family'];

/* ---------------- small helpers ---------------- */
const locale = () => (getLang() === 'fr' ? 'fr-FR' : 'en-GB');
function money(v) {
  if (v == null || v === '') return '';
  try { return new Intl.NumberFormat(locale(), { style: 'currency', currency: C.currency || 'EUR', maximumFractionDigits: +v % 1 ? 2 : 0 }).format(+v); }
  catch { return String(v); }
}
const pad = n => String(n).padStart(2, '0');
const isoD = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const fmtDate = s => parseD(s).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
const daysUntil = s => Math.round((parseD(s) - today0()) / 864e5);
const fold = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const num = v => (v === '' || v == null ? null : Math.round(+v * 100) / 100);
const normUrl = u => { u = (u || '').trim(); return u && !/^https?:\/\//i.test(u) ? 'https://' + u : u; };
const safeImg = u => u && (/^https:\/\//i.test(u) || (api.kind === 'demo' && /^data:image\//.test(u)));

const P = id => S.people.find(p => p.id === id);
const nameOf = id => P(id)?.name || t('someone');
const raised = i => i.contributions.reduce((s, c) => s + +c.amount, 0);
const myShare = i => i.contributions.find(c => c.person_id === S.me);
// taking a gift together: whoever took it plus the people buying it with them
const takers = i => i.claimed_by_id ? [i.claimed_by_id, ...(i.with_ids || [])] : [];
const takesPart = i => takers(i).includes(S.me);
const givers = i => i.given_by_ids?.length ? i.given_by_ids : i.given_by_id ? [i.given_by_id] : [];
// "you, Mum and Dad"
const namesList = ids => {
  const n = ids.map(id => id === S.me ? t('you') : nameOf(id));
  return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + n[n.length - 1];
};
const canManage = id => id === S.me || (P(id) && !P(id).linked);
const platforms = () => S.config.platforms || [];
const cities = () => S.config.cities || [];
const shopCity = () => S.shopCity || P(S.me)?.city || cities()[0] || '';
const shopName = s => (s ? platform(s)?.id === 'local' ? t('localShop') : platform(s)?.name || s : '');
const themeChoice = () => store.get('theme') || 'auto';
const season = () => (themeChoice() === 'auto' ? seasonFor() : themeChoice());

/* similar titles, for "already given" warnings and matching */
const STOP = new Set('the and for with from set kit new pair big small des les une pour avec sur dans aux par'.split(' '));
const words = s => fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w));
function similar(a, b) {
  const A = [...new Set(words(a))], B = [...new Set(words(b))];
  if (!A.length || !B.length) return false;
  const hit = A.filter(w => B.some(x => x === w || (Math.min(x.length, w.length) > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
  return hit / Math.min(A.length, B.length) >= 0.6;
}
// a gift can be for several people (recipient_id plus also_for)
const forsOf = i => i.recipient_id ? [i.recipient_id, ...(i.also_for || []).filter(x => x !== i.recipient_id)] : [];
const isFor = (i, pid) => forsOf(i).includes(pid);
const historyFor = pid => S.items.filter(i => i.given_at && isFor(i, pid));
const pastMatch = (pid, title, except) => historyFor(pid).find(h => h.id !== except && similar(h.title, title));

/* occasions, birthdays included */
function occasionsAll() {
  const list = S.occasions.map(o => ({ ...o, real: true }));
  const now = today0();
  for (const p of S.people) if (p.birthday) {
    const b = parseD(p.birthday);
    const d = new Date(now.getFullYear(), b.getMonth(), b.getDate());
    if (d < now) d.setFullYear(d.getFullYear() + 1);
    list.push({ id: 'bday:' + p.id, name: t('birthdayOf', { name: p.name }), date: isoD(d), person_id: p.id, bday: true });
  }
  return list.sort((a, b) => a.date.localeCompare(b.date));
}
const nextOccasion = () => occasionsAll().find(o => daysUntil(o.date) >= 0);

/* ---------------- matching and recommendations ---------------- */
const itemTags = i => [...new Set([...(i.tags || []).filter(x => TAGS[x]), ...autoTags(i.title)])];
// interests people typed themselves match on the words of the title
function ownHits(p, ...titles) {
  const toks = new Set(titles.flatMap(s => fold(s).split(/[^a-z0-9]+/).filter(Boolean)));
  return p.interests.filter(x => {
    if (TAGS[x]) return false;
    const w = words(x).length ? words(x) : fold(x).split(/[^a-z0-9]+/).filter(Boolean);
    return w.length && w.every(k => toks.has(k) || [...toks].some(y => Math.min(k.length, y.length) > 3 && (y.startsWith(k) || k.startsWith(y))));
  });
}
function matchScore(p, tags, price, title) {
  const hits = [...tags.filter(x => p.interests.includes(x)), ...ownHits(p, title)];
  let s = hits.length * 3;
  if (tags.includes('toys')) s += ['baby', 'kid'].includes(p.age_group) ? 2 : -3;
  if (price != null && p.budget != null) s += price <= p.budget ? 1 : -2;
  if (pastMatch(p.id, title)) s -= 6;
  if (S.items.some(i => !i.given_at && isFor(i, p.id) && similar(i.title, title))) s -= 4;
  return { p, s, hits };
}
const matchesFor = i => S.people.map(p => matchScore(p, itemTags(i), i.price, i.title)).filter(m => m.s > 0 && m.hits.length).sort((a, b) => b.s - a.s).slice(0, 3);

const AGE = { baby: 'b', kid: 'k', teen: 't', adult: 'a', senior: 's' };
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const ownedIdeas = p => p.owned_ideas || [];
// the next occasion for this person: their birthday or one for everyone
const nextFor = pid => occasionsAll().find(o => daysUntil(o.date) >= 0 && (!o.person_id || o.person_id === pid));
const rankFor = pid => rankIdeas(P(pid), { items: S.items, people: S.people, occasion: nextFor(pid), similar,
  familySize: S.people.filter(x => x.list_shown !== false).length, today: new Date() }).filter(o => o.s > -4);
function recommend(pid) {
  const all = rankFor(pid);
  const start = all.length ? S.recOffset % all.length : 0;
  return [...all.slice(start), ...all.slice(0, start)].slice(0, 6);
}

/* ---------------- UI plumbing ---------------- */
let toastTimer;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3400);
}
const ERRS = ['code_short', 'code_taken', 'last_admin', 'bad_code', 'too_many', 'bad_pin', 'pin_locked', 'pin_format', 'not_joined', 'already_claimed', 'not_allowed', 'name_taken', 'name_required', 'ai_limit', 'ai_not_configured', 'ai_refused', 'ai_busy', 'ai_error', 'preview_unavailable', 'bad_settings'];
function fail(e) {
  const key = ERRS.find(k => String(e?.message).includes(k));
  toast(key ? t('err_' + key) : t('err_network'));
  console.error(e);
  if (key === 'not_joined') show('join');
}

function show(screen) {
  for (const id of ['join', 'main']) $('#' + id).hidden = id !== screen;
  $('#tabs').hidden = screen !== 'main';
  $('#meBox').hidden = screen !== 'main';
  if (screen === 'join') { joinStep('code'); }
}

function applyState(st) {
  Object.assign(S, { groups: st.groups || [], me: st.me, people: st.people, items: st.items, series: st.series || [], occasions: st.occasions, config: st.config || {} });
}
async function reload() {
  const st = await api.state();
  if (!st) return show('join');
  applyState(st); show('main'); render();
}
async function act(fn, args, okMsg) {
  try { const r = await api.call(fn, args); await reload(); if (okMsg) toast(okMsg); return r ?? true; }
  catch (e) { fail(e); try { await reload(); } catch {} return false; }
}

let dlgSubmit = null;
function openDialog(title, body, onSubmit, saveLabel) {
  $('#dlgTitle').textContent = title;
  $('#dlgBody').innerHTML = body;
  $('#dlgSave').textContent = saveLabel || t('save');
  $('#dlgCancel').textContent = t('cancel');
  $('#dlgCancel').hidden = false;
  dlgSubmit = onSubmit;
  $('#dlg').showModal();
  $('#dlgBody').querySelector('input:not([type=checkbox]):not([type=file]),select,textarea')?.focus();
}
$('#dlgForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!dlgSubmit) return;
  const b = $('#dlgSave'); b.disabled = true;
  try { if ((await dlgSubmit()) !== false) $('#dlg').close(); } finally { b.disabled = false; }
});
$('#dlgCancel').addEventListener('click', () => $('#dlg').close());

/* ---------------- install guide ---------------- */
let installEvt = null;                       // Android / computer Chrome: install in one tap
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installNow')?.removeAttribute('hidden'); });
addEventListener('appinstalled', () => { installEvt = null; store.set('installSeen', true); });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function deviceKind() {
  const ua = navigator.userAgent;
  if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|WhatsApp|Line\/|Snapchat|TikTok|wv\)/i.test(ua)) return 'inapp';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}
const ICON = {
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 11v9h14v-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};
function installGuide() {
  const kind = deviceKind(), tabs = ['ios', 'android', 'desktop'];
  const steps = k => ({
    ios: [t('iosStep1', { icon: ICON.share }), t('iosStep2', { icon: ICON.plus }), t('iosStep3')],
    android: [t('andStep1', { icon: ICON.dots }), t('andStep2'), t('andStep3')],
    desktop: [t('deskStep1'), t('deskStep2')]
  })[k].map(s => `<li><span>${s}</span></li>`).join('');
  openDialog(t('installTitle'), `
    <div class="install">
      <img src="icons/icon-192.png" alt="" width="72" height="72">
      <p>${t('installIntro')}</p>
      ${kind === 'inapp' ? `<p class="warn">${t('inAppNote', { icon: ICON.dots })}</p>` : ''}
      <button type="button" id="installNow" class="btn"${installEvt ? '' : ' hidden'}>${t('installNow')}</button>
      <div class="segs" role="tablist">${tabs.map(k => `<button type="button" role="tab" data-k="${k}" aria-selected="${k === (kind === 'inapp' ? 'ios' : kind)}">${t('dev_' + k)}</button>`).join('')}</div>
      ${tabs.map(k => `<ol class="steps" data-k="${k}"${k === (kind === 'inapp' ? 'ios' : kind) ? '' : ' hidden'}>${steps(k)}</ol>`).join('')}
      <p class="note">${t('installAfter')}</p>
      <label class="check"><input type="checkbox" id="installHide"${store.get('installSeen') ? ' checked' : ''}> ${t('installHide')}</label>
    </div>`, () => { store.set('installSeen', $('#installHide').checked || null); return true; }, t('gotIt'));
  $('#dlgCancel').textContent = t('later');
  $('#dlgCancel').addEventListener('click', () => store.set('installSeen', $('#installHide')?.checked || null), { once: true });
  $('#dlgBody .segs').addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    document.querySelectorAll('#dlgBody .segs button').forEach(x => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('#dlgBody .steps').forEach(x => x.hidden = x.dataset.k !== b.dataset.k);
  });
  $('#installNow').addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt(); const { outcome } = await installEvt.userChoice; installEvt = null;
    if (outcome === 'accepted') { store.set('installSeen', true); $('#dlg').close(); toast(t('installedToast')); }
  });
}
// right after signing in on a phone or tablet, once per device, unless it already runs as the app
function maybeInstallGuide() {
  if (installed() || store.get('installSeen') || !matchMedia('(pointer: coarse)').matches) return;
  setTimeout(installGuide, 400);
}
$('#dlg').addEventListener('close', () => { S.photo = null; dlgSubmit = null; $('#dlg').classList.remove('side'); });

const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');
const tagToggles = (name, selected) => `<div class="toggles">${[...Object.keys(TAGS), ...selected.filter(x => !TAGS[x])].map(id =>
  `<label class="tog"><input type="checkbox" name="${name}" value="${esc(id)}"${selected.includes(id) ? ' checked' : ''}><span>${esc(tagLabel(id, getLang()))}</span></label>`).join('')}</div>`;
const checked = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(x => x.value);
const peopleOpts = (sel, extra = []) => opts([...extra, ...S.people.filter(p => p.list_shown !== false || p.id === sel).map(p => [p.id, p.id === S.me ? t('meName', { name: p.name }) : p.name])], sel);

/* ---------------- header and tabs ---------------- */
function renderHeader() {
  $('#familyTitle').textContent = t('title', { family: C.familyName || t('ourFamily') });
  document.title = $('#familyTitle').textContent;
  const o = S.me && nextOccasion();
  const n = o ? daysUntil(o.date) : null;
  $('#countdown').textContent = !o ? t('tagline') : n === 0 ? t('today', { name: o.name }) : n === 1 ? t('tomorrow', { name: o.name }) : t('daysUntil', { n, name: o.name });
  $('#meName').textContent = nameOf(S.me);
  $('#signOut').textContent = t('switchPerson');
  $('#langBtn').textContent = getLang() === 'fr' ? 'EN' : 'FR';
  $('#langBtn').setAttribute('aria-label', t('switchLang'));
  $('#seasonSel').innerHTML = opts([['auto', t('season_auto')], ...Object.keys(THEMES).map(k => [k, t('season_' + k)])], themeChoice());
  $('#seasonSel').setAttribute('aria-label', t('seasonLabel'));
}

function renderTabs() {
  const others = S.people.filter(p => p.id !== S.me);
  const toBuy = S.items.filter(i => !i.given_at && !i.archived && (takesPart(i) || myShare(i)) && !i.purchased).length
    + S.series.filter(s => !s.archived).reduce((n, s) => n + myVols(s).filter(g => !g.purchased).length, 0);
  const pool = S.items.filter(i => !i.recipient_id && !i.given_at).length;
  const tabs = [[S.me, t('myList')], ...others.map(p => [p.id, p.name]), ['pool', t('openIdeas'), pool], ['shopping', t('myShopping'), toBuy], ['history', t('history')], ['family', groupsLabel()]];
  $('#tabs').innerHTML = tabs.map(([id, label, c]) =>
    `<button type="button" data-view="${esc(id)}" aria-current="${id === S.view}">${esc(label)}${c ? `<span class="count">${c}</span>` : ''}</button>`).join('');
  // on a phone the tabs scroll sideways: keep the open one in sight
  const cur = $('#tabs [aria-current=true]'), bar = $('#tabs');
  if (cur && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = cur.offsetLeft - (bar.clientWidth - cur.offsetWidth) / 2;
  bar.classList.toggle('more', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4);
}

function render() {
  if (!P(S.view) && !SPECIAL.includes(S.view)) S.view = S.me;
  if (!S.greeted && P(S.me)) { S.greeted = true; greet(P(S.me)); setTimeout(maybePrefsPrompt, 900); }
  store.set('view', S.view);
  renderHeader();
  renderTabs();
  const v = S.view;
  if (S.selView !== v) { S.sel = null; S.selView = v; }      // selecting ends when you leave the list
  $('#view').innerHTML = v === 'pool' ? viewPool() : v === 'shopping' ? viewShopping() : v === 'history' ? viewHistory() : v === 'family' ? viewFamily() : viewPerson(v);
  if (v === 'family') loadFeedback();
  if (P(v)) { renderList(); renderRecs(); }
  else if (v === 'pool') renderSelBar();
  fillPhotos();
}

/* ---------------- automatic pictures ---------------- */
// A gift without a photo: the shop's own picture when it has a link (read once, kept on this
// device), a book cover for books, otherwise a colourful picture of its interest.
const TAG_ICON = { cooking: '🍳', coffee: '☕', tea: '🍵', wine: '🍷', reading: '📚', music: '🎵', gaming: '🎮', boardgames: '🎲',
  sport: '⚽', running: '👟', cycling: '🚲', outdoors: '🏕️', gardening: '🌱', travel: '✈️', art: '🎨', crafts: '🧶', photography: '📷',
  tech: '🎧', fashion: '👗', beauty: '💄', wellness: '🕯️', home: '🛋️', movies: '🎬', animals: '🐾', science: '🔭', diy: '🔧',
  yoga: '🧘', toys: '🧸', experiences: '🎟️' };
const ART_HUE = { cooking: 20, coffee: 30, tea: 95, wine: 340, reading: 210, music: 270, gaming: 250, boardgames: 45, sport: 140, running: 170,
  cycling: 190, outdoors: 120, gardening: 105, travel: 200, art: 300, crafts: 320, photography: 230, tech: 220, fashion: 330, beauty: 345,
  wellness: 280, home: 35, movies: 0, animals: 25, science: 240, diy: 15, yoga: 160, toys: 50, experiences: 310 };
const artOf = tags => { const tg = (tags || []).find(x => TAG_ICON[x]); return (TAG_ICON[tg] || '🎁') + '|' + (tg ? ART_HUE[tg] : 330); };
const artHtml = (art, auto = '') => { const [ic, h] = art.split('|');
  return `<div class="photo art" aria-hidden="true" data-art="${esc(art)}" style="--h:${+h}"${auto ? ` data-auto="${esc(auto)}"` : ''}><span>${ic}</span></div>`; };
const PIC = 'wl_pic:';
function picCached(key) {
  try { const v = JSON.parse(localStorage.getItem(PIC + key)); if (v && (v.u || Date.now() - v.t < 7 * 864e5)) return v; } catch {}
  return null;
}
// key to look a picture up with: the shop link, or the title of a book
const picKey = (url, title, tags) => url && /^https:\/\//i.test(url) ? url : !url && title && (tags || []).includes('reading') ? 'book:' + title : '';
function photoHtml(src, tags, url, title) {
  const art = artOf(tags);
  if (safeImg(src)) return `<img class="photo" src="${esc(src)}" alt="" loading="lazy" data-art="${art}">`;
  const key = picKey(url, title, tags), c = key && picCached(key);
  if (c?.u && safeImg(c.u)) return `<img class="photo" src="${esc(c.u)}" alt="" loading="lazy" data-art="${art}">`;
  return artHtml(art, key && !c ? key : '');
}
// a picture that does not load becomes the colourful one
document.addEventListener('error', e => {
  const im = e.target;
  if (im.tagName === 'IMG' && im.classList.contains('photo') && im.dataset.art) im.outerHTML = artHtml(im.dataset.art);
}, true);
async function findPic(key) {
  if (key.startsWith('book:')) {
    const r = await fetch('https://openlibrary.org/search.json?limit=1&fields=cover_i&q=' + encodeURIComponent(key.slice(5)), { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('lookup');
    const c = (await r.json()).docs?.[0]?.cover_i;
    return c ? `https://covers.openlibrary.org/b/id/${c}-M.jpg` : null;
  }
  if (!api.features.preview || api.kind === 'demo') throw new Error('preview_unavailable');
  const r = await api.linkPreview(key);
  return r && !r.error && safeImg(r.image) ? r.image : null;
}
const picQueue = new Set(); let picBusy = 0, picBudget = 30;      // at most 30 look-ups per visit, 2 at a time
function fillPhotos() {
  document.querySelectorAll('.photo.art[data-auto]').forEach(el => picQueue.add(el.dataset.auto));
  while (picBusy < 2 && picQueue.size && picBudget > 0) {
    const key = picQueue.values().next().value; picQueue.delete(key);
    if (picCached(key)) continue;
    picBusy++; picBudget--;
    findPic(key).then(u => {
      try { localStorage.setItem(PIC + key, JSON.stringify({ u, t: Date.now() })); } catch {}
      if (u) document.querySelectorAll('.photo.art[data-auto]').forEach(el => {
        if (el.dataset.auto === key) el.outerHTML = `<img class="photo" src="${esc(u)}" alt="" data-art="${esc(el.dataset.art)}">`;
      });
      else document.querySelectorAll('.photo.art[data-auto]').forEach(el => { if (el.dataset.auto === key) delete el.dataset.auto; });
    }).catch(() => {}).finally(() => { picBusy--; fillPhotos(); });
  }
}

/* ---------------- similar ideas ---------------- */
function similarDialog(i) {
  const pid = i.recipient_id && P(i.recipient_id) ? i.recipient_id : S.me, base = itemTags(i), l = getLang();
  const found = !base.length ? [] : rankFor(pid)
    .map(o => ({ ...o, ov: o.x.tags.filter(tg => base.includes(tg)).length }))
    .filter(o => o.ov && !similar(i.title, o.x.en) && !similar(i.title, o.x.fr))
    .sort((a, b) => (b.ov * 3 + b.s) - (a.ov * 3 + a.s)).slice(0, 6);
  openDialog(t('similarTitle', { title: i.title }), found.length ? `<ul class="simList">${found.map((o, k) => `<li>
      ${photoHtml(o.x.img, o.x.tags, null, '')}
      <div><b>${esc(o.x[l])}</b><span class="meta"><span class="price">${o.x.min === o.x.max ? esc(money(o.x.min)) : `${esc(money(o.x.min))} – ${esc(money(o.x.max))}`}</span>${o.x.shop ? ` · ${o.x.url ? `<a href="${esc(o.x.url)}" target="_blank" rel="noopener noreferrer">${esc(o.x.shop)}</a>` : esc(o.x.shop)}` : ''}</span></div>
      <button type="button" class="btn ghost small" data-k="${k}">${t('addThis')}</button></li>`).join('')}</ul>`
    : `<p class="note">${t('noSimilar')}</p>`, () => true, t('done'));
  $('#dlgCancel').hidden = true;
  $('#dlgBody .simList')?.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const x = found[+b.dataset.k].x;
    itemDialog(null, { recipient: i.recipient_id || '', title: x[l], price: x.min, url: x.url || '', shop: x.shop || '', image: x.img || null, tags: x.tags });
  });
}

/* ---------------- book info ---------------- */
// looks the title up as a book; whoever added the idea can then mark it as one (Reading interest, cover, author in the notes)
async function bookDialog(i) {
  const own = i.added_by_id === S.me;
  openDialog(t('bookInfo'), `<p class="note" role="status">${t('bookLooking')}</p>`, () => true, t('done'));
  $('#dlgCancel').hidden = true;
  let found;
  try { found = await lookupBook(i.title); } catch { found = null; }
  if (!$('#dlg').open) return;
  if (!found) { $('#dlgBody').innerHTML = `<p class="warn">${t('bookFailed')}</p>`; return; }
  if (!found.length) { $('#dlgBody').innerHTML = `<p class="note">${t('bookNone')}</p>`; return; }
  const short = x => x.length > 320 ? x.slice(0, 320).replace(/\s+\S*$/, '') + '…' : x;
  $('#dlgBody').innerHTML = `<ul class="simList bookList">${found.map((b, k) => `<li>
      ${photoHtml(b.image, ['reading'], null, '')}
      <div><b>${esc(b.title)}</b><span class="meta">✍️ ${esc(b.author)}${b.year ? ' · ' + b.year : ''}${b.pages ? ' · ' + t('bookPages', { n: b.pages }) : ''}</span>
        ${b.about ? `<p class="note">${esc(short(b.about))}</p>` : ''}
        <a href="${esc(b.link)}" target="_blank" rel="noopener noreferrer">${t('bookMore')}</a></div>
      ${own ? `<button type="button" class="btn ghost small" data-k="${k}">${t('bookThis')}</button>` : ''}</li>`).join('')}</ul>
    <p class="note">${t(own ? 'bookNote' : 'bookNoteOther')}</p>`;
  $('#dlgBody .bookList').addEventListener('click', async e => {
    const btn = e.target.closest('button[data-k]'); if (!btn) return;
    const b = found[+btn.dataset.k], tags = [...new Set([...(i.tags || []), 'reading'])];
    const who = '✍️ ' + b.author, notes = (i.notes || '').includes(b.author) ? i.notes || '' : [who, i.notes].filter(Boolean).join('\n');
    btn.disabled = true;
    const ok = await act('save_item', { p_id: i.id, p_recipient: i.recipient_id, p_title: i.title, p_url: i.url || null,
      p_image_url: i.image_url || (safeImg(b.image) ? b.image : null), p_price: i.price, p_notes: notes.slice(0, 500), p_priority: i.priority,
      p_tags: tags, p_shop: i.shop || null, p_city: i.city || '', p_occasion: i.occasion_id || null, p_visible: null }, t('bookSaved'));
    if (ok !== false) $('#dlg').close(); else btn.disabled = false;
  });
}

/* ---------------- details drop-down ---------------- */
const openMore = new Set();
const moreBox = (key, html) => `<details class="more" data-more="${esc(key)}"${openMore.has(key) ? ' open' : ''}><summary>${t('details')}</summary><div class="moreIn">${html}</div></details>`;
document.addEventListener('toggle', e => {
  const d = e.target;
  if (d.matches?.('details.more')) d.open ? openMore.add(d.dataset.more) : openMore.delete(d.dataset.more);
}, true);

/* ---------------- gift card ---------------- */
// who sees an idea: 'me' (only its author), 'givers' (everyone but the person it is for), 'all'
// 'givers' only exists for an idea about someone else (viewer = who added it)
const isForOther = rid => !!rid && rid !== S.me;
const visOf = i => i.visible ? 'all' : i.only_me || !(i.recipient_id && i.recipient_id !== i.added_by_id) ? 'me' : 'givers';
const VIS_ICON = { me: '🔒', givers: '🎁', all: '👁' };
const visLabel = (rid, v) => v === 'all' ? t('visVisible') : v === 'givers' ? t('visGivers') : t(isForOther(rid) ? 'visMe' : 'visPrivate');
const visHint = (rid, v) => !rid ? t(v === 'all' ? 'hintPool' : 'hintPrivate')
  : rid === S.me ? t(v === 'all' ? 'hintMine' : 'hintPrivate')
  : v === 'me' ? t('hintOnlyMe', { name: nameOf(rid) }) : t(v === 'all' ? 'hintShown' : 'hintSecret', { name: nameOf(rid) });
function card(i, extra = '') {
  const id = esc(i.id), forMe = isFor(i, S.me), own = i.added_by_id === S.me;
  const title = i.url && /^https?:\/\//i.test(i.url) ? `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>` : esc(i.title);
  const occ = i.occasion_id && S.occasions.find(o => o.id === i.occasion_id);
  const past = i.recipient_id && !i.given_at && pastMatch(i.recipient_id, i.title, i.id);
  const tagArr = [
    `<span class="tag p${i.priority}">${t('prio' + i.priority)}</span>`,
    i.recipient_id && i.added_by_id !== i.recipient_id ? `<span class="tag line">${t('ideaFrom', { name: own ? t('you') : esc(nameOf(i.added_by_id)) })}</span>` : '',
    forsOf(i).length > 1 ? `<span class="tag line shared">👥 ${esc(t('forNames', { names: namesList(forsOf(i)) }))}</span>` : '',
    !i.recipient_id ? `<span class="tag line">${t('openIdeaBy', { name: own ? t('you') : esc(nameOf(i.added_by_id)) })}</span>` : '',
    i.archived ? `<span class="tag gone">${t('removed')}</span>` : '',
    occ ? `<span class="tag line">${esc(occ.name)}</span>` : '',
    (i.tags || []).includes('birthday') ? `<span class="tag line">${t('birthday')}</span>` : '',
    i.shop ? `<span class="tag shop">${esc(shopName(i.shop))}${i.city ? ' · ' + esc(i.city) : ''}</span>` : i.city ? `<span class="tag shop">${esc(i.city)}</span>` : ''
  ];
  // on the card: how much it is wanted, who it is for when several, removed; the rest in Details
  const headTags = tagArr.filter(x => / p\d"|shared|tag gone/.test(x)).join(''), moreTags = tagArr.filter(x => x && !/ p\d"|shared|tag gone/.test(x)).join('');

  let group = '';
  if (i.contributions.length && !forMe) {
    const r = raised(i), pct = i.price ? Math.min(100, Math.round(r / i.price * 100)) : 100;
    group = `<div class="group-gift"><div class="bar"><span style="width:${pct}%"></span></div>
      <p>${i.price ? t('raisedOf', { r: money(r), p: money(i.price) }) : t('raised', { r: money(r) })} · ${i.contributions.map(c => esc(c.person_id === S.me ? t('you') : nameOf(c.person_id)) + ' ' + esc(money(c.amount))).join(', ')}</p></div>`;
  }

  let status = '', btns = '';
  if (i.recipient_id && !forMe && !i.given_at) {
    const share = myShare(i);
    const doneBtns = i.archived ? '' : `<label class="check"><input type="checkbox" data-act="bought" data-id="${id}"${i.purchased ? ' checked' : ''}> ${t('bought')}</label>
      <button type="button" class="btn ghost small" data-act="given" data-id="${id}">${t('markGiven')}</button>`;
    if (takesPart(i)) {
      const others = takers(i).filter(x => x !== S.me);
      status = `<span class="status mine">${i.archived ? t('youHadClaimed') : t('youGet')}${others.length ? ' ' + esc(t('withNames', { names: namesList(others) })) : ''}</span>`;
      btns = doneBtns + (i.archived ? '' : `<button type="button" class="link" data-act="claimWith" data-id="${id}">${t(others.length ? 'changeWith' : 'buyTogether')}</button>`)
        + `<button type="button" class="link" data-act="unclaim" data-id="${id}">${i.archived ? t('dismiss') : others.length ? t('leaveGift') : t('unclaim')}</button>`;
    } else if (i.claimed_by_id) {
      const tk = takers(i);
      status = `<span class="status">${esc(tk.length > 1 ? t('xGetPlural', { names: namesList(tk) }) : t('xGets', { name: nameOf(tk[0]) }))}${i.purchased ? ' · ' + t('boughtLower') : ''}</span>`;
    } else if (i.contributions.length) {
      if (share) {
        status = `<span class="status mine">${t('youChipped', { a: money(share.amount) })}</span>`;
        btns = (i.archived ? `<button type="button" class="link" data-act="unchip" data-id="${id}">${t('dismiss')}</button>`
          : doneBtns + `<button type="button" class="link" data-act="chip" data-id="${id}">${t('changeShare')}</button>`);
      } else if (!i.archived) {
        status = `<span class="status">${t('groupGift')}</span>`;
        btns = `<button type="button" class="btn small" data-act="chip" data-id="${id}">${t('chipIn')}</button>`;
      }
    } else if (i.purchased && !i.archived) {       // bought, buyer not recorded
      status = `<span class="status">${t('alreadyBought')}</span>`;
      btns = `<button type="button" class="btn ghost small" data-act="claim" data-id="${id}">${t('iBoughtIt')}</button>`;
    } else if (!i.archived) {
      btns = `<button type="button" class="btn small" data-act="claim" data-id="${id}">${t('illGet')}</button>
        <button type="button" class="btn ghost small" data-act="chip" data-id="${id}">${t('chipIn')}</button>`;
    }
  }
  const forOther = i.recipient_id && i.recipient_id !== i.added_by_id;
  const vo = visOf(i);
  const vis = own && !i.archived && !i.given_at ? `<button type="button" class="vis v-${vo}${i.visible ? ' on' : ''}" data-act="vis" data-id="${id}" aria-label="${esc(visLabel(i.recipient_id, vo))}. ${esc(visHint(i.recipient_id, vo))}" title="${esc(visHint(i.recipient_id, vo))}">${VIS_ICON[vo]} ${esc(visLabel(i.recipient_id, vo))}</button>`
    : forOther && i.visible && !forMe && !i.given_at ? `<span class="tag line">👁 ${t('visTo', { name: esc(nameOf(i.recipient_id)) })}</span>` : '';
  if (!i.archived && !i.given_at) btns += `<button type="button" class="link" data-act="similar" data-id="${id}">${t('similarIdeas')}</button><button type="button" class="link" data-act="book" data-id="${id}">📖 ${t(itemTags(i).includes('reading') ? 'bookInfo' : 'bookIsIt')}</button>`;
  if (own && !i.archived && !i.given_at) btns += `<button type="button" class="link" data-act="edit" data-id="${id}">${t('edit')}</button><button type="button" class="link" data-act="del" data-id="${id}">${t('remove')}</button>`;

  const links = !i.given_at && !i.archived ? searchLinks(i.title, platforms(), i.city || shopCity(), C.country || 'fr', c => t('shopsIn', { city: c })) : [];
  const where = links.length ? `<details class="where"><summary>${t('whereToBuy')}</summary><p>${links.map(l =>
    `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer"${l.local ? ' class="local"' : ''}>${esc(l.name)}</a>`).join('')}</p></details>` : '';

  const cls = ['card', 'compact', (i.claimed_by_id || i.purchased) && !forMe ? 'taken' : '', i.archived ? 'gone' : ''].join(' ');
  // main buttons stay on the card; text links (edit, remove, similar…) go in Details
  const LINK = /<button type="button" class="link"[^>]*>[\s\S]*?<\/button>/g;
  const links2 = (btns.match(LINK) || []).join(''), main = btns.replace(LINK, '').trim();
  const groupsTag = i.groups && i.added_by_id === S.me && S.groups.length > 1 ? `<span class="tag line">👥 ${esc(i.groups.map(groupName).join(', ') || t('noGroup'))}</span>` : '';
  const more = [moreTags || vis || groupsTag ? `<div class="meta">${moreTags}${vis}${groupsTag}</div>` : '',
    i.notes ? `<p class="notes">${esc(i.notes)}</p>` : '', where, links2 ? `<div class="links">${links2}</div>` : ''].join('');
  return `<article class="${cls}">
    <div class="ctop">
      ${photoHtml(i.image_url, itemTags(i), i.url, i.title)}
      <div class="head">
        ${S.sel && own && !i.archived && !i.given_at ? `<label class="check pick"><input type="checkbox" data-act="pick" data-id="${id}"${S.sel.has(i.id) ? ' checked' : ''}> ${t('pick')}</label>` : ''}
        <h3>${title}</h3>
        <div class="meta">${i.price != null ? `<span class="price">${esc(money(i.price))}</span>` : ''}${headTags}${own && !i.archived && !i.given_at ? `<span class="visMark" title="${esc(visLabel(i.recipient_id, vo))}">${VIS_ICON[vo]}</span>` : ''}${i.notes ? `<span class="visMark" title="${esc(t('notes'))}">📝</span>` : ''}</div>
      </div>
    </div>
    <div class="body">
      ${past ? `<p class="warn">${t('givenBefore', { title: esc(past.title), year: parseD(past.given_at).getFullYear() })}</p>` : ''}
      ${group}${extra}
      ${status || main ? `<div class="foot">${status}${main}</div>` : ''}
      ${more ? moreBox('i' + i.id, more) : ''}
    </div>
  </article>`;
}

/* ---------------- several at once ---------------- */
// only ideas you added can be switched; "select all" follows the filters and leaves bought gifts out
const picks = () => [...document.querySelectorAll('#view [data-act="pick"]')].map(x => S.items.find(i => i.id === x.dataset.id)).filter(Boolean);
function renderSelBar() {
  const bar = $('#selBar'); if (!bar) return;
  if (!S.sel) {
    const mine = S.items.filter(i => (i.recipient_id || 'pool') === S.view && i.added_by_id === S.me && !i.given_at && !i.archived);
    bar.className = 'selBar';
    bar.innerHTML = mine.length > 1 ? `<button type="button" class="btn ghost small" data-act="selOn">${t('selectSeveral')}</button>` : '';
    return;
  }
  const shown = picks(), all = shown.filter(i => !i.purchased);
  S.sel = new Set(shown.filter(i => S.sel.has(i.id)).map(i => i.id));        // never act on something filtered out
  const n = S.sel.size, full = all.length && all.every(i => S.sel.has(i.id));
  bar.className = 'selBar on';
  bar.innerHTML = `<b role="status">${t('nSelected', { n })}</b>
    <button type="button" class="link" data-act="selAll">${t(full ? 'selectNone' : 'selectAll')}</button>
    <button type="button" class="btn ghost small" data-act="selVis" data-v="me"${n ? '' : ' disabled'}>🔒 ${t(isForOther(S.view) && P(S.view) ? 'makeOnlyMe' : 'makePrivate')}</button>
    ${isForOther(S.view) && P(S.view) ? `<button type="button" class="btn ghost small" data-act="selVis" data-v="givers"${n ? '' : ' disabled'}>🎁 ${t('makeGivers')}</button>` : ''}
    <button type="button" class="btn ghost small" data-act="selVis" data-v="all"${n ? '' : ' disabled'}>👁 ${t('makeVisible')}</button>
    <button type="button" class="link" data-act="selOff">${t('cancel')}</button>
    ${shown.some(i => i.purchased) ? `<small class="note">${t('selBoughtNote')}</small>` : ''}`;
}
async function setVisibleMany(list, v) {
  const res = await Promise.allSettled(list.map(i => api.call('set_vis', { p_id: i.id, p_vis: v })));
  const bad = res.find(r => r.status === 'rejected');
  S.sel = null;
  try { await reload(); } catch (e) { return fail(e); }
  if (bad) fail(bad.reason); else toast(t(v === 'all' ? 'nowVisible' : v === 'givers' ? 'nowGivers' : 'nowPrivate', { n: list.length }));
}

/* ---------------- sizes and preferences ---------------- */
// [field, emoji, who it is for: a adults, k children, '' everyone]
const PREFS = [['top', '👕', 'a'], ['bottom', '👖', 'a'], ['dress', '👔', 'a'], ['kids', '📏', 'k'], ['shoes', '👟', ''], ['ring', '💍', 'a'], ['hat', '🧢', ''],
  ['colours', '🎨', ''], ['loves', '❤️', ''], ['diet', '🥜', '']];
const isChild = p => p.age_group === 'kid' || p.age_group === 'baby';
const prefFields = p => PREFS.filter(([, , w]) => !w || (w === 'k') === isChild(p) || (w === 'a' && !p.age_group));
const prefsEmpty = p => !Object.keys(p.prefs || {}).length && !p.sizes && !p.dislikes;
const daysSince = d => d ? Math.floor((Date.now() - parseD(d).getTime()) / 864e5) : Infinity;
// children grow: their sizes are worth checking twice as often
const prefsStale = p => !prefsEmpty(p) && daysSince(p.prefs_updated) > (isChild(p) ? 150 : 270);
function prefsCard(p) {
  const pr = p.prefs || {}, can = canManage(p.id);
  const rows = [...PREFS.filter(([k]) => pr[k]).map(([k, e]) => [e, t('pf_' + k), pr[k]]),
    ...(p.sizes ? [['📝', t('pf_other'), p.sizes]] : []), ...(p.dislikes ? [['🚫', t('dislikes'), p.dislikes]] : [])];
  if (!rows.length && !can) return '';
  return `<section class="box prefs"><div class="boxHead"><h3>📐 ${t('prefsTitle')}</h3>
    ${can ? `<button type="button" class="btn ghost small" data-act="prefs" data-id="${esc(p.id)}">${t(rows.length ? 'edit' : 'prefsAdd')}</button>` : ''}</div>
    ${rows.length ? `<dl class="pGrid">${rows.map(([e, l, v]) => `<div><dt>${e} ${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <p class="note">${p.prefs_updated ? t('prefsUpdated', { date: esc(parseD(p.prefs_updated).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })) }) : ''}
      ${can && prefsStale(p) ? ` <b class="warn inline">${t(isChild(p) ? 'prefsStaleKid' : 'prefsStale')}</b>` : ''}</p>`
    : `<p class="note">${t(p.id === S.me ? 'prefsEmptyMine' : 'prefsEmptyOther', { name: esc(p.name) })}</p>`}</section>`;
}
// mode: null (edit), 'first' (first sign-in) or 'stale' (time to check)
function prefsDialog(p, mode = null) {
  const pr = p.prefs || {}, me = p.id === S.me;
  const field = ([k, e]) => `<label>${e} ${t('pf_' + k)} <input name="pf" data-k="${k}" maxlength="${['loves', 'diet'].includes(k) ? 200 : 40}" value="${esc(pr[k] || '')}"
    placeholder="${t('pfPh_' + k)}"${['top', 'bottom', 'shoes'].includes(k) ? ` list="dl_${k}"` : ''} autocomplete="off"></label>`;
  openDialog(mode === 'first' ? t('prefsFirstTitle', { name: esc(p.name) }) : mode === 'stale' ? t('prefsStaleTitle') : t('prefsTitleOf', { name: p.name }), `
    ${mode ? `<p class="lead">${t(mode === 'first' ? 'prefsFirstLead' : 'prefsStaleLead')}</p>` : `<p class="note">${t('prefsLead')}</p>`}
    <div class="two pfFields">${prefFields(p).map(field).join('')}</div>
    <label>📝 ${t('pf_other')} <input id="pfOther" maxlength="200" value="${esc(p.sizes || '')}" placeholder="${t('sizesPh')}"></label>
    <label>🚫 ${t('dislikes')} <input id="pfNo" maxlength="300" value="${esc(p.dislikes || '')}" placeholder="${t('dislikesPh')}"></label>
    <datalist id="dl_top">${['XS', 'S', 'M', 'L', 'XL', 'XXL'].map(x => `<option value="${x}">`).join('')}</datalist>
    <datalist id="dl_bottom">${['34', '36', '38', '40', '42', '44', 'W30 L32', 'W32 L32', 'W34 L32'].map(x => `<option value="${x}">`).join('')}</datalist>
    <datalist id="dl_shoes">${Array.from({ length: 24 }, (_, i) => `<option value="${24 + i}">`).join('')}</datalist>
    ${mode && me ? `<p class="note"><button type="button" class="link" id="pfNever">${t('prefsNever')}</button></p>` : ''}`,
  async () => {
    const prefs = Object.fromEntries([...document.querySelectorAll('input[name="pf"]')].map(x => [x.dataset.k, x.value.trim()]).filter(([, v]) => v));
    // fields this person does not use (a child's grown-up sizes) are kept as they were
    for (const [k] of PREFS) if (!(k in prefs) && !document.querySelector(`input[name="pf"][data-k="${k}"]`) && pr[k]) prefs[k] = pr[k];
    done = true;
    return (await act('save_prefs', { p_person: p.id, p_prefs: prefs, p_sizes: $('#pfOther').value, p_dislikes: $('#pfNo').value }, mode === 'stale' ? t('prefsThanksCheck') : t('prefsThanks'))) !== false;
  }, mode === 'stale' ? t('prefsStillRight') : t('save'));
  let done = false;
  if (!mode || !me) return;
  // closing without saving means "remind me later" (a week); "don't ask" waits about a year
  $('#dlgCancel').textContent = t('later');
  const ours = dlgSubmit;
  const later = days => { if (done || dlgSubmit !== ours) return; done = true; api.call('prefs_later', { p_days: days }).then(reload).catch(e => console.warn(e)); };
  $('#pfNever').addEventListener('click', () => { later(365); $('#dlg').close(); });
  $('#dlgCancel').addEventListener('click', () => later(7), { once: true });
  $('#dlg').addEventListener('cancel', () => later(7), { once: true });     // Esc key
  $('#dlg').addEventListener('close', () => later(7), { once: true });
}
// after sign-in: ask once for your sizes, then remind when they get old
function maybePrefsPrompt() {
  const p = P(S.me);
  if (!p || S.prefsAsked) return;
  if (p.prefs_snooze && p.prefs_snooze > isoD(new Date())) return;
  const mode = prefsEmpty(p) ? 'first' : prefsStale(p) ? 'stale' : null;
  if (!mode) return;
  if ($('#dlg').open || document.documentElement.classList.contains('kidsOn')) { $('#dlg').addEventListener('close', () => setTimeout(maybePrefsPrompt, 400), { once: true }); return; }
  S.prefsAsked = true;
  prefsDialog(p, mode);
}

/* ---------------- person view ---------------- */
function profileChips(p) {
  const l = getLang();
  const chips = [
    p.city && `<span class="chip">${t('livesIn', { city: esc(p.city) })}</span>`,
    p.age_group && `<span class="chip">${t('age_' + p.age_group)}</span>`,
    p.birthday && `<span class="chip">${t('bornOn', { date: esc(parseD(p.birthday).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })) })}</span>`,
    ...p.interests.map(x => `<span class="chip int">${esc(tagLabel(x, l))}${canManage(p.id) ? `<button type="button" class="x" data-act="dropInterest" data-id="${esc(p.id)}" data-v="${esc(x)}" aria-label="${esc(t('remove') + ' ' + tagLabel(x, l))}">×</button>` : ''}</span>`),
    canManage(p.id) && `<button type="button" class="chip add" data-act="addInterest" data-id="${esc(p.id)}">+ ${t('addInterest')}</button>`,
    p.budget != null && `<span class="chip">${t('budgetAbout', { b: money(p.budget) })}</span>`
  ].filter(Boolean);
  return (chips.some(c => c.startsWith('<span')) ? '' : `<span class="note">${t('emptyProfile')}</span>`) + chips.join('');
}

function viewPerson(pid) {
  const p = P(pid), mine = pid === S.me, f = S.f;
  const occOpts = [['', t('allOccasions')], ...S.occasions.map(o => [o.id, o.name]), ['__bday', t('birthday')]];
  const shopOpts = [['', t('allShops')], ...platforms().map(x => [x, shopName(x)])];
  const cityOpts = [['', t('allCities')], ...cities().map(c => [c, c])];
  return `
  <div class="listHead">
    <div>
      <h2>${mine ? t('yourList') : t('listOf', { name: esc(p.name) })}</h2>
      <p class="note">${mine ? t('noteMine') : p.linked ? t('noteOther', { name: esc(p.name) }) : t('noteManaged', { name: esc(p.name) })}</p>
    </div>
    <div class="row"><button type="button" class="btn" data-act="add" data-for="${esc(pid)}">${t('addIdea')}</button>
      <button type="button" class="btn ghost" data-act="addSeries" data-for="${esc(pid)}">${t('addSeries')}</button>
      <button type="button" class="btn ghost" data-act="quick" data-for="${esc(pid)}">⚡ ${t('quickAdd')}</button>
      ${isChild(p) && (canManage(pid) || mine) ? `<button type="button" class="btn kidsBtn" data-act="kids" data-id="${esc(pid)}">🧸 ${t('kidsMode')}</button>` : ''}</div>
  </div>
  <div class="profile">${profileChips(p)}${canManage(pid) ? `<button type="button" class="link" data-act="profile" data-id="${esc(pid)}">${t('editProfile')}</button>` : ''}</div>
  ${prefsCard(p)}
  ${!mine && p.list_shown === false ? `<p class="warn">${t('listHidden', { name: esc(p.name) })}</p>` : ''}
  ${viewSeries(pid)}
  <div class="tools">
    <input id="q" type="search" placeholder="${t('search')}" aria-label="${t('search')}" value="${esc(f.q)}">
    <select id="sort" aria-label="${t('sortLabel')}">${opts([['priority', t('sortPrio')], ['new', t('sortNew')], ['cheap', t('sortCheap')], ['dear', t('sortDear')]], f.sort)}</select>
    <select id="occ" aria-label="${t('occasion')}">${opts(occOpts, f.occ)}</select>
    <select id="shop" aria-label="${t('whereToBuy')}">${opts(shopOpts, f.shop)}</select>
    <select id="city" aria-label="${t('city')}">${opts(cityOpts, f.city)}</select>
    ${mine ? '' : `<label class="check"><input id="avail" type="checkbox"${f.avail ? ' checked' : ''}> ${t('notTaken')}</label>`}
  </div>
  <div id="selBar" class="selBar"></div>
  <div id="list" class="grid"></div>
  <section class="recs">
    <div class="recHead">
      <div><h2>${mine ? t('ideasForMe') : t('ideasFor', { name: esc(p.name) })}</h2>
      <p class="note">${p.interests.length ? t('recNote') : t('recNoteEmpty', { name: esc(p.name) })}</p></div>
      <div class="row">
        <button type="button" class="btn ghost" data-act="moreRecs">${t('moreIdeas')}</button>
        ${api.features.ai ? `<button type="button" class="btn" data-act="ai" data-id="${esc(pid)}">${t('askAi')}</button>` : ''}
      </div>
    </div>
    <div id="aiRecs"></div>
    <div id="recs" class="grid"></div>
    <details id="ownedIdeas" class="vols" hidden></details>
  </section>`;
}

function renderList() {
  const pid = S.view, f = S.f, q = fold(f.q.trim());
  let rows = S.items.filter(i => isFor(i, pid) && !i.given_at && !i.archived);
  if (q) rows = rows.filter(i => fold(i.title + ' ' + (i.notes || '')).includes(q));
  if (f.occ === '__bday') rows = rows.filter(i => (i.tags || []).includes('birthday'));
  else if (f.occ) rows = rows.filter(i => i.occasion_id === f.occ);
  if (f.shop) rows = rows.filter(i => i.shop === f.shop);
  if (f.city) rows = rows.filter(i => fold(i.city) === fold(f.city));
  if (f.avail && pid !== S.me) rows = rows.filter(i => !i.claimed_by_id && !i.contributions.length && !i.purchased);
  const by = {
    priority: (a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at),
    new: (a, b) => b.created_at.localeCompare(a.created_at),
    cheap: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
    dear: (a, b) => (b.price ?? -1) - (a.price ?? -1)
  }[f.sort] || (() => 0);
  rows.sort(by);
  const any = S.items.some(i => isFor(i, pid) && !i.given_at && !i.archived);
  const name = esc(nameOf(pid));
  // the recipient never gets the "purchased" flag, so this section cannot spoil anything
  const bought = rows.filter(i => i.purchased), open = rows.filter(i => !i.purchased);
  const html = open.map(i => card(i)).join('') + (bought.length
    ? `<h3 class="group">${t('boughtSection')} (${bought.length})</h3>` + bought.map(i => card(i)).join('') : '');
  $('#list').innerHTML = html || `<div class="empty">${mascot(season())}
    <h3>${any ? t('noMatch') : pid === S.me ? t('emptyMine') : t('emptyOther', { name })}</h3>
    <p>${any ? t('noMatchHint') : pid === S.me ? t('emptyMineHint') : t('emptyOtherHint', { name })}</p></div>`;
  renderSelBar();
}

function renderRecs() {
  const pid = S.view, l = getLang();
  const p = P(pid), pr = p.prefs || {};
  const why = ([k, v]) => t(k, { ...v, what: k === 'rAward' ? v.what[l] : v.what, tag: v.tag ? tagLabel(v.tag, l) : '', occ: esc(v.occ || ''), what: esc(k === 'rAward' ? v.what[l] : v.what || '') });
  $('#recs').innerHTML = recommend(pid).map(({ x, why: reasons, fit, sizeKey }) => {
    const title = x[l], hits = x.tags.filter(tg => p.interests.includes(tg));
    const size = sizeKey && (pr[sizeKey] || (sizeKey === 'top' && pr.kids));
    const tips = [size && t('sizeTip', { v: esc(size) }), pr.colours && x.tags.some(tg => ['fashion', 'home'].includes(tg)) && t('colourTip', { v: esc(pr.colours) })].filter(Boolean);
    const links = searchLinks(title, platforms(), P(pid).city || shopCity(), C.country || 'fr', c => t('shopsIn', { city: c }));
    const more = (reasons.length > 1 ? `<ul class="why">${reasons.slice(1).map(r => `<li>${why(r)}</li>`).join('')}</ul>` : '')
      + (hits.length ? `<div class="meta">${hits.map(h => `<span class="tag line">${esc(tagLabel(h, l))}</span>`).join('')}</div>` : '')
      + (tips.length ? `<p class="tips">${tips.join(' · ')}</p>` : '')
      + (x.url ? `<p class="shopLink"><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">🛍️ ${t('seeAtShop', { shop: esc(x.shop) })}</a></p>` : `<details class="where"><summary>${t('whereToBuy')}</summary><p>${links.map(k => `<a href="${esc(k.href)}" target="_blank" rel="noopener noreferrer"${k.local ? ' class="local"' : ''}>${esc(k.name)}</a>`).join('')}</p></details>`)
      + `<div class="links"><button type="button" class="link" data-act="ownIdea" data-idea="${esc(x.en)}">${t(pid === S.me ? 'iOwnIt' : 'ownsIt')}</button>
          <button type="button" class="link" data-act="ownIdea" data-idea="${esc(SET_ASIDE + x.en)}">${t(pid === S.me ? 'notForMe' : 'notForThem')}</button></div>`;
    const bookKey = x.kind && x.kind !== 'game' ? `${x[l]} ${x.by || ''}`.trim() : '';
    return `<article class="card idea compact">
      <div class="ctop">
        ${photoHtml(x.img, x.tags, null, bookKey)}
        <div class="head">
          ${fit ? `<span class="fit ${fit}">${t(fit === 'great' ? 'fitGreat' : 'fitGood')}</span>` : ''}
          <h3>${esc(title)}</h3>
          <div class="meta"><span class="price">${x.min === x.max ? esc(money(x.min)) : `${esc(money(x.min))} – ${esc(money(x.max))}`}</span>${x.shop ? `<span class="tag line shopTag">${esc(x.shop)}</span>` : ''}${x.award ? `<span class="tag line shopTag">🏆 ${esc(x.award[l])} ${x.award.year}</span>` : ''}</div>
          ${x.by ? `<p class="note author">${t('byAuthor', { name: esc(x.by) })}</p>` : ''}
        </div>
      </div>
      <div class="body">
        ${reasons.length ? `<ul class="why">${`<li>${why(reasons[0])}</li>`}</ul>` : ''}
        <div class="foot"><button type="button" class="btn ghost small" data-act="useIdea" data-title="${esc(title)}" data-price="${x.min}" data-url="${esc(x.url || '')}" data-shop="${esc(x.shop || '')}" data-img="${esc(x.img || '')}" data-tags="${esc(x.tags.join(' '))}">${t('addThis')}</button></div>
        ${moreBox('s' + x.id, more)}
      </div></article>`;
  }).join('') || `<p class="note">${t('noMoreIdeas')}</p>`;
  setTimeout(fillPhotos);
  const own = ownedIdeas(P(pid)), box = $('#ownedIdeas');
  box.hidden = !own.length;
  const aside = own.filter(x => x.startsWith(SET_ASIDE)).length;
  box.innerHTML = `<summary>${t('ownedList', { n: own.length - aside })}${aside ? ' · ' + t('asideList', { n: aside }) : ''}</summary><ul class="rows">${own.map(key => {
    let en = key.startsWith(SET_ASIDE) ? key.slice(SET_ASIDE.length) : key; const en0 = en;
    const name = (IDEAS.find(x => x.en === en0)?.[l] || en) + (key !== en ? ' · ' + t('asideTag') : '');
    en = key;
    return `<li><span>${esc(name)}</span><button type="button" class="link" data-act="unownIdea" data-idea="${esc(en)}" aria-label="${esc(t('suggestAgain') + ': ' + name)}">${t('suggestAgain')}</button></li>`;
  }).join('')}</ul>`;
  renderAi();
}
// the next suggestion takes its place at once; saving follows
async function setIdeaOwned(pid, idea, owned) {
  const p = P(pid);
  p.owned_ideas = [...ownedIdeas(p).filter(x => x !== idea), ...(owned ? [idea] : [])];
  renderRecs();
  try { await api.call('idea_owned', { p_person: pid, p_idea: idea, p_owned: owned }); toast(t(owned ? (idea.startsWith(SET_ASIDE) ? 'asideToast' : 'ownedToast') : 'unownedToast')); }
  catch (e) { fail(e); try { await reload(); } catch {} }
}

function renderAi() {
  const box = $('#aiRecs'); if (!box) return;
  const st = S.ai[S.view];
  if (!st) { box.innerHTML = ''; return; }
  if (st.loading) { box.innerHTML = `<p class="note loading">${t('aiThinking')}</p>`; return; }
  const city = P(S.view).city || shopCity();
  box.innerHTML = `<h3 class="sub">${t('aiTitle')}</h3><div class="grid">${st.ideas.map(x => {
    const links = (x.platforms || []).filter(id => platform(id) && !platform(id).local)
      .map(id => ({ name: platform(id).name, href: platform(id).url(encodeURIComponent(x.title), undefined) }));
    if (city && x.local_query) links.push({ name: t('shopsIn', { city }), href: mapsLink(x.local_query, city), local: true });
    return `<article class="card idea ai"><div class="body">
      <h3>${esc(x.title)}</h3>
      <div class="meta"><span class="price">${esc(money(x.price_min))} – ${esc(money(x.price_max))}</span><span class="tag line">${t('aiTag')}</span></div>
      <p class="notes">${esc(x.why)}</p>
      <details class="where" open><summary>${t('whereToBuy')}</summary><p>${links.map(k => `<a href="${esc(k.href)}" target="_blank" rel="noopener noreferrer"${k.local ? ' class="local"' : ''}>${esc(k.name)}</a>`).join('')}</p></details>
      <div class="foot"><button type="button" class="btn ghost small" data-act="useIdea" data-title="${esc(x.title)}" data-price="${esc(x.price_min)}" data-tags="">${t('addThis')}</button></div>
    </div></article>`;
  }).join('')}</div>`;
}

async function askAi(pid) {
  S.ai[pid] = { loading: true }; renderAi();
  try {
    const o = nextOccasion();
    const r = await api.recommend({ person_id: pid, lang: getLang(), city: P(pid).city || shopCity(), occasion: o?.name || null });
    S.ai[pid] = { ideas: r.ideas || [] };
  } catch (e) { delete S.ai[pid]; fail(e); }
  if (S.view === pid) renderAi();
}

/* ---------------- open ideas (pool) ---------------- */
function viewPool() {
  const rows = S.items.filter(i => !i.recipient_id && !i.given_at);
  const cards = rows.map(i => {
    const m = matchesFor(i);
    const l = getLang();
    const block = `<div class="matches"><p class="mlabel">${m.length ? t('bestMatches') : t('noMatchYet')}</p>${m.map(({ p, hits }) =>
      `<div class="match"><span><b>${esc(p.id === S.me ? t('you') : p.name)}</b>${hits.length ? ' · ' + hits.map(h => esc(tagLabel(h, l))).join(', ') : ''}</span>
       <button type="button" class="btn small" data-act="assign" data-id="${esc(i.id)}" data-p="${esc(p.id)}">${p.id === S.me ? t('keepForMe') : t('giveTo', { name: esc(p.name) })}</button></div>`).join('')}
      <label class="assignAny">${t('orGiveTo')} <select data-act="assignSel" data-id="${esc(i.id)}"><option value="">…</option>${S.people.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label></div>`;
    return card(i, block);
  }).join('');
  return `
  <div class="listHead"><div><h2>${t('openIdeas')}</h2><p class="note">${t('poolNote')}</p></div>
    <div class="row"><button type="button" class="btn" data-act="add" data-for="">${t('addOpenIdea')}</button>
      <button type="button" class="btn ghost" data-act="quick" data-for="">⚡ ${t('quickAdd')}</button></div></div>
  <div id="selBar" class="selBar"></div>
  <div class="grid">${cards || `<div class="empty">${mascot(season())}<h3>${t('poolEmpty')}</h3><p>${t('poolEmptyHint')}</p></div>`}</div>`;
}

/* ---------------- shopping ---------------- */
function viewShopping() {
  const rows = S.items.filter(i => !i.given_at && (takesPart(i) || myShare(i)));
  const live = rows.filter(i => !i.archived);
  const cost = i => (myShare(i) ? +myShare(i).amount : +(i.price || 0));
  let total = live.reduce((s, i) => s + cost(i), 0);
  let spent = live.filter(i => i.purchased).reduce((s, i) => s + cost(i), 0);
  const ser = S.series.filter(s => myVols(s).length);
  const vg = ser.filter(s => !s.archived).flatMap(s => myVols(s).map(g => ({ ...g, price: +(s.price || 0) })));
  const vSum = l => l.reduce((n, g) => n + g.price, 0);
  const groups = [...new Set([...rows.map(i => i.recipient_id), ...ser.map(s => s.person_id)])].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  total += vSum(vg); spent += vSum(vg.filter(g => g.purchased));
  return `
  <div class="listHead"><div><h2>${t('myShopping')}</h2><p class="note">${t('shoppingNote')}</p></div></div>
  ${rows.length || ser.length ? `<div class="summary">
    <span><b>${live.length + vg.length}</b>${t('giftsToGive')}</span><span><b>${live.filter(i => i.purchased).length + vg.filter(g => g.purchased).length}</b>${t('boughtLower')}</span>
    <span><b>${esc(money(total) || '–')}</b>${t('planned')}</span><span><b>${esc(money(total - spent) || '–')}</b>${t('leftToSpend')}</span></div>` : ''}
  <div class="grid">${groups.map(g => `<h3 class="group">${t('forName', { name: esc(nameOf(g)) })}</h3>` + rows.filter(i => i.recipient_id === g).map(i => card(i)).join('') + ser.filter(s => s.person_id === g).map(seriesCard).join('')).join('')
    || `<div class="empty">${mascot(season())}<h3>${t('shoppingEmpty')}</h3><p>${t('shoppingEmptyHint')}</p></div>`}</div>`;
}

/* ---------------- book and comic series ---------------- */
const myVols = s => s.gifts.filter(g => g.person_id === S.me);
const canEditSeries = s => !s.archived && (s.person_id === S.me || s.added_by_id === S.me || canManage(s.person_id));
const volState = (s, n) => (s.owned.includes(n) ? 'owned' : s.ordered.includes(n) ? 'ordered' : s.gifts.some(g => g.volume === n) ? 'gift' : 'missing');
// [1,2,3,5] <-> "1-3, 5"
function ranges(list) {
  const out = [];
  for (const n of list) { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); }
  return out.map(([x, y]) => (x === y ? x : y === x + 1 ? `${x}, ${y}` : `${x}-${y}`)).join(', ');
}
function parseRanges(text) {       // null when it cannot be read
  const out = new Set();
  for (const part of text.replace(/\s*[-–—]\s*/g, '-').split(/[\s,;]+/).filter(Boolean)) {
    const m = part.match(/^(\d{1,3})(?:-(\d{1,3}))?$/); if (!m) return null;
    const x = +m[1], y = +(m[2] || m[1]); if (x < 1 || y < x) return null;
    for (let n = x; n <= y; n++) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}
function viewSeries(pid) {
  const rows = S.series.filter(s => s.person_id === pid && !s.archived);
  return rows.length ? `<section class="series"><h3>${t('seriesTitle')}</h3><p class="note">${t(pid === S.me ? 'seriesNoteMine' : 'seriesNoteOther', { name: esc(nameOf(pid)) })}</p>
    <div class="grid">${rows.map(seriesCard).join('')}</div></section>` : '';
}
const VOL_ICON = { owned: '✓', ordered: '🚚', gift: '🎁', missing: '' };
function seriesCard(s) {
  const id = esc(s.id), mine = s.person_id === S.me;
  const all = Array.from({ length: s.total }, (_, i) => i + 1), by = k => all.filter(n => volState(s, n) === k);
  const own = by('owned').length, ord = by('ordered').length, gift = by('gift').length, missing = by('missing');
  const pct = n => n / s.total * 100;
  const sum = [t('volOwned', { n: own, total: s.total }), ord && t('volOrdered', { n: ord }), gift && t('volGift', { n: gift })].filter(Boolean).join(' · ');
  const title = s.url && /^https?:\/\//i.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : esc(s.title);
  const chips = all.map(n => {
    const st = volState(s, n), g = s.gifts.find(x => x.volume === n);
    const label = esc(t('volN', { n }) + ': ' + (st === 'gift' ? t('xGets', { name: g.person_id === S.me ? t('you') : nameOf(g.person_id) }) : t('st_' + st)));
    const inner = n + (VOL_ICON[st] && ` <i aria-hidden="true">${VOL_ICON[st]}</i>`);
    return !s.archived && (mine || st === 'missing')
      ? `<button type="button" class="vol ${st}" data-act="vol" data-id="${id}" data-n="${n}" aria-label="${label}" title="${label}">${inner}</button>`
      : `<span class="vol ${st}" role="img" aria-label="${label}" title="${label}">${inner}</span>`;
  }).join('');
  const gifts = myVols(s).map(g => {
    const got = !s.archived && [...s.owned, ...s.ordered].includes(g.volume);      // bought by the collector meanwhile
    return `<li><b>${t('youGetVol', { n: g.volume })}</b>${got ? `<span class="warn">${t('volNowOwned', { name: esc(nameOf(s.person_id)) })}</span>` : ''}
      ${s.archived ? '' : `<label class="check"><input type="checkbox" data-act="volBought" data-id="${id}" data-n="${g.volume}"${g.purchased ? ' checked' : ''}> ${t('bought')}</label>
      <button type="button" class="btn ghost small" data-act="volGiven" data-id="${id}" data-n="${g.volume}">${t('markGiven')}</button>`}
      <button type="button" class="link" data-act="volDrop" data-id="${id}" data-n="${g.volume}">${s.archived ? t('dismiss') : t('unclaim')}</button></li>`;
  }).join('');
  const links = missing.length && !s.archived ? searchLinks(`${s.title} ${t('volWord')} ${missing[0]}`, platforms(), P(s.person_id)?.city || shopCity(), C.country || 'fr', c => t('shopsIn', { city: c })) : [];
  const edit = canEditSeries(s) ? `<button type="button" class="link" data-act="editSeries" data-id="${id}">${t('edit')}</button><button type="button" class="link" data-act="delSeries" data-id="${id}">${t('remove')}</button>` : '';
  const flag = s.archived ? `<span class="tag gone">${t('removed')}</span>` : own === s.total ? `<span class="tag p1">${t(s.running ? 'upToDate' : 'complete')}</span>` : '';
  const more = [
    missing.length && own + ord ? `<p class="note">${t('volMissing', { list: ranges(missing) })}</p>` : '',
    s.notes ? `<p class="notes">${esc(s.notes)}</p>` : '',
    `<details class="vols" data-ser="${id}"${S.openSer[s.id] ?? s.total <= 30 ? ' open' : ''}><summary>${t('volumes')}</summary>
        ${s.archived ? '' : `<p class="note">${t(mine ? 'volHintMine' : 'volHintOther')}</p>`}<div class="volGrid">${chips}</div></details>`,
    links.length ? `<details class="where"><summary>${t('whereVol', { n: missing[0] })}</summary><p>${links.map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer"${l.local ? ' class="local"' : ''}>${esc(l.name)}</a>`).join('')}</p></details>` : '',
    edit ? `<div class="links">${edit}</div>` : ''].join('');
  return `<article class="card serie compact${s.archived ? ' gone' : ''}" data-series="${id}">
    <div class="ctop">
      ${photoHtml(s.image_url, ['reading'], null, `${s.title} ${s.author || ''}`.trim())}
      <div class="head">
        <h3>${title}</h3>
        ${s.author ? `<p class="note author">${t('byAuthor', { name: esc(s.author) })}</p>` : ''}
        <div class="meta">${s.price != null ? `<span class="price">${t('perVol', { p: esc(money(s.price)) })}</span>` : ''}<span class="tag line">${t(s.running ? 'running' : 'finished')}</span>${flag}${s.notes ? `<span class="visMark" title="${esc(t('notes'))}">📝</span>` : ''}</div>
      </div>
    </div>
    <div class="body">
      <div class="vbar" role="img" aria-label="${esc(sum)}"><span class="owned" style="width:${pct(own)}%"></span><span class="ordered" style="width:${pct(ord)}%"></span><span class="gift" style="width:${pct(gift)}%"></span></div>
      <p class="vsum">${sum}</p>
      ${gifts ? `<ul class="volGifts">${gifts}</ul>` : ''}
      ${moreBox('r' + s.id, more)}
    </div></article>`;
}
// own volumes change on screen at once; saving follows in order, so quick taps never overtake each other
const NEXT_VOL = { missing: 'ordered', ordered: 'owned', owned: 'missing' };
let volQueue = Promise.resolve();
function tapVolume(s, n) {
  const st = NEXT_VOL[volState(s, n)];
  for (const k of ['owned', 'ordered']) s[k] = [...s[k].filter(v => v !== n), ...(k === st ? [n] : [])].sort((x, y) => x - y);
  const card = document.querySelector(`[data-series="${CSS.escape(s.id)}"]`);
  if (card) {
    const top = card.querySelector('.volGrid').scrollTop;
    card.outerHTML = seriesCard(s);
    const now = document.querySelector(`[data-series="${CSS.escape(s.id)}"]`);
    now.querySelector('.volGrid').scrollTop = top;
    now.querySelector(`[data-n="${n}"]`)?.focus({ preventScroll: true });
  }
  volQueue = volQueue.then(() => api.call('set_volume', { p_id: s.id, p_volume: n, p_status: st }))
    .catch(async e => { fail(e); try { await reload(); } catch {} });
}
// fills empty fields, and offers a button wherever something different is already written
async function consolidate(btn, box, f) {
  const title = f.title.value.trim();
  if (!title) { f.title.focus(); return toast(t('lookNoTitle')); }
  btn.disabled = true; box.hidden = false; box.textContent = t('looking');
  let r;
  try { r = await lookupSeries(title, f.author.value.trim()); }
  catch (e) { console.error(e); box.textContent = t('lookFailed'); return; }
  finally { btn.disabled = false; }
  if (!box.isConnected) return;
  if (!r) { box.textContent = t('lookNothing'); return; }
  box.textContent = '';
  const line = (text, use) => {
    const p = document.createElement('p'); p.textContent = text + ' ';
    if (use) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.textContent = t('lookUse');
      b.addEventListener('click', () => { use(); b.replaceWith('✓'); }); p.append(b);
    }
    box.append(p);
  };
  const put = (el, v, label) => {
    const set = () => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    const now = el.value.trim();
    if (!now) set();
    line((now && now !== String(v) ? '' : '✓ ') + label + ' ' + v, now && now !== String(v) ? set : null);
  };
  if (r.author) put(f.author, r.author, t('lookAuthor'));
  const owned = Math.max(0, ...(parseRanges(f.volumes.value) || []));
  if (r.total && r.total >= owned) put(f.total, r.total, t('lookTotal'));
  else line(t('lookNoTotal'));
  if (r.running && f.running && !f.running.checked) { f.running.checked = true; line('✓ ' + t('running')); }
  if (r.image) { if (f.hasImage()) line(t('lookCover'), () => f.setImage(r.image)); else { f.setImage(r.image); line('✓ ' + t('lookCover')); } }
  const note = document.createElement('p'); note.className = 'note'; note.textContent = t('lookSources', { list: r.sources.join(', ') }); box.append(note);
}
function seriesDialog(s, pid) {
  S.photo = { url: s?.image_url || null, blob: null };
  const noteFor = r => t('seriesFormNote', { name: r === S.me ? t('youLower') : nameOf(r) });
  const who = s ? s.person_id : P(pid) ? pid : S.me;
  openDialog(s ? t('editSeries') : t('addSeries'), `
    <label>${t('collectionOf')} <select id="fFor"${s ? ' disabled' : ''}>${peopleOpts(who)}</select></label>
    <p id="fHint" class="note">${esc(noteFor(who))}</p>
    <label>${t('seriesName')} <input id="fTitle" maxlength="100" required value="${esc(s?.title || '')}" placeholder="${t('seriesPh')}"></label>
    <label>${t('author')} <input id="vAuthor" maxlength="100" value="${esc(s?.author || '')}" placeholder="${t('authorPh')}" autocomplete="off"></label>
    <div><button type="button" id="vLook" class="btn ghost small">🔎 ${t('lookUp')}</button></div>
    <div id="vFound" class="found" aria-live="polite" hidden></div>
    <div class="two">
      <label>${t('volTotal')} <input id="vTotal" type="number" min="1" max="500" step="1" required inputmode="numeric" value="${s?.total ?? ''}"></label>
      <label>${t('volPrice')} <input id="fPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${s?.price ?? ''}"></label>
    </div>
    <label class="check"><input id="vRun" type="checkbox"${s?.running ? ' checked' : ''}> ${t('volRunning')}</label>
    <div class="two">
      <label>${t('volHave')} <input id="vOwn" value="${s ? ranges(s.owned) : ''}" placeholder="1-12, 14" autocomplete="off"></label>
      <label>${t('volOrd')} <input id="vOrd" value="${s ? ranges(s.ordered) : ''}" placeholder="13, 15" autocomplete="off"></label>
    </div>
    <p class="note">${t('volFormat')}</p>
    <label>${t('link')}<span class="inline"><input id="fUrl" type="url" inputmode="url" value="${esc(s?.url || '')}" placeholder="https://..."><button type="button" id="fFill" class="btn ghost small">${t('fillFromLink')}</button></span></label>
    <div class="photoRow"><img id="fImg" alt="" hidden><label class="btn ghost small filebtn">${t('addPhoto')}<input id="fPhoto" type="file" accept="image/*"></label><button type="button" id="fImgDel" class="link" hidden>${t('removePhoto')}</button></div>
    <label>${t('notes')} <textarea id="fNotes" maxlength="500" rows="2" placeholder="${t('seriesNotesPh')}">${esc(s?.notes || '')}</textarea></label>`,
  async () => {
    const total = +$('#vTotal').value, own = parseRanges($('#vOwn').value), ord = parseRanges($('#vOrd').value);
    if (!own || !ord) { toast(t('volBad')); return false; }
    if ([...own, ...ord].some(n => n > total)) { toast(t('volTooHigh', { n: total })); return false; }
    let image = S.photo?.url || null;
    try { if (S.photo?.blob) image = await api.uploadPhoto(S.photo.blob); } catch (e) { fail(e); return false; }
    await volQueue;
    return (await act('save_series', { p_id: s?.id || null, p_person: $('#fFor').value, p_title: $('#fTitle').value, p_url: normUrl($('#fUrl').value) || null,
      p_image_url: image, p_price: num($('#fPrice').value), p_notes: $('#fNotes').value, p_total: total, p_running: $('#vRun').checked,
      p_owned: own, p_ordered: ord, p_author: $('#vAuthor').value }, t(s ? 'saved' : 'added'))) !== false;
  });
  const showImg = () => { const u = S.photo?.url; $('#fImg').hidden = !u; $('#fImgDel').hidden = !u; if (u) $('#fImg').src = u; };
  showImg(); wirePhoto(showImg);
  $('#vLook').addEventListener('click', e => consolidate(e.currentTarget, $('#vFound'), { title: $('#fTitle'), author: $('#vAuthor'), total: $('#vTotal'), volumes: $('#vOwn'), running: $('#vRun'),
    hasImage: () => !!S.photo?.url, setImage: u => { if (S.photo) { S.photo = { url: u, blob: null }; showImg(); } } }));
  $('#fFor').addEventListener('change', () => { $('#fHint').textContent = noteFor($('#fFor').value); });
  $('#fFill').addEventListener('click', () => fillFromLink(showImg, () => {}, () => {}));
}

/* ---------------- quick add: paste notes, check the drafts, add them all ---------------- */
function quickDialog(pid) {
  $('#dlg').classList.add('side');
  openDialog(t('quickAdd'), `<p class="note">${t('quickNote')}</p>
    <label>${t('quickDefault')} <select id="qFor">${peopleOpts(pid || '', [['', t('openIdeaAnyone')]])}</select></label>
    <label>${t('quickText')} <textarea id="qText" rows="10" maxlength="12000" required placeholder="${esc(t('quickPh'))}"></textarea></label>`,
  async () => {
    const rows = parseNotes($('#qText').value, S.people, $('#qFor').value);
    if (!rows.length) { toast(t('quickNone')); return false; }
    if (rows.some(x => x.url) && api.features.preview) toast(t('quickReading'));
    await Promise.all(rows.filter(x => x.url).map(async (x, i) => {
      let info = null;
      if (api.features.preview && i < 15) { try { info = await api.linkPreview(x.url); } catch {} }
      if (info?.error) info = null;
      x.title ||= (info?.title || titleFromUrl(x.url)).slice(0, 120);
      if (info?.price && (!info.currency || info.currency.toUpperCase() === (C.currency || 'EUR'))) x.price ??= info.price;
      x.image = info?.image || null;
    }));
    if ($('#dlg').open && $('#qText')) quickDrafts(rows);
    return false;
  }, t('quickPrepare'));
}
function quickDrafts(rows) {
  const row = (x, n) => `<li class="draft" data-n="${n}">
    <label class="check"><input type="checkbox" class="qOn" checked> ${t('quickKeep')}</label>${x.volumes ? `<span class="tag line">📚 ${t('quickSeries')}</span>` : ''}
    ${safeImg(x.image) ? `<img src="${esc(x.image)}" alt="">` : ''}
    <label>${t('forWhom')} <select class="qWho">${peopleOpts(x.person, x.volumes ? [['', t('quickChoose')]] : [['', t('openIdeaAnyone')]])}</select></label>
    <label>${t('whatIsIt')} <input class="qTitle" maxlength="${x.volumes ? 100 : 120}" value="${esc(x.title)}"></label>
    <div class="two">${x.volumes ? `<label>${t('author')} <input class="qAuthor" maxlength="100" placeholder="${t('authorPh')}"></label>
      <label>${t('volHave')} <input class="qOwn" value="${esc(x.volumes)}"></label>
      <label>${t('volTotal')} <input class="qTotal" type="number" min="1" max="500"></label>` : ''}
      <label>${t(x.volumes ? 'volPrice' : 'price')} <input class="qPrice" type="number" min="0" step="0.01" value="${x.price ?? ''}"></label></div>
    ${x.volumes ? `<div><button type="button" class="btn ghost small qLook">🔎 ${t('lookUp')}</button></div><div class="found" aria-live="polite" hidden></div>` : ''}
    ${x.volumes ? '' : `<label class="check qBoughtL"><input type="checkbox" class="qBought"${x.bought ? ' checked' : ''}> ${t('iBoughtIt')}</label>`}
    <p class="note qVis"></p><p class="warn qDup" hidden></p></li>`;
  $('#dlgBody').innerHTML = `<p class="note">${t('quickCheck')}</p><ul class="drafts">${rows.map(row).join('')}</ul>`;
  const items = () => [...document.querySelectorAll('.draft')];
  const refresh = () => {
    for (const li of items()) {
      const who = $('.qWho', li).value, title = $('.qTitle', li).value, ser = !!$('.qTotal', li), on = $('.qOn', li).checked;
      li.classList.toggle('off', !on);
      $('.qVis', li).textContent = ser ? (who ? t('seriesFormNote', { name: who === S.me ? t('youLower') : nameOf(who) }) : '') : visHint(who || null, !who || who === S.me);
      if (!ser) $('.qBoughtL', li).hidden = !who || who === S.me;
      const past = who && title && pastMatch(who, title);
      const dup = ser ? S.series.find(s => s.person_id === who && similar(s.title, title)) : S.items.find(i => !i.given_at && (i.recipient_id || '') === who && similar(i.title, title));
      $('.qDup', li).hidden = !(past || dup);
      $('.qDup', li).textContent = past ? t('dupPast', { name: nameOf(who), title: past.title, year: parseD(past.given_at).getFullYear() }) : dup ? t('dupList', { title: dup.title }) : '';
    }
    $('#dlgSave').textContent = t('quickAddN', { n: items().filter(li => $('.qOn', li).checked).length });
  };
  $('.drafts').addEventListener('click', e => {
    const b = e.target.closest('.qLook'); if (!b) return;
    const li = b.closest('.draft'), x = rows[+li.dataset.n];
    consolidate(b, $('.found', li), { title: $('.qTitle', li), author: $('.qAuthor', li), total: $('.qTotal', li), volumes: $('.qOwn', li), hasImage: () => !!x.image, setImage: u => { x.image = u; } });
  });
  $('.drafts').addEventListener('input', refresh);
  refresh();
  dlgSubmit = async () => {
    const todo = items().filter(li => $('.qOn', li).checked);
    if (!todo.length) { toast(t('quickNone')); return false; }
    for (const li of todo) {                                   // check everything before saving anything
      const tot = $('.qTotal', li), own = tot && parseRanges($('.qOwn', li).value);
      const bad = !$('.qTitle', li).value.trim() ? $('.qTitle', li) : tot && !$('.qWho', li).value ? $('.qWho', li)
        : tot && !own ? $('.qOwn', li) : tot && (!+tot.value || own.some(v => v > +tot.value)) ? tot : null;
      if (bad) { bad.focus(); toast(t('quickFix')); return false; }
    }
    let done = 0;
    try {
      for (const li of todo) {
        const x = rows[+li.dataset.n], who = $('.qWho', li).value || null, title = $('.qTitle', li).value, price = num($('.qPrice', li).value);
        if ($('.qTotal', li)) {
          await api.call('save_series', { p_id: null, p_person: who, p_title: title, p_url: x.url, p_image_url: x.image || null, p_price: price, p_notes: null,
            p_total: +$('.qTotal', li).value, p_running: false, p_owned: parseRanges($('.qOwn', li).value), p_ordered: [], p_author: $('.qAuthor', li).value });
        } else {
          const host = x.url ? new URL(x.url).hostname : '', key = Object.keys(HOSTS).find(k => host.includes(k));
          const id = await api.call('save_item', { p_id: null, p_recipient: who, p_title: title, p_url: x.url, p_image_url: x.image || null, p_price: price, p_notes: null,
            p_priority: 2, p_tags: autoTags(title), p_shop: key && platforms().includes(HOSTS[key]) ? HOSTS[key] : null, p_city: null, p_occasion: null, p_visible: !who || who === S.me });
          li.remove(); done++;                                 // saved: a retry must not add it twice
          if (who && who !== S.me && $('.qBought', li).checked) {
            await api.call('claim', { p_id: id, p_claim: true });
            await api.call('set_purchased', { p_id: id, p_value: true });
          }
          continue;
        }
        li.remove(); done++;
      }
    } catch (e) { fail(e); refresh(); try { await reload(); } catch {} return items().length ? false : true; }
    await reload(); toast(t('quickDone', { n: done }));
  };
}

/* ---------------- history ---------------- */
function viewHistory() {
  let rows = S.items.filter(i => i.given_at);
  if (S.histPerson) rows = rows.filter(i => isFor(i, S.histPerson));
  rows.sort((a, b) => b.given_at.localeCompare(a.given_at));
  const years = [...new Set(rows.map(i => parseD(i.given_at).getFullYear()))];
  return `
  <div class="listHead"><div><h2>${t('history')}</h2><p class="note">${t('historyNote')}</p></div>
    <button type="button" class="btn" data-act="addHistory">${t('addPast')}</button></div>
  <div class="tools"><select id="histPerson" aria-label="${t('forWhom')}">${opts([['', t('everyone')], ...S.people.map(p => [p.id, p.name])], S.histPerson)}</select></div>
  ${years.map(y => `<h3 class="year">${y}</h3><ul class="hist">${rows.filter(i => parseD(i.given_at).getFullYear() === y).map(i => `
    <li><span class="what">${esc(i.title)}</span>
      <span class="who">${t('fromTo', { from: esc(namesList(givers(i)) || '?'), to: esc(forsOf(i).length > 1 ? namesList(forsOf(i)) : i.recipient_id === S.me ? t('youLower') : nameOf(i.recipient_id)) })}</span>
      <span class="when">${esc(fmtDate(i.given_at))}</span>
      ${i.added_by_id === S.me || givers(i).includes(S.me) ? `<span><button type="button" class="link" data-act="setGivers" data-id="${esc(i.id)}">${t('editGivers')}</button><button type="button" class="link" data-act="del" data-id="${esc(i.id)}">${t('remove')}</button></span>` : ''}</li>`).join('')}</ul>`).join('')
    || `<div class="empty">${mascot(season())}<h3>${t('historyEmpty')}</h3><p>${t('historyEmptyHint')}</p></div>`}`;
}

/* ---------------- family settings ---------------- */
function viewFamily() {
  const occ = occasionsAll();
  const sel = new Set(platforms());
  return `
  <div class="listHead"><div><h2>${esc(groupsLabel())}</h2><p class="note">${t(S.groups.length > 1 ? 'groupsPageNote' : 'familyNote')}</p></div><div class="row"><button type="button" class="btn ghost" data-act="feedback">💬 ${t('fbButton')}</button>${installed() ? '' : `<button type="button" class="btn ghost" data-act="installGuide">📱 ${t('installLink')}</button>`}</div></div>
  <div class="panels">
    ${viewGroups()}
    <section class="box wide" id="fbBox" hidden></section>
    <section class="box">
      <div class="boxHead"><h3>${t('occasions')}</h3><button type="button" class="btn small" data-act="addOcc">${t('addOccasion')}</button></div>
      <ul class="rows">${occ.map(o => {
        const n = daysUntil(o.date);
        return `<li><span><b>${esc(o.name)}</b><br><small>${esc(fmtDate(o.date))} · ${n < 0 ? t('past') : n === 0 ? t('todayShort') : t('inDays', { n })}${o.person_id && !o.bday ? ' · ' + esc(nameOf(o.person_id)) : ''}</small></span>
          ${o.real ? `<span><button type="button" class="link" data-act="editOcc" data-id="${esc(o.id)}">${t('edit')}</button><button type="button" class="link" data-act="delOcc" data-id="${esc(o.id)}">${t('remove')}</button></span>` : `<small class="note">${t('fromProfile')}</small>`}</li>`;
      }).join('') || `<li class="note">${t('noOccasions')}</li>`}</ul>
    </section>
    <section class="box wide">
      <h3>${t('whereWeShop')}</h3><p class="note">${t('whereNote')}</p>
      <div class="toggles">${PLATFORMS.map(x => `<label class="tog"><input type="checkbox" name="plat" value="${x.id}"${sel.has(x.id) ? ' checked' : ''}><span>${esc(x.local ? t('localShops') : x.name)}</span></label>`).join('')}</div>
      <h4>${t('cities')}</h4>
      <div class="toggles" id="cityChips">${cities().map(c => `<span class="tog on">${esc(c)}<button type="button" class="x" data-act="delCity" data-c="${esc(c)}" aria-label="${t('remove')} ${esc(c)}">×</button></span>`).join('')}</div>
      <div class="row"><input id="newCity" placeholder="${t('cityPh')}" maxlength="60"><button type="button" class="btn ghost" data-act="addCity">${t('addCity')}</button></div>
      <div class="row"><button type="button" class="btn" data-act="saveShops">${t('saveShops')}</button></div>
    </section>
    <section class="box">
      <h3>${t('thisDevice')}</h3>
      <label>${t('language')} <select id="langSel">${opts([['en', 'English'], ['fr', 'Français']], getLang())}</select></label>
      <label>${t('seasonLabel')} <select id="themeSel">${opts([['auto', t('season_auto')], ...Object.keys(THEMES).map(k => [k, t('season_' + k)])], themeChoice())}</select></label>
      <label>${t('myShopCity')} <select id="shopCitySel">${opts([['', t('fromMyProfile')], ...cities().map(c => [c, c])], S.shopCity)}</select></label>
      ${api.kind === 'demo' ? `<button type="button" class="link" data-act="resetDemo">${t('resetDemo')}</button>` : ''}
    </section>
  </div>`;
}

/* ---------------- groups ---------------- */
const groupsLabel = () => S.groups.length === 1 ? S.groups[0].name : S.groups.length ? t('groupsTab') : t('family');
const G = id => S.groups.find(g => g.id === id);
const groupName = id => G(id)?.name || '?';
const amAdmin = g => !!g.members.find(m => m.id === S.me)?.admin;
const canAddTo = g => amAdmin(g) || g.open;
// all boxes ticked = every group ('{}'); only on the form when there is more than one group
const groupsArg = () => {
  const boxes = [...document.querySelectorAll('input[name="fgrp"]')];
  if (!boxes.length) return {};
  const on = boxes.filter(b => b.checked).map(b => b.value);
  return { p_groups: on.length === boxes.length ? [] : on };
};
const inviteLink = g => location.origin + location.pathname + location.search + '#join=' + encodeURIComponent(g.code);
function viewGroups() {
  return `<section class="box wide groups">
    <div class="boxHead"><h3>${t('groupsTitle')}</h3><span class="row">
      <button type="button" class="btn small" data-act="newGroup">+ ${t('newGroup')}</button>
      <button type="button" class="btn ghost small" data-act="joinGroup">${t('joinGroup')}</button></span></div>
    <p class="note">${t('groupsNote')}</p>
    ${S.groups.map(g => {
      const admin = amAdmin(g), mine = g.members.find(m => m.id === S.me);
      return `<article class="group">
        <div class="boxHead"><h4>👥 ${esc(g.name)} <small class="note">· ${(g.members.length === 1 ? t('onePerson') : t('nPeople', { n: g.members.length }))}${g.open ? '' : ' · ' + t('adminsOnly')}</small></h4>
          <span class="row">${g.code ? `<button type="button" class="btn small" data-act="invite" data-g="${esc(g.id)}">${t('invite')}</button>` : ''}
          ${canAddTo(g) ? `<button type="button" class="btn ghost small" data-act="addToGroup" data-g="${esc(g.id)}">${t('addPerson')}</button>` : ''}
          ${admin ? `<button type="button" class="btn ghost small" data-act="editGroup" data-g="${esc(g.id)}">${t('settings')}</button>` : ''}</span></div>
        <label class="check showList"><input type="checkbox" data-act="showList" data-g="${esc(g.id)}"${mine?.show_list !== false ? ' checked' : ''}> ${t('showMyList', { group: esc(g.name) })}</label>
        <ul class="rows">${g.members.map(m => {
          const p = P(m.id); if (!p) return '';
          return `<li><span><b>${esc(p.name)}</b>${p.id === S.me ? ` (${t('you')})` : ''}${m.admin ? ` <span class="tag line">${t('admin')}</span>` : ''}${!m.show_list ? ` <span class="tag line">🔒 ${t('listPrivateHere')}</span>` : ''}<br><small>${p.linked ? t('hasAccount') : t('managed')}${p.city ? ' · ' + esc(p.city) : ''}</small></span>
            <span>${canManage(p.id) ? `<button type="button" class="link" data-act="profile" data-id="${esc(p.id)}">${t('editProfile')}</button>` : ''}
            ${p.linked ? `<button type="button" class="link" data-act="resetPin" data-id="${esc(p.id)}">${t('resetPin')}</button>` : ''}
            ${admin && p.id !== S.me ? `<button type="button" class="link" data-act="groupAdmin" data-g="${esc(g.id)}" data-id="${esc(p.id)}" data-v="${m.admin ? '' : '1'}">${t(m.admin ? 'unmakeAdmin' : 'makeAdmin')}</button>
              <button type="button" class="link" data-act="groupRemove" data-g="${esc(g.id)}" data-id="${esc(p.id)}">${t('removeFromGroup')}</button>` : ''}
            ${p.id === S.me ? `<button type="button" class="link" data-act="groupRemove" data-g="${esc(g.id)}" data-id="${esc(p.id)}">${t('leaveGroup')}</button>` : ''}</span></li>`;
        }).join('')}</ul></article>`;
    }).join('') || `<p class="note">${t('noGroups')}</p>`}
  </section>`;
}
const newCode = () => { const w = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(10)); return [...b].map(x => w[x % w.length]).join('').replace(/(.{5})(.{5})/, '$1-$2'); };
function groupDialog(g) {
  openDialog(g ? t('groupSettings', { name: g.name }) : t('newGroup'), `
    <label>${t('groupName')} <input id="gName" maxlength="40" required value="${esc(g?.name || '')}" placeholder="${t('groupNamePh')}"></label>
    <label>${t('groupCode')}<span class="inline"><input id="gCode" minlength="6" maxlength="100" required autocomplete="off" value="${esc(g?.code || newCode())}"><button type="button" id="gGen" class="btn ghost small">${t('newCodeBtn')}</button></span></label>
    <p class="note">${t(g ? 'codeChangeNote' : 'codeNote')}</p>
    <fieldset><legend>${t('whoCanAdd')}</legend><div class="toggles">
      <label class="tog"><input type="radio" name="gOpen" value="1"${!g || g.open ? ' checked' : ''}><span>${t('everyoneCanAdd')}</span></label>
      <label class="tog"><input type="radio" name="gOpen" value="0"${g && !g.open ? ' checked' : ''}><span>${t('onlyAdmins')}</span></label></div></fieldset>
    ${g ? `<button type="button" id="gDel" class="link danger">${t('deleteGroup')}</button>` : ''}`,
  async () => {
    const name = $('#gName').value, code = $('#gCode').value, open = document.querySelector('input[name="gOpen"]:checked').value === '1';
    if (!g) {
      const id = await act('create_group', { p_name: name, p_code: code }, t('groupCreated'));
      if (id && id !== true && !open) await act('save_group', { p_id: id, p_name: name, p_code: code, p_open: false });
      return id !== false;
    }
    return (await act('save_group', { p_id: g.id, p_name: name, p_code: code, p_open: open }, t('saved'))) !== false;
  }, g ? t('save') : t('create'));
  $('#gGen').addEventListener('click', () => { $('#gCode').value = newCode(); });
  $('#gDel')?.addEventListener('click', e => confirmTwice(e.currentTarget, t('deleteGroupSure'), async () => {
    $('#dlg').close(); await act('delete_group', { p_id: g.id }, t('groupDeleted'));
  }));
}
function inviteDialog(g) {
  const link = inviteLink(g);
  openDialog(t('inviteTo', { name: g.name }), `
    <p>${t('inviteNote', { name: esc(g.name) })}</p>
    <label>${t('inviteLink')} <input id="iLink" readonly value="${esc(link)}"></label>
    <div class="row">${navigator.share ? `<button type="button" id="iShare" class="btn">${t('share')}</button>` : ''}<button type="button" id="iCopy" class="btn ghost">${t('copyLink')}</button></div>
    <p class="note">${t('orCode')} <b class="code">${esc(g.code)}</b></p>
    <p class="note">${t('inviteWarn')}</p>`, () => true, t('done'));
  $('#dlgCancel').hidden = true;
  $('#dlg').addEventListener('close', () => { $('#dlgCancel').hidden = false; }, { once: true });
  $('#iCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); } catch { $('#iLink').select(); document.execCommand('copy'); }
    toast(t('linkCopied'));
  });
  $('#iShare')?.addEventListener('click', () => navigator.share({ title: t('inviteTo', { name: g.name }), text: t('shareText', { name: g.name }), url: link }).catch(() => {}));
}
function addToGroupDialog(g) {
  const others = S.people.filter(p => !g.members.some(m => m.id === p.id));
  openDialog(t('addPersonTo', { name: g.name }), `
    ${others.length ? `<label>${t('someoneIKnow')} <select id="aWho">${opts([['', '–'], ...others.map(p => [p.id, p.name])], '')}</select></label><p class="note">${t('orNew')}</p>` : ''}
    <label>${t('newPersonName')} <input id="aName" maxlength="40" placeholder="${t('newPersonPh')}"></label>
    <p class="note">${t('addPersonNote')}</p>`,
  async () => {
    const who = $('#aWho')?.value, name = $('#aName').value.trim();
    if (who) return (await act('group_add', { p_group: g.id, p_person: who }, t('added'))) !== false;
    if (!name) { toast(t('pickOrName')); return false; }
    return (await act('add_member', { p_name: name, p_group: g.id }, t('added'))) !== false;
  }, t('add'));
}
function joinGroupDialog(code = '') {
  openDialog(t('joinGroup'), `<p class="note">${t('joinGroupNote')}</p>
    <label>${t('groupCode')} <input id="jCode" required autocomplete="off" value="${esc(code)}"></label>`,
  async () => {
    try {
      const r = await api.joinGroup($('#jCode').value.trim());
      await reload(); toast(t('joinedGroup', { name: groupName(r) })); return true;
    } catch (e) { fail(e); return false; }
  }, t('join'));
}
// invitation links: #join=CODE (never sent to the server, cleared at once)
addEventListener('hashchange', () => { if (!$('#main').hidden && /^#join=/.test(location.hash)) { const c = takeInvite(); if (c) joinGroupDialog(c); } else if (/^#join=/.test(location.hash)) start(); });
function takeInvite() {
  const m = location.hash.match(/^#join=(.+)$/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  try { return decodeURIComponent(m[1]).trim(); } catch { return null; }
}

/* ---------------- bugs and ideas ---------------- */
// "Chrome on Android": enough to reproduce a bug, nothing that identifies the phone
function deviceLabel() {
  const u = navigator.userAgent;
  const os = /iPhone|iPad|iPod/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'other';
  const br = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /SamsungBrowser/.test(u) ? 'Samsung' : /CriOS|Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'other';
  return `${br} on ${os}, ${innerWidth}×${innerHeight}${installed() ? ', installed app' : ''}`;
}
const pageLabel = () => S.view === S.me ? 'my list' : ({ pool: 'open ideas', shopping: 'my shopping', history: 'history', family: 'groups page' })[S.view] || 'someone else\'s list';
function feedbackDialog() {
  const from = pageLabel();
  openDialog(t('fbTitle'), `
    <fieldset><legend>${t('fbKind')}</legend><div class="toggles">
      <label class="tog"><input type="radio" name="fbKind" value="bug" checked><span>🐞 ${t('fbBug')}</span></label>
      <label class="tog"><input type="radio" name="fbKind" value="idea"><span>💡 ${t('fbIdea')}</span></label></div></fieldset>
    <label><span id="fbLabel">${t('fbBugLabel')}</span> <textarea id="fbBody" rows="6" maxlength="2000" required minlength="3"></textarea></label>
    <label class="check"><input type="checkbox" id="fbDevice" checked> ${t('fbDevice', { d: esc(deviceLabel()) })}</label>
    <p class="note">${t('fbNote')}</p>`,
  async () => {
    const kind = document.querySelector('input[name="fbKind"]:checked').value;
    return (await act('send_feedback', { p_kind: kind, p_body: $('#fbBody').value, p_page: from, p_device: $('#fbDevice').checked ? deviceLabel() : null }, t('fbThanks'))) !== false;
  }, t('send'));
  document.querySelectorAll('input[name="fbKind"]').forEach(x => x.addEventListener('change', () => {
    const bug = x.value === 'bug' && x.checked || (x.value === 'idea' && !x.checked);
    $('#fbLabel').textContent = t(bug ? 'fbBugLabel' : 'fbIdeaLabel');
  }));
}
// shown on the groups page: your own requests, or all of them for the admins of the first group
async function loadFeedback() {
  const box = $('#fbBox'); if (!box) return;
  let r; try { r = await api.call('feedback_list', {}); } catch (e) { console.warn(e); return; }
  if (!box.isConnected || !r?.items?.length) { box.hidden = true; return; }
  const st = s => t('fbSt_' + s);
  box.hidden = false;
  box.innerHTML = `<h3>${t(r.admin ? 'fbAllTitle' : 'fbMineTitle')}</h3>${r.admin ? `<p class="note">${t('fbAdminNote')}</p>` : ''}
    <ul class="rows fb">${r.items.map(f => `<li data-id="${esc(f.id)}"><div>
      <b>${f.kind === 'bug' ? '🐞' : '💡'} ${esc(f.body)}</b><br>
      <small>${esc(fmtDate(f.created_at.slice(0, 10)))}${f.author ? ' · ' + esc(f.author) : ''}${f.page ? ' · ' + esc(f.page) : ''}${f.device ? ' · ' + esc(f.device) : ''}</small>
      ${r.admin ? `<div class="inline"><select class="fbSt" aria-label="${t('fbStatus')}">${opts(['new', 'planned', 'done', 'no'].map(s => [s, st(s)]), f.status)}</select>
        <input class="fbReply" maxlength="1000" value="${esc(f.reply || '')}" placeholder="${t('fbReplyPh')}" aria-label="${t('fbReplyPh')}">
        <button type="button" class="btn ghost small" data-act="fbSave">${t('save')}</button></div>`
        : `<p class="note"><span class="tag line">${st(f.status)}</span>${f.reply ? ' ' + esc(f.reply) : ''}</p>`}
    </div></li>`).join('')}</ul>`;
}

/* ---------------- dialogs ---------------- */
const getVis = () => document.querySelector('input[name="fvis"]:checked')?.value || 'me';
function itemDialog(item, preset = {}) {
  const it = item || { recipient_id: preset.recipient ?? S.me, title: preset.title || '', url: preset.url || '', image_url: preset.image || null, price: preset.price ?? null, notes: '', priority: 2, tags: preset.tags || [], shop: preset.shop || '', city: '', occasion_id: '' };
  const enabled = platforms();
  const isOther = it.shop && !platform(it.shop);
  const occVal = (it.tags || []).includes('birthday') ? '__bday' : it.occasion_id || '';
  S.photo = { url: it.image_url || null, blob: null };
  let touchedTags = !!item || !!(preset.tags && preset.tags.length);
  openDialog(item ? t('editIdea') : t('addIdea'), `
    <label>${t('forWhom')} <select id="fFor">${peopleOpts(it.recipient_id || '', [['', t('openIdeaAnyone')]])}</select></label>
    <details id="fAlsoBox" class="alsoFor"${(it.also_for || []).length ? ' open' : ''}><summary>${t('alsoFor')}</summary>
      ${giverToggles('fAlso', it.also_for || [], p => p.list_shown !== false)}<p class="note">${t('alsoForNote')}</p></details>
    <fieldset class="visField"><legend>${t('visibility')}</legend><div class="toggles">
      <label class="tog"><input type="radio" name="fvis" value="me"><span>🔒 <span id="fvisMe">${t('visPrivate')}</span></span></label>
      <label class="tog" id="fvisGivers"><input type="radio" name="fvis" value="givers"><span>🎁 ${t('visGivers')}</span></label>
      <label class="tog"><input type="radio" name="fvis" value="all"><span>👁 ${t('visVisible')}</span></label>
    </div><p id="fHint" class="note" aria-live="polite"></p>
    ${S.groups.length > 1 ? `<p class="gLabel">${t('whichGroups')}</p><div class="toggles">${S.groups.map(g => `<label class="tog"><input type="checkbox" name="fgrp" value="${esc(g.id)}"${!it.groups || it.groups.includes(g.id) ? ' checked' : ''}><span>👥 ${esc(g.name)}</span></label>`).join('')}</div>` : ''}</fieldset>
    <label>${t('whatIsIt')} <input id="fTitle" maxlength="120" required value="${esc(it.title)}" placeholder="${t('titlePh')}"></label>
    <p id="fDup" class="warn" hidden></p>
    <label>${t('link')}<span class="inline"><input id="fUrl" type="url" inputmode="url" value="${esc(it.url || '')}" placeholder="https://..."><button type="button" id="fFill" class="btn ghost small">${t('fillFromLink')}</button></span></label>
    <div class="photoRow"><img id="fImg" alt="" hidden><label class="btn ghost small filebtn">${t('addPhoto')}<input id="fPhoto" type="file" accept="image/*"></label><button type="button" id="fImgDel" class="link" hidden>${t('removePhoto')}</button></div>
    <div class="two">
      <label>${t('price')} <input id="fPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${it.price ?? ''}"></label>
      <label>${t('howMuch')} <select id="fPrio">${opts([['1', t('prio1')], ['2', t('prio2')], ['3', t('prio3')]], String(it.priority))}</select></label>
    </div>
    <div class="two">
      <label>${t('occasion')} <select id="fOcc">${opts([['', t('anyTime')], ...S.occasions.map(o => [o.id, o.name]), ['__bday', t('birthday')]], occVal)}</select></label>
      <label>${t('whereToBuy')} <select id="fShop">${opts([['', t('anywhere')], ...enabled.map(x => [x, shopName(x)]), ['__other', t('otherShop')]], isOther ? '__other' : it.shop || '')}</select></label>
    </div>
    <div class="two">
      <label id="fShopNameL"${isOther ? '' : ' hidden'}>${t('shopName')} <input id="fShopName" maxlength="60" value="${esc(isOther ? it.shop : '')}"></label>
      <label>${t('city')} <input id="fCity" maxlength="60" list="cityList" value="${esc(it.city || '')}" placeholder="${t('cityPh')}"></label>
    </div>
    <datalist id="cityList">${cities().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <fieldset><legend>${t('interestsLabel')}</legend>${tagToggles('ftag', (it.tags || []).filter(x => TAGS[x]))}</fieldset>
    <label>${t('notes')} <textarea id="fNotes" maxlength="500" rows="3" placeholder="${t('notesPh')}">${esc(it.notes || '')}</textarea></label>`,
  async () => {
    const recipient = $('#fFor').value || null;
    let image = S.photo?.url || null;
    try { if (S.photo?.blob) image = await api.uploadPhoto(S.photo.blob); }
    catch (e) { fail(e); return false; }
    const occ = $('#fOcc').value;
    const shopSel = $('#fShop').value;
    const tags = checked('ftag');
    if (occ === '__bday') tags.push('birthday');
    const args = {
      p_id: item?.id || null, p_recipient: recipient, p_title: $('#fTitle').value, p_url: normUrl($('#fUrl').value) || null,
      p_image_url: image, p_price: num($('#fPrice').value), p_notes: $('#fNotes').value, p_priority: +$('#fPrio').value,
      p_tags: tags, p_shop: shopSel === '__other' ? $('#fShopName').value : shopSel || null, p_city: $('#fCity').value,
      p_occasion: occ && occ !== '__bday' ? occ : null, p_visible: getVis() === 'all', p_only_me: getVis() === 'me' && isForOther(recipient), ...groupsArg(),
      p_also: recipient ? checked('fAlso').filter(x => x !== recipient) : []
    };
    if (document.querySelector('input[name="fgrp"]') && !document.querySelector('input[name="fgrp"]:checked')) { toast(t('pickAGroup')); return false; }
    return (await act('save_item', args, item ? t('saved') : t('added'))) !== false;
  });

  // the "givers" choice only exists for someone else; it is the default there (a surprise)
  const setVis = v => {
    const other = isForOther($('#fFor').value || null);
    $('#fvisGivers').hidden = !other; $('#fvisMe').textContent = t(other ? 'visMe' : 'visPrivate');
    if (!other && v === 'givers') v = 'me';
    document.querySelector(`input[name="fvis"][value="${v}"]`).checked = true;
  };
  setVis(item ? visOf(item) : isForOther(it.recipient_id || null) ? 'givers' : 'all');
  document.querySelectorAll('input[name="fvis"]').forEach(x => x.addEventListener('change', () => hint()));
  const showImg = () => {
    const u = S.photo?.url;
    $('#fImg').hidden = !u; $('#fImgDel').hidden = !u;
    if (u) $('#fImg').src = u;
  };
  const hint = () => {
    const r = $('#fFor').value || null, also = r ? checked('fAlso').filter(x => x !== r) : [];
    const h = visHint(r, getVis());
    $('#fHint').textContent = also.length ? h.split(nameOf(r)).join(namesList([r, ...also])) : h;
  };
  const dup = () => {
    const r = $('#fFor').value, title = $('#fTitle').value.trim();
    const past = r && title.length > 2 && pastMatch(r, title, item?.id);
    const onList = r && title.length > 2 && S.items.find(i => i.id !== item?.id && !i.given_at && i.recipient_id === r && similar(i.title, title));
    const el = $('#fDup');
    el.hidden = !(past || onList);
    el.textContent = past ? t('dupPast', { name: nameOf(r), title: past.title, year: parseD(past.given_at).getFullYear() })
      : onList ? t('dupList', { title: onList.title }) : '';
  };
  const autoTag = () => {
    if (touchedTags) return;
    const guess = autoTags($('#fTitle').value);
    document.querySelectorAll('input[name="ftag"]').forEach(x => { x.checked = guess.includes(x.value); });
  };
  showImg(); hint(); dup();
  // a new person gets the safe default again: surprises start private
  // the main person is never also in "also for"; an open idea is for nobody yet
  const alsoSync = () => {
    const r = $('#fFor').value; $('#fAlsoBox').hidden = !r;
    document.querySelectorAll('input[name="fAlso"]').forEach(x => { const hide = x.value === r; x.closest('label').hidden = hide; if (hide) x.checked = false; });
  };
  alsoSync();
  document.querySelectorAll('input[name="fAlso"]').forEach(x => x.addEventListener('change', () => hint()));
  $('#fFor').addEventListener('change', () => { setVis(isForOther($('#fFor').value || null) ? 'givers' : 'all'); hint(); dup(); alsoSync(); });
  $('#fTitle').addEventListener('input', () => { dup(); autoTag(); });
  document.querySelectorAll('input[name="ftag"]').forEach(x => x.addEventListener('change', () => { touchedTags = true; }));
  $('#fShop').addEventListener('change', () => { $('#fShopNameL').hidden = $('#fShop').value !== '__other'; });
  $('#fFill').addEventListener('click', () => fillFromLink(showImg, dup, autoTag));
  $('#fUrl').addEventListener('change', () => { if (!$('#fTitle').value.trim()) fillFromLink(showImg, dup, autoTag); });
  wirePhoto(showImg);
}
function wirePhoto(showImg) {
  $('#fImgDel').addEventListener('click', () => { S.photo = { url: null, blob: null }; $('#fPhoto').value = ''; showImg(); });
  $('#fPhoto').addEventListener('change', async () => {
    const file = $('#fPhoto').files[0]; if (!file) return;
    try {
      const blob = await shrink(file, api.kind === 'demo' ? 480 : 1000);
      S.photo = { blob, url: URL.createObjectURL(blob) };
      showImg();
    } catch (e) { toast(t('err_photo')); console.error(e); }
  });
}

async function shrink(file, max) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('photo'))), 'image/jpeg', 0.82));
}

const HOSTS = { amazon: 'amazon', etsy: 'etsy', fnac: 'fnac', vinted: 'vinted', decathlon: 'decathlon', leboncoin: 'leboncoin', ebay: 'ebay', ikea: 'ikea', zalando: 'zalando', cultura: 'cultura', natureetdecouvertes: 'natdec', elcorteingles: 'elcorteingles' };
function titleFromUrl(u) {
  try {
    const segs = new URL(u).pathname.split('/').filter(Boolean).map(s => decodeURIComponent(s).replace(/\.[a-z]{2,5}$/i, ''));
    const best = segs.filter(s => /[a-z].*[-_+ ].*[a-z]/i.test(s)).sort((a, b) => b.length - a.length)[0] || '';
    const w = best.replace(/[-_+]+/g, ' ').split(' ').filter(x => !(/\d/.test(x) && x.length > 5)).join(' ').trim();
    return w ? w[0].toUpperCase() + w.slice(1, 120) : '';
  } catch { return ''; }
}
async function fillFromLink(showImg, dup, autoTag) {
  const url = normUrl($('#fUrl').value);
  if (!url) return;
  $('#fUrl').value = url;
  let info = null;
  if (api.features.preview) {
    $('#fFill').disabled = true;
    try { info = await api.linkPreview(url); if (info?.error) info = null; } catch { info = null; }
    $('#fFill').disabled = false;
  }
  const guess = titleFromUrl(url);
  const title = info?.title || guess;
  if (title && !$('#fTitle').value.trim()) $('#fTitle').value = title;
  const sameMoney = !info?.currency || info.currency.toUpperCase() === (C.currency || 'EUR');   // never fill pounds as euros
  if (info?.price && sameMoney && !$('#fPrice').value) $('#fPrice').value = info.price;
  if (info?.image && !S.photo?.url) { S.photo = { url: info.image, blob: null }; showImg(); }
  try {
    const host = new URL(url).hostname;
    const key = Object.keys(HOSTS).find(k => host.includes(k));
    if (key && !$('#fShop').value && platforms().includes(HOSTS[key])) $('#fShop').value = HOSTS[key];
  } catch {}
  dup(); autoTag();
  toast(info ? t('filled') : title ? t('filledGuess') : t('couldNotRead'));
}

function profileDialog(pid) {
  const p = P(pid);
  openDialog(pid === S.me ? t('myProfile') : t('profileOf', { name: p.name }), `
    <label>${t('name')} <input id="pName" maxlength="40" required value="${esc(p.name)}"></label>
    <div class="two">
      <label>${t('birthdayLabel')} <input id="pBday" type="date" value="${esc(p.birthday || '')}"></label>
      <label>${t('ageGroup')} <select id="pAge">${opts([['', '–'], ...['baby', 'kid', 'teen', 'adult', 'senior'].map(a => [a, t('age_' + a)])], p.age_group || '')}</select></label>
    </div>
    <div class="two">
      <label>${t('city')} <input id="pCity" maxlength="60" list="pCities" value="${esc(p.city || '')}" placeholder="${t('cityPh')}"></label>
      <label>${t('budget')} <input id="pBudget" type="number" min="0" step="1" value="${p.budget ?? ''}"></label>
    </div>
    <datalist id="pCities">${cities().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <fieldset id="pInts"><legend>${t('interestsLabel')}</legend><p class="note">${t('interestsHint')}</p>${tagToggles('ptag', p.interests)}
      <div class="inline"><input id="pNew" maxlength="40" list="pKnown" placeholder="${t('interestPh')}" aria-label="${t('addInterest')}" autocomplete="off"><button type="button" id="pAdd" class="btn ghost small">${t('add')}</button></div>
      <datalist id="pKnown">${[...new Set(S.people.flatMap(x => x.interests).filter(x => !TAGS[x]))].map(x => `<option value="${esc(x)}">`).join('')}</datalist></fieldset>
    <p class="note">${t('sizesMoved')}</p>`,
  async () => { addOwn(); return (await act('save_profile', {
    p_person: pid, p_name: $('#pName').value, p_birthday: $('#pBday').value || null, p_city: $('#pCity').value,
    p_age_group: $('#pAge').value, p_interests: checked('ptag'), p_sizes: p.sizes, p_dislikes: p.dislikes,
    p_budget: num($('#pBudget').value)
  }, t('saved'))) !== false; });
  // "vélo, Japon": ticks the built-in one when it exists, else adds a new one, already ticked
  const addOwn = () => {
    for (const raw of $('#pNew').value.split(/[,;]/)) {
      const v = raw.trim().replace(/\s+/g, ' '); if (!v) continue;
      const boxes = [...document.querySelectorAll('input[name="ptag"]')];
      const same = boxes.find(b => [b.value, tagLabel(b.value, 'en'), tagLabel(b.value, 'fr')].some(x => fold(x) === fold(v)));
      if (same) { same.checked = true; continue; }
      const l = document.createElement('label'); l.className = 'tog';
      l.innerHTML = `<input type="checkbox" name="ptag" value="${esc(v)}" checked><span>${esc(v)}</span>`;
      $('#pInts .toggles').append(l);
    }
    $('#pNew').value = '';
  };
  $('#pAdd').addEventListener('click', () => { addOwn(); $('#pNew').focus(); });
  $('#pNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });
}
const dropInterest = (p, x) => act('save_profile', { p_person: p.id, p_name: p.name, p_birthday: p.birthday, p_city: p.city, p_age_group: p.age_group,
  p_interests: p.interests.filter(i => i !== x), p_sizes: p.sizes, p_dislikes: p.dislikes, p_budget: p.budget }, t('interestGone', { name: tagLabel(x, getLang()) }));

function chipDialog(i) {
  const share = myShare(i);
  const left = i.price ? Math.max(0, i.price - raised(i) + (share ? +share.amount : 0)) : null;
  const others = i.contributions.filter(c => c.person_id !== S.me).length;
  const suggest = share ? share.amount : left != null ? Math.ceil(left / Math.max(1, Math.min(3, S.people.length - 2 - others))) : '';
  openDialog(t('chipInFor', { title: i.title }), `
    <p class="note">${i.price ? t('raisedOf', { r: money(raised(i)), p: money(i.price) }) : t('raised', { r: money(raised(i)) })}. ${t('chipNote', { name: esc(nameOf(i.recipient_id)) })}</p>
    <label>${t('myShare')} <input id="cAmount" type="number" min="0" step="1" required value="${suggest}"></label>
    ${share ? `<p class="note">${t('chipZero')}</p>` : ''}`,
  async () => (await act('contribute', { p_id: i.id, p_amount: num($('#cAmount').value) }, t('chipped'))) !== false, t('chipIn'));
}

const giverToggles = (name, sel, keep, except = []) => `<div class="toggles">${S.people.filter(p => !except.includes(p.id) && keep(p)).map(p =>
  `<label class="tog"><input type="checkbox" name="${name}" value="${esc(p.id)}"${sel.includes(p.id) ? ' checked' : ''}><span>${esc(p.id === S.me ? t('you') : p.name)}</span></label>`).join('')}</div>`;
// people buying a gift together: anyone else who can see that person's list
const seesListOf = (pid, rid) => S.groups.some(g => g.members.some(m => m.id === pid) && g.members.some(m => m.id === rid && m.show_list));
function claimWithDialog(i) {
  openDialog(t('buyTogetherTitle', { title: i.title }), `<p class="note">${t('buyTogetherNote', { name: esc(nameOf(i.recipient_id)) })}</p>
    ${giverToggles('cWith', i.with_ids || [], p => seesListOf(p.id, i.recipient_id), [i.claimed_by_id, ...forsOf(i)])}`,
  async () => (await act('claim_with', { p_id: i.id, p_with: checked('cWith') }, t('saved'))) !== false);
}
function giversDialog(i) {
  openDialog(t('editGivers'), `<p class="note">${t('giversNote', { title: esc(i.title) })}</p>${giverToggles('gGiver', givers(i), () => true, forsOf(i))}`,
  async () => {
    const g = checked('gGiver'); if (!g.length) { toast(t('pickAGiver')); return false; }
    return (await act('set_givers', { p_id: i.id, p_givers: g }, t('saved'))) !== false;
  });
}
// who sees an idea about someone else: three choices
function visDialog(i) {
  const name = nameOf(i.recipient_id), cur = visOf(i), taken = !!(i.claimed_by_id || i.contributions.length);
  const row = v => `<label class="tog vrow"><input type="radio" name="vdlg" value="${v}"${v === cur ? ' checked' : ''}${v === 'me' && taken ? ' disabled' : ''}>
    <span>${VIS_ICON[v]} <b>${esc(visLabel(i.recipient_id, v))}</b><small>${esc(visHint(i.recipient_id, v))}</small></span></label>`;
  openDialog(t('visibility'), `<div class="toggles vlist">${['me', 'givers', 'all'].map(row).join('')}</div>${taken ? `<p class="note">${t('visTakenNote')}</p>` : ''}`,
  async () => {
    const v = document.querySelector('input[name="vdlg"]:checked').value;
    if (v === cur) return true;
    if (v === 'all' && !confirm(t('visSure', { name }))) return false;
    return (await act('set_vis', { p_id: i.id, p_vis: v }, visHint(i.recipient_id, v))) !== false;
  });
}
function historyDialog() {
  openDialog(t('addPast'), `
    <label>${t('forWhom')} <select id="hFor" required>${peopleOpts(S.histPerson || '')}</select></label>
    <details class="alsoFor"><summary>${t('alsoFor')}</summary>${giverToggles('hAlso', [], () => true)}</details>
    <label>${t('whatWasIt')} <input id="hTitle" maxlength="120" required></label>
    <div class="two">
      <label>${t('when')} <input id="hDate" type="date" required value="${isoD(new Date())}"></label>
    </div>
    <fieldset><legend>${t('fromWhom')}</legend>${giverToggles('hGiver', [S.me], $q => true)}</fieldset>
    <label>${t('notes')} <input id="hNotes" maxlength="500"></label>`,
  async () => { if (!checked('hGiver').length) { toast(t('pickAGiver')); return false; } return (await act('add_history', { p_recipient: $('#hFor').value, p_title: $('#hTitle').value, p_given_at: $('#hDate').value, p_giver: null, p_givers: checked('hGiver'), p_notes: $('#hNotes').value, p_also: checked('hAlso').filter(x => x !== $('#hFor').value) }, t('added'))) !== false; });
}

function occasionDialog(o) {
  openDialog(o ? t('editOccasion') : t('addOccasion'), `
    <label>${t('name')} <input id="oName" maxlength="60" required value="${esc(o?.name || '')}" placeholder="${t('occasionPh')}"></label>
    <div class="two">
      <label>${t('date')} <input id="oDate" type="date" required value="${esc(o?.date || '')}"></label>
      <label>${t('forWhom')} <select id="oFor">${peopleOpts(o?.person_id || '', [['', t('everyone')]])}</select></label>
    </div>`,
  async () => (await act('save_occasion', { p_id: o?.id || null, p_name: $('#oName').value, p_date: $('#oDate').value, p_person: $('#oFor').value || null }, t('saved'))) !== false);
}

function memberDialog() {
  openDialog(t('addMember'), `<p class="note">${t('addMemberNote')}</p>
    <label>${t('name')} <input id="mName" maxlength="40" required></label>`,
  async () => (await act('add_member', { p_name: $('#mName').value, p_group: null }, t('added'))) !== false, t('add'));
}

/* ---------------- events ---------------- */
const confirmTwice = (b, label, fn) => {
  if (b.dataset.sure) return fn();
  b.dataset.sure = 1; const old = b.textContent; b.textContent = label;
  setTimeout(() => { delete b.dataset.sure; b.textContent = old; }, 3500);
};

$('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'SELECT' || ['bought', 'pick', 'volBought'].includes(b.dataset.act)) return;
  const id = b.dataset.id, it = S.items.find(i => i.id === id);
  const ser = S.series.find(s => s.id === id), vol = +b.dataset.n;
  switch (b.dataset.act) {
    case 'add': return itemDialog(null, { recipient: b.dataset.for || '' });
    case 'edit': return it && itemDialog(it);
    case 'quick': return quickDialog(b.dataset.for);
    case 'addSeries': return seriesDialog(null, b.dataset.for);
    case 'editSeries': return ser && seriesDialog(ser);
    case 'delSeries': return confirmTwice(b, t('sure'), () => act('delete_series', { p_id: id }, t('removedToast')));
    case 'vol': if (!ser) return;
      return ser.person_id === S.me ? tapVolume(ser, vol) : act('claim_volume', { p_id: id, p_volume: vol, p_claim: true }, t('volClaimed', { n: vol }));
    case 'volDrop': return act('claim_volume', { p_id: id, p_volume: vol, p_claim: false });
    case 'volGiven': return confirmTwice(b, t('sureGiven'), () => act('volume_given', { p_id: id, p_volume: vol, p_date: isoD(new Date()) }, t('givenToast')));
    case 'del': return confirmTwice(b, t('sure'), () => act('delete_item', { p_id: id }, t('removedToast')));
    case 'claim': return act('claim', { p_id: id, p_claim: true }, t('claimed'));
    case 'prefs': return prefsDialog(P(id));
    case 'kids': return openKids(P(id), { t, lang: getLang, me: () => S.me, items: () => S.items, act: (n, a) => act(n, a), confetti, store, onClose: render });
    case 'claimWith': return claimWithDialog(S.items.find(x => x.id === id));
    case 'setGivers': return giversDialog(S.items.find(x => x.id === id));
    case 'vis': {
      if (!it) return;
      if (isForOther(it.recipient_id)) return visDialog(it);
      const v = it.visible ? 'me' : 'all';
      return act('set_vis', { p_id: id, p_vis: v }, visHint(it.recipient_id, v));
    }
    case 'selOn': S.sel = new Set(); return render();
    case 'selOff': S.sel = null; return render();
    case 'selAll': {
      const all = picks().filter(i => !i.purchased);
      S.sel = all.every(i => S.sel.has(i.id)) ? new Set() : new Set([...S.sel, ...all.map(i => i.id)]);
      document.querySelectorAll('#view [data-act="pick"]').forEach(x => { x.checked = S.sel.has(x.dataset.id); });
      return renderSelBar();
    }
    case 'selVis': {
      const v = b.dataset.v, list = picks().filter(i => S.sel.has(i.id) && visOf(i) !== v && (v !== 'givers' || isForOther(i.recipient_id))
        && (v !== 'me' || !(i.claimed_by_id || i.contributions.length)));
      if (!list.length) return toast(t('nothingToChange'));
      const other = v === 'all' && P(S.view) && S.view !== S.me;
      return other ? confirmTwice(b, t('visSureN', { n: list.length, name: nameOf(S.view) }), () => setVisibleMany(list, v)) : setVisibleMany(list, v);
    }
    case 'unclaim': return act('claim', { p_id: id, p_claim: false });
    case 'chip': return it && chipDialog(it);
    case 'unchip': return act('contribute', { p_id: id, p_amount: null });
    case 'given': return confirmTwice(b, t('sureGiven'), async () => { if ((await act('mark_given', { p_id: id, p_date: isoD(new Date()) }, t('givenToast'))) !== false) confetti(); });
    case 'assign': return act('assign', { p_id: id, p_recipient: b.dataset.p }, t('assigned', { name: nameOf(b.dataset.p) }));
    case 'installGuide': return installGuide();
    case 'profile': return profileDialog(id);
    case 'addInterest': profileDialog(id); $('#pInts').scrollIntoView({ block: 'center' }); return $('#pNew').focus({ preventScroll: true });
    case 'dropInterest': return P(id) && dropInterest(P(id), b.dataset.v);
    case 'ownIdea': return setIdeaOwned(S.view, b.dataset.idea, true);
    case 'unownIdea': return setIdeaOwned(S.view, b.dataset.idea, false);
    case 'moreRecs': S.recOffset += 6; return renderRecs();
    case 'ai': return askAi(id);
    case 'similar': return it && similarDialog(it);
    case 'book': return it && bookDialog(it);
    case 'useIdea': return itemDialog(null, { recipient: S.view, title: b.dataset.title, price: num(b.dataset.price), url: b.dataset.url || '', shop: b.dataset.shop || '', image: b.dataset.img || null, tags: (b.dataset.tags || '').split(' ').filter(x => TAGS[x]) });
    case 'addHistory': return historyDialog();
    case 'addOcc': return occasionDialog();
    case 'editOcc': return occasionDialog(S.occasions.find(o => o.id === id));
    case 'delOcc': return confirmTwice(b, t('sure'), () => act('delete_occasion', { p_id: id }, t('removedToast')));
    case 'addMember': return memberDialog();
    case 'showList': return act('group_show', { p_group: b.dataset.g, p_person: S.me, p_show: b.checked }, t(b.checked ? 'listShownToast' : 'listHiddenToast', { name: groupName(b.dataset.g) }));
    case 'feedback': return feedbackDialog();
    case 'fbSave': { const li = b.closest('li'); return act('feedback_status', { p_id: li.dataset.id, p_status: $('.fbSt', li).value, p_reply: $('.fbReply', li).value }, t('saved')); }
    case 'newGroup': return groupDialog(null);
    case 'editGroup': return groupDialog(G(b.dataset.g));
    case 'invite': return inviteDialog(G(b.dataset.g));
    case 'addToGroup': return addToGroupDialog(G(b.dataset.g));
    case 'joinGroup': return joinGroupDialog();
    case 'groupAdmin': return act('group_admin', { p_group: b.dataset.g, p_person: b.dataset.id, p_admin: !!b.dataset.v }, t('saved'));
    case 'groupRemove': return confirmTwice(b, t(b.dataset.id === S.me ? 'leaveSure' : 'removeSure'), () =>
      act('group_remove', { p_group: b.dataset.g, p_person: b.dataset.id }, t(b.dataset.id === S.me ? 'leftGroup' : 'removedPerson')));
    case 'addCity': {
      const c = $('#newCity').value.trim();
      if (c && !cities().some(x => fold(x) === fold(c))) { S.config.cities = [...cities(), c]; render(); }
      return;
    }
    case 'delCity': S.config.cities = cities().filter(x => x !== b.dataset.c); return render();
    case 'saveShops': return act('save_settings', { p_platforms: checked('plat'), p_cities: cities() }, t('saved'));
    case 'resetPin': return confirmTwice(b, t('resetPinSure'), async () => {
      const own = b.dataset.id === S.me, name = nameOf(b.dataset.id);
      await act('reset_pin', { p_person: b.dataset.id }, own ? undefined : t('pinReset', { name }));
      if (own) start();
    });
    case 'resetDemo': return confirmTwice(b, t('sure'), async () => { api.reset(); location.reload(); });
  }
});
$('#view').addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.act === 'pick') { el.checked ? S.sel.add(el.dataset.id) : S.sel.delete(el.dataset.id); return renderSelBar(); }
  if (el.dataset.act === 'volBought') return act('volume_purchased', { p_id: el.dataset.id, p_volume: +el.dataset.n, p_value: el.checked });
  if (el.dataset.act === 'bought') return act('set_purchased', { p_id: el.dataset.id, p_value: el.checked });
  if (el.dataset.act === 'assignSel' && el.value) return act('assign', { p_id: el.dataset.id, p_recipient: el.value }, t('assigned', { name: nameOf(el.value) }));
  if (el.id === 'histPerson') { S.histPerson = el.value; return render(); }
  if (el.id === 'langSel') { setLang(el.value); store.set('lang', el.value); applyStatic(); return render(); }
  if (el.id === 'themeSel') return setTheme(el.value);
  if (el.id === 'shopCitySel') { S.shopCity = el.value; store.set('shopCity', el.value); return render(); }
});
$('#view').addEventListener('toggle', e => { if (e.target.dataset?.ser) S.openSer[e.target.dataset.ser] = e.target.open; }, true);
$('#view').addEventListener('input', e => {
  const el = e.target;
  if (!['q', 'sort', 'occ', 'shop', 'city', 'avail'].includes(el.id)) return;
  S.f[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  renderList();
});
$('#view').addEventListener('keydown', e => {
  if (e.target.id === 'newCity' && e.key === 'Enter') { e.preventDefault(); $('[data-act=addCity]').click(); }
});

$('#tabs').addEventListener('scroll', e => e.currentTarget.classList.toggle('more', e.currentTarget.scrollLeft + e.currentTarget.clientWidth < e.currentTarget.scrollWidth - 4), { passive: true });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
// a new version published while the app stays open: offer to reload (never in the middle of filling a form)
const updates = initUpdates({ onUpdate: () => { $('#updateBar').hidden = false; } });
window.__checkUpdate = () => updates.check(true);
$('#updNow').addEventListener('click', () => {
  if ($('#dlg').open && !confirm(t('updLoseForm'))) return;
  location.reload();
});
$('#updLater').addEventListener('click', () => { $('#updateBar').hidden = true; });
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-view]'); if (!b) return;
  S.view = b.dataset.view; S.recOffset = 0; render(); window.scrollTo({ top: 0 });
});
function setTheme(v) { store.set('theme', v === 'auto' ? null : v); applyTheme(season()); drawSparkles(); render(); }
$('#seasonSel').addEventListener('change', e => setTheme(e.target.value));
$('#langBtn').addEventListener('click', () => {
  const l = getLang() === 'fr' ? 'en' : 'fr';
  setLang(l); store.set('lang', l); applyStatic();
  if (!$('#main').hidden) render(); else { renderHeaderLite(); if (!$('#pinForm').hidden) renderPin(); }
});
$('#signOut').addEventListener('click', async () => {
  try { await api.leave(); } catch (e) { return fail(e); }
  S.me = null; start();
});

/* ---------------- sign in and joining ---------------- */
function renderHeaderLite() {
  $('#familyTitle').textContent = t('title', { family: C.familyName || t('ourFamily') });
  $('#countdown').textContent = t('tagline');
  $('#langBtn').textContent = getLang() === 'fr' ? 'EN' : 'FR';
  $('#seasonSel').innerHTML = opts([['auto', t('season_auto')], ...Object.keys(THEMES).map(k => [k, t('season_' + k)])], themeChoice());
}

// three steps: family code (remembered on this device), name, PIN
let joinCode = '', joinNames = [], joinWho = null;
function joinStep(step) {
  $('#codeForm').hidden = step !== 'code';
  $('#joinPick').hidden = step !== 'name';
  $('#pinForm').hidden = step !== 'pin';
  $('#joinOut').hidden = step === 'code';
  $('#joinErr').textContent = '';
  if (step === 'pin') renderPin();
}
function renderPin() {
  $('#pinIn').value = '';
  if (!joinWho) return;
  $('#pinTitle').textContent = t('pinHello', { name: joinWho.name });
  $('#pinText').textContent = t(joinWho.has_pin ? 'pinEnter' : 'pinChoose');
}
function joinError(err) {
  const k = ERRS.find(x => String(err.message).includes(x));
  if (!k) console.error(err);
  $('#joinErr').textContent = t(k ? 'err_' + k : 'err_network');
}
async function enterCode(code) {
  joinCode = code;
  try {
    joinNames = await api.names(code);
    store.set('code', code);
    $('#joinList').innerHTML = joinNames.map(p => `<button type="button" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('') || `<p class="note">${t('nobodyYet')}</p>`;
    joinStep('name');
  } catch (err) {
    joinStep('code'); $('#codeIn').value = code;
    if (String(err.message).includes('bad_code')) store.set('code', null);
    joinError(err);
  }
}
const askPin = who => { joinWho = who; joinStep('pin'); $('#pinIn').focus(); };
$('#codeForm').addEventListener('submit', e => { e.preventDefault(); enterCode($('#codeIn').value.trim()); });
$('#joinList').addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (b) askPin(joinNames.find(p => p.id === b.dataset.id));
});
$('#joinNew').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#joinName').value.trim(); if (!name) return;
  askPin(joinNames.find(p => fold(p.name) === fold(name)) || { id: null, name, has_pin: false });
});
$('#pinForm').addEventListener('submit', async e => {
  e.preventDefault();
  try { await api.join(joinCode, joinWho.id, joinWho.name, $('#pinIn').value); $('#pinIn').value = ''; S.view = null; await reload(); maybeInstallGuide(); }
  catch (err) { $('#pinIn').value = ''; joinError(err); }
});
$('#joinOut').addEventListener('click', () => { $('#pinForm').hidden ? joinStep('code') : joinStep('name'); });

async function start() {
  renderHeaderLite();
  try {
    const st = await api.state();
    const invite = takeInvite();
    if (!st) {
      show('join');
      const code = invite || store.get('code') || (api.kind === 'demo' ? 'demo' : '');
      $('#codeIn').value = code;
      if (code && (invite || store.get('code'))) await enterCode(code);
      return;
    }
    applyState(st); show('main'); render();
    if (invite) joinGroupDialog(invite);
  } catch (e) { show('join'); joinError(e); }
}

async function refresh() {
  if (document.hidden || $('#main').hidden || $('#dlg').open) return;
  const a = document.activeElement;
  if (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return;
  try { const st = await api.state(); if (st) { applyState(st); render(); } else start(); } catch {}
}
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 45000);

/* ---------------- boot ---------------- */
{
  const saved = store.get('lang');
  setLang(saved || (/^fr/i.test(navigator.language || '') ? 'fr' : 'en'));
  applyStatic();
  applyTheme(season());
  initFun({ toast, t, store, season, applyTheme });
  $('#demo').hidden = api.kind !== 'demo';
  start();
}
