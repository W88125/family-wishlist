{
const C = window.WISHLIST_CONFIG || {};
const REMOTE = !!(C.supabaseUrl && C.supabaseKey);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k){ try { return JSON.parse(localStorage.getItem('wl.' + k)); } catch { return null; } },
  set(k, v){ try { v == null ? localStorage.removeItem('wl.' + k) : localStorage.setItem('wl.' + k, JSON.stringify(v)); } catch {} }
};
let fmt;
try { fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: C.currency || 'EUR' }); }
catch { fmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2 }); }
const money = v => v == null || v === '' ? '' : fmt.format(+v);
const PRIO = { 1: 'Top wish', 2: 'Would love', 3: 'Nice to have' };
const ERR = {
  bad_code: "That family code didn't work.",
  unknown_person: 'That person no longer exists. Pick your name again.',
  already_claimed: 'Someone just claimed that one.',
  not_allowed: 'Only the person who added it can change it.'
};

/* ---------- backend: Supabase RPC, or a local demo with the same rules ---------- */
async function rpcRemote(fn, args){
  const headers = { apikey: C.supabaseKey, 'Content-Type': 'application/json' };
  if (C.supabaseKey.startsWith('eyJ')) headers.Authorization = 'Bearer ' + C.supabaseKey;
  const r = await fetch(C.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(args) });
  const text = await r.text();
  const body = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(body?.message || r.statusText);
  return body;
}

const demo = (() => {
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const now = () => new Date().toISOString();
  function seed(){
    const p = ['Mum', 'Dad', 'Léa', 'Grandpa Jo'].map(name => ({ id: uid(), name }));
    const [mum, dad, lea, jo] = p;
    const it = (r, a, title, price, priority, extra = {}) => ({ id: uid(), recipient_id: r.id, added_by_id: a.id, title, url: null, price, notes: null, priority, claimed_by_id: null, purchased: false, archived: false, created_at: now(), ...extra });
    return { people: p, items: [
      it(mum, mum, 'Pottery class for two', 85, 1, { notes: 'Saturday mornings if possible!' }),
      it(mum, mum, 'Linen apron, mustard', 32, 3, { url: 'https://example.com/apron' }),
      it(mum, lea, 'Framed family photo from the summer', 40, 2, { claimed_by_id: dad.id }),
      it(dad, dad, 'Bike repair kit', 28, 2, { claimed_by_id: lea.id, purchased: true }),
      it(dad, dad, 'Coffee grinder', 60, 1),
      it(lea, lea, 'Sketchbook A4, thick paper', 18, 2),
      it(lea, lea, 'Concert tickets', 70, 1, { notes: 'Anything in March' }),
      it(jo, jo, 'Large-print crossword book', 12, 2),
      it(jo, mum, 'Warm slippers, size 43', 35, 2)
    ] };
  }
  const load = () => store.get('demo') || (d => (store.set('demo', d), d))(seed());
  const save = d => store.set('demo', d);
  const check = (code, viewer, d) => {
    if (code !== 'demo') throw new Error('bad_code');
    if (viewer && !d.people.some(p => p.id === viewer)) throw new Error('unknown_person');
  };
  return {
    wl_login: ({ p_code }) => p_code === 'demo',
    wl_people({ p_code }){ const d = load(); check(p_code, null, d); return d.people.slice().sort((a, b) => a.name.localeCompare(b.name)); },
    wl_add_person({ p_code, p_name }){
      const d = load(); check(p_code, null, d);
      const n = p_name.trim(); let p = d.people.find(x => x.name.toLowerCase() === n.toLowerCase());
      if (!p) { p = { id: uid(), name: n }; d.people.push(p); save(d); }
      return p.id;
    },
    wl_items({ p_code, p_viewer }){
      const d = load(); check(p_code, p_viewer, d);
      return d.items
        .filter(i => !(i.recipient_id === p_viewer && i.added_by_id !== p_viewer) && (!i.archived || i.claimed_by_id === p_viewer))
        .map(i => i.recipient_id === p_viewer ? { ...i, claimed_by_id: null, purchased: false } : { ...i })
        .sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at));
    },
    wl_save_item({ p_code, p_viewer, p_id, p_recipient, p_title, p_url, p_price, p_notes, p_priority }){
      const d = load(); check(p_code, p_viewer, d);
      const f = { recipient_id: p_recipient, title: p_title.trim(), url: p_url?.trim() || null, price: p_price, notes: p_notes?.trim() || null, priority: p_priority || 2 };
      if (!p_id) { const it = { id: uid(), added_by_id: p_viewer, claimed_by_id: null, purchased: false, archived: false, created_at: now(), ...f }; d.items.push(it); save(d); return it.id; }
      const it = d.items.find(i => i.id === p_id && i.added_by_id === p_viewer && !i.archived);
      if (!it) throw new Error('not_allowed');
      Object.assign(it, f); save(d); return it.id;
    },
    wl_delete_item({ p_code, p_viewer, p_id }){
      const d = load(); check(p_code, p_viewer, d);
      const it = d.items.find(i => i.id === p_id && i.added_by_id === p_viewer);
      if (!it) throw new Error('not_allowed');
      if (it.claimed_by_id && it.claimed_by_id !== p_viewer) it.archived = true;
      else d.items = d.items.filter(i => i !== it);
      save(d);
    },
    wl_claim({ p_code, p_viewer, p_id, p_claim }){
      const d = load(); check(p_code, p_viewer, d);
      const it = d.items.find(i => i.id === p_id);
      if (p_claim) {
        if (!it || it.recipient_id === p_viewer || it.claimed_by_id || it.archived) throw new Error('already_claimed');
        it.claimed_by_id = p_viewer;
      } else if (it && it.claimed_by_id === p_viewer) {
        if (it.archived) d.items = d.items.filter(i => i !== it);
        else { it.claimed_by_id = null; it.purchased = false; }
      }
      save(d);
    },
    wl_set_purchased({ p_code, p_viewer, p_id, p_value }){
      const d = load(); check(p_code, p_viewer, d);
      const it = d.items.find(i => i.id === p_id && i.claimed_by_id === p_viewer);
      if (it) { it.purchased = p_value; save(d); }
    }
  };
})();

const rpc = (fn, args) => REMOTE ? rpcRemote(fn, args) : Promise.resolve().then(() => demo[fn](args));

/* ---------- state ---------- */
const S = { code: store.get('code'), me: store.get('me'), view: store.get('view'), people: [], items: [], busy: false };
const nameOf = id => S.people.find(p => p.id === id)?.name || 'Someone';
const isShop = () => S.view === 'shopping';

let toastTimer;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}
function fail(e){
  const key = Object.keys(ERR).find(k => String(e?.message).includes(k));
  if (key === 'bad_code') { S.code = null; store.set('code', null); show('gate'); }
  if (key === 'unknown_person') { S.me = null; store.set('me', null); loadPeople().then(() => show('who')); }
  toast(key ? ERR[key] : "Couldn't reach the wishlist. Check your connection and try again.");
  console.error(e);
}

function show(screen){
  for (const id of ['gate', 'who', 'main']) $('#' + id).hidden = id !== screen;
  const inMain = screen === 'main';
  $('#tabs').hidden = !inMain; $('#meBox').hidden = !inMain;
  if (screen === 'gate') $('#codeIn').focus();
  if (screen === 'who') renderWho();
}

async function loadPeople(){ S.people = await rpc('wl_people', { p_code: S.code }); }
async function loadItems(){ S.items = await rpc('wl_items', { p_code: S.code, p_viewer: S.me }); }

async function refresh(){
  if (!S.code || !S.me || S.busy || $('#dlg').open) return;
  try { await loadPeople(); await loadItems(); render(); } catch (e) { fail(e); }
}

/* ---------- screens ---------- */
function renderWho(){
  $('#whoList').innerHTML = S.people.map(p => `<button type="button" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')
    || '<p class="note">Nobody here yet. Add your name to start.</p>';
}

function render(){
  if (!S.people.some(p => p.id === S.view) && !isShop()) S.view = S.me;
  store.set('view', S.view);
  $('#meName').textContent = nameOf(S.me);

  const others = S.people.filter(p => p.id !== S.me);
  const myClaims = S.items.filter(i => i.claimed_by_id === S.me);
  const toBuy = myClaims.filter(i => !i.purchased && !i.archived).length;
  const tabs = [{ id: S.me, label: 'My list' }, ...others.map(p => ({ id: p.id, label: p.name })), { id: 'shopping', label: 'My shopping', count: toBuy }];
  $('#tabs').innerHTML = tabs.map(t => `<button type="button" data-view="${esc(t.id)}" aria-current="${t.id === S.view}">${esc(t.label)}${t.count ? `<span class="count">${t.count}</span>` : ''}</button>`).join('');

  const mine = S.view === S.me;
  $('#addBtn').hidden = isShop();
  $('#tools').hidden = isShop();
  $('#listTitle').textContent = isShop() ? 'My shopping' : mine ? 'Your wishlist' : `${nameOf(S.view)}'s wishlist`;
  $('#listNote').textContent = isShop()
    ? "Everything you've said you'll get. Only you can see this."
    : mine ? "Nobody can spoil it: you won't see what others claim, or ideas they add for you."
    : `${nameOf(S.view)} won't see what's claimed, or ideas you add here.`;

  isShop() ? renderShopping(myClaims) : renderList();
}

function renderList(){
  const q = $('#q').value.trim().toLowerCase();
  const sort = $('#sort').value;
  const avail = $('#avail').checked;
  let rows = S.items.filter(i => i.recipient_id === S.view && !i.archived);
  if (q) rows = rows.filter(i => (i.title + ' ' + (i.notes || '')).toLowerCase().includes(q));
  if (avail && S.view !== S.me) rows = rows.filter(i => !i.claimed_by_id);
  const by = {
    priority: (a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at),
    new: (a, b) => b.created_at.localeCompare(a.created_at),
    cheap: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
    dear: (a, b) => (b.price ?? -1) - (a.price ?? -1)
  }[sort];
  rows.sort(by);
  $('#summary').hidden = true;
  $('#list').innerHTML = rows.map(card).join('') || empty();
}

function empty(){
  const mine = S.view === S.me;
  const any = S.items.some(i => i.recipient_id === S.view && !i.archived);
  if (any) return `<div class="empty"><h3>Nothing matches</h3><p>Try another search or untick "Not claimed yet".</p></div>`;
  return mine
    ? `<div class="empty"><h3>Your list is empty</h3><p>Add a few things you'd love, with links and sizes, so nobody has to guess.</p></div>`
    : `<div class="empty"><h3>No ideas for ${esc(nameOf(S.view))} yet</h3><p>Add one: ${esc(nameOf(S.view))} won't see it.</p></div>`;
}

function renderShopping(rows){
  const live = rows.filter(i => !i.archived);
  const total = live.reduce((s, i) => s + (+i.price || 0), 0);
  const bought = live.filter(i => i.purchased);
  const spent = bought.reduce((s, i) => s + (+i.price || 0), 0);
  $('#summary').hidden = !rows.length;
  $('#summary').innerHTML = `<span><b>${live.length}</b>gifts to give</span><span><b>${bought.length}</b>bought</span><span><b>${esc(money(total) || '-')}</b>planned</span><span><b>${esc(money(total - spent) || '-')}</b>left to spend</span>`;
  const groups = [...new Set(rows.map(i => i.recipient_id))].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  $('#list').innerHTML = groups.map(g => `<h3 class="group">For ${esc(nameOf(g))}</h3>` + rows.filter(i => i.recipient_id === g).map(card).join('')).join('')
    || `<div class="empty"><h3>Nothing claimed yet</h3><p>Open someone's list and press "I'll get this" on a gift.</p></div>`;
}

function card(i){
  const id = esc(i.id);
  const own = i.added_by_id === S.me;
  const forMe = i.recipient_id === S.me;
  const title = i.url && /^https?:\/\//i.test(i.url)
    ? `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>` : esc(i.title);
  const tags = [
    `<span class="tag p${i.priority}">${PRIO[i.priority] || ''}</span>`,
    i.added_by_id !== i.recipient_id ? `<span class="tag idea">Idea from ${own ? 'you' : esc(nameOf(i.added_by_id))}</span>` : '',
    i.archived ? `<span class="tag gone">Removed from the list</span>` : ''
  ].join('');
  let status = '', btns = '';
  if (!forMe) {
    if (i.claimed_by_id === S.me) {
      status = `<span class="status mine">${i.archived ? 'You had claimed this' : "You're getting this"}</span>`;
      btns = (i.archived ? '' : `<label class="check"><input type="checkbox" data-act="bought" data-id="${id}" ${i.purchased ? 'checked' : ''}> Bought</label>`)
        + `<button class="btn ghost small" data-act="unclaim" data-id="${id}">${i.archived ? 'Dismiss' : 'Unclaim'}</button>`;
    } else if (i.claimed_by_id) {
      status = `<span class="status">${esc(nameOf(i.claimed_by_id))} is getting this${i.purchased ? ' (bought)' : ''}</span>`;
    } else {
      btns = `<button class="btn small" data-act="claim" data-id="${id}">I'll get this</button>`;
    }
  }
  if (own && !i.archived) btns += `<button class="link" data-act="edit" data-id="${id}">Edit</button><button class="link" data-act="del" data-id="${id}">Remove</button>`;
  const cls = ['card', i.claimed_by_id && !forMe ? 'taken' : '', i.archived ? 'gone' : ''].join(' ');
  return `<article class="${cls}">
    <h3>${title}</h3>
    <div class="meta">${i.price != null ? `<span class="price">${esc(money(i.price))}</span>` : ''}${tags}</div>
    ${i.notes ? `<p class="notes">${esc(i.notes)}</p>` : ''}
    ${status || btns ? `<div class="foot">${status}${btns}</div>` : ''}
  </article>`;
}

/* ---------- actions ---------- */
async function act(fn, args, okMsg){
  if (S.busy) return;
  S.busy = true;
  try { await rpc(fn, { p_code: S.code, p_viewer: S.me, ...args }); await loadItems(); render(); if (okMsg) toast(okMsg); }
  catch (e) { fail(e); try { await loadItems(); render(); } catch {} }
  finally { S.busy = false; }
}

let editing = null;
function openDialog(item){
  editing = item || null;
  $('#dlgTitle').textContent = item ? 'Edit gift idea' : 'Add a gift idea';
  $('#fFor').innerHTML = S.people.map(p => `<option value="${esc(p.id)}">${p.id === S.me ? 'Me (' + esc(p.name) + ')' : esc(p.name)}</option>`).join('');
  $('#fFor').value = item ? item.recipient_id : (S.people.some(p => p.id === S.view) ? S.view : S.me);
  $('#fTitle').value = item?.title || '';
  $('#fUrl').value = item?.url || '';
  $('#fPrice').value = item?.price ?? '';
  $('#fPrio').value = String(item?.priority || 2);
  $('#fNotes').value = item?.notes || '';
  hint();
  $('#dlg').showModal();
  $('#fTitle').focus();
}
function hint(){
  const r = $('#fFor').value;
  $('#fHint').textContent = r === S.me ? 'Everyone else will see this on your list.' : `This stays a surprise: ${nameOf(r)} won't see it.`;
}

$('#fFor').addEventListener('change', hint);
$('#cancelDlg').addEventListener('click', () => $('#dlg').close());
$('#itemForm').addEventListener('submit', async e => {
  e.preventDefault();
  let url = $('#fUrl').value.trim();
  if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  const price = $('#fPrice').value === '' ? null : Math.round(+$('#fPrice').value * 100) / 100;
  const args = { p_id: editing?.id || null, p_recipient: $('#fFor').value, p_title: $('#fTitle').value, p_url: url || null, p_price: price, p_notes: $('#fNotes').value, p_priority: +$('#fPrio').value };
  $('#dlg').close();
  await act('wl_save_item', args, editing ? 'Saved' : 'Added');
});

$('#list').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.dataset.act === 'bought') return;
  const id = b.dataset.id, it = S.items.find(i => i.id === id);
  const a = b.dataset.act;
  if (a === 'claim') act('wl_claim', { p_id: id, p_claim: true }, "It's yours to get. It's on My shopping.");
  if (a === 'unclaim') act('wl_claim', { p_id: id, p_claim: false });
  if (a === 'edit' && it) openDialog(it);
  if (a === 'del') {
    if (b.dataset.sure) act('wl_delete_item', { p_id: id }, 'Removed');
    else { b.dataset.sure = 1; b.textContent = 'Sure? Click again'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Remove'; }, 3500); }
  }
});
$('#list').addEventListener('change', e => {
  const c = e.target.closest('[data-act=bought]');
  if (c) act('wl_set_purchased', { p_id: c.dataset.id, p_value: c.checked });
});

$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-view]'); if (!b) return;
  S.view = b.dataset.view; render(); window.scrollTo({ top: 0 });
});
for (const id of ['#q', '#sort', '#avail']) $(id).addEventListener('input', () => render());
$('#addBtn').addEventListener('click', () => openDialog());

$('#gateForm').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#codeIn').value.trim();
  $('#gateErr').textContent = '';
  try {
    if (!(await rpc('wl_login', { p_code: code }))) { $('#gateErr').textContent = ERR.bad_code; return; }
    S.code = code; store.set('code', code);
    await loadPeople(); show('who');
  } catch (err) { $('#gateErr').textContent = "Couldn't reach the wishlist. Try again."; console.error(err); }
});
$('#whoList').addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id);
});
$('#newForm').addEventListener('submit', async e => {
  e.preventDefault();
  try { const id = await rpc('wl_add_person', { p_code: S.code, p_name: $('#newName').value }); $('#newName').value = ''; await loadPeople(); pick(id); }
  catch (err) { fail(err); }
});
$('#resetCode').addEventListener('click', () => { S.code = null; store.set('code', null); show('gate'); });
$('#switchMe').addEventListener('click', async () => { S.me = null; store.set('me', null); try { await loadPeople(); } catch {} show('who'); });

async function pick(id){
  S.me = id; store.set('me', id); S.view = id;
  try { await loadItems(); show('main'); render(); } catch (e) { fail(e); }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 30000);

/* ---------- start ---------- */
(async () => {
  $('#familyTitle').textContent = (C.familyName ? C.familyName + ' ' : '') + 'wishlist';
  document.title = $('#familyTitle').textContent;
  $('#demo').hidden = REMOTE;
  if (!S.code) return show('gate');
  try {
    if (!(await rpc('wl_login', { p_code: S.code }))) { store.set('code', null); S.code = null; return show('gate'); }
    await loadPeople();
    if (!S.me || !S.people.some(p => p.id === S.me)) return show('who');
    await loadItems(); show('main'); render();
  } catch (e) { show('gate'); $('#gateErr').textContent = "Couldn't reach the wishlist. Check your connection."; console.error(e); }
})();
}
