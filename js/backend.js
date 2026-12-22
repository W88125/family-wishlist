// Two backends with the same shape:
//  - remote: Supabase (family code + name + PIN, database functions, photo storage, edge functions)
//  - demo:   everything in this browser's localStorage, with the same surprise rules

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('wl2.' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('wl2.' + k) : localStorage.setItem('wl2.' + k, JSON.stringify(v)); } catch {} }
};

export function makeBackend(C) {
  if (new URLSearchParams(location.search).has("demo") || !C.supabaseUrl || !C.supabaseKey) return demo();
  if (!window.supabase) throw new Error("supabase library did not load");
  return remote(C);
}

/* ------------------------------ Supabase ------------------------------ */
function remote(C) {
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey);
  const rpc = async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
  };
  const checked = r => { if (r?.error) throw new Error(r.error); return r; };
  const invoke = async (fn, body) => {
    const { data, error } = await sb.functions.invoke(fn, { body });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).error || msg; } catch {}
      throw new Error(msg);
    }
    return data;
  };
  return {
    kind: 'remote',
    features: { ai: !!C.aiEnabled, preview: C.linkPreview !== false },
    // each device has an anonymous session; the family code, name and PIN unlock a person
    async names(code) {
      const { data } = await sb.auth.getSession();
      if (!data.session) {
        const { error } = await sb.auth.signInAnonymously();
        if (error) throw new Error(error.message);
      }
      return checked(await rpc('wl_names', { p_code: code })).people;
    },
    async join(code, person, name, pin) { return checked(await rpc('wl_join', { p_code: code, p_person: person || null, p_name: name || null, p_pin: pin })).person; },
    leave: () => rpc('wl_leave'),
    async state() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      try { return await rpc('wl_state'); }
      catch (e) { if (String(e.message).includes('not_joined')) return null; throw e; }
    },
    call: (fn, args) => rpc('wl_' + fn, args),
    async joinGroup(code) { return checked(await rpc('wl_join_group', { p_code: code })).group; },
    async uploadPhoto(blob) {
      const { data } = await sb.auth.getSession();
      const path = `${data.session.user.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from('gift-photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (error) throw new Error(error.message);
      return sb.storage.from('gift-photos').getPublicUrl(path).data.publicUrl;
    },
    linkPreview: url => invoke('link-preview', { url }),
    recommend: args => invoke('recommend', args)
  };
}

/* ------------------------------ Demo ------------------------------ */
function demo() {
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => iso(new Date());

  function seed() {
    const y = new Date().getFullYear();
    const P = (name, extra) => ({ id: uid(), name, linked: true, pin: '1234', birthday: null, city: 'Paris', age_group: 'adult', interests: [], sizes: null, dislikes: null, budget: null, ...extra });
    const mum = P('Mum', { interests: ['crafts', 'gardening', 'cooking', 'wellness'], sizes: 'Clothes M, shoes 38', dislikes: 'Anything plastic', budget: 80, birthday: `${y - 52}-05-14` });
    const dad = P('Dad', { interests: ['coffee', 'cycling', 'diy', 'music'], sizes: 'Clothes L, shoes 43', budget: 80, birthday: `${y - 55}-09-02` });
    const lea = P('Léa', { city: 'Barcelona', age_group: 'teen', interests: ['art', 'music', 'reading', 'photography'], sizes: 'Clothes S', budget: 50, birthday: `${y - 16}-03-08` });
    const jo = P('Grandpa Jo', { linked: false, pin: null, city: 'Lyon', age_group: 'senior', interests: ['reading', 'gardening', 'boardgames', 'animals'], budget: 40 });
    const sam = P('Sam', { linked: false, pin: null, age_group: 'kid', interests: ['toys', 'science', 'animals', 'outdoors'], budget: 40, birthday: `${y - 7}-07-21` });
    const xmas = { id: uid(), name: 'Christmas', date: `${y}-12-25`, person_id: null };
    const I = (r, a, title, price, priority, extra = {}) => ({
      id: uid(), recipient_id: r && r.id, added_by_id: a.id, title, url: null, image_url: null, price, notes: null, priority,
      tags: [], shop: null, city: null, occasion_id: xmas.id, claimed_by_id: null, purchased: false, archived: false,
      given_at: null, given_by_id: null, created_at: new Date(Date.now() - Math.random() * 9e8).toISOString(), contributions: [], ...extra
    });
    const people = [mum, dad, lea, jo, sam];
    const items = [
      I(mum, mum, 'Pottery class for two', 85, 1, { notes: 'Saturday mornings if possible!', tags: ['crafts', 'experiences'], shop: 'local', city: 'Paris' }),
      I(mum, mum, 'Linen apron, mustard', 32, 3, { url: 'https://www.etsy.com/search?q=linen%20apron', shop: 'etsy', tags: ['cooking'] }),
      I(mum, lea, 'Framed photo from the summer holiday', 40, 2, { claimed_by_id: dad.id, tags: ['photography', 'home'] }),
      I(dad, dad, 'Bike repair kit', 28, 2, { claimed_by_id: lea.id, purchased: true, shop: 'decathlon', tags: ['cycling'] }),
      I(dad, dad, 'Espresso machine', 240, 1, { notes: 'The small one with a milk frother', tags: ['coffee'], contributions: [{ person_id: mum.id, amount: 80 }, { person_id: lea.id, amount: 30 }] }),
      I(dad, dad, 'Vinyl: Jazz at the Philharmonic', 30, 2, { shop: 'fnac', tags: ['music'] }),
      I(lea, lea, 'Thick A4 sketchbook', 18, 2, { tags: ['art'], shop: 'local', city: 'Barcelona' }),
      I(lea, lea, 'Concert tickets in Barcelona', 70, 1, { notes: 'Anything at Razzmatazz in March', tags: ['music', 'experiences'], city: 'Barcelona' }),
      I(lea, mum, 'Instant camera', 90, 2, { tags: ['photography'] }),
      I(jo, jo, 'Large-print crossword books', 12, 2, { tags: ['reading', 'boardgames'] }),
      I(jo, mum, 'Warm slippers, size 43', 35, 2, { claimed_by_id: mum.id, tags: ['home'] }),
      I(sam, dad, 'Dinosaur excavation kit', 25, 1, { tags: ['science', 'toys'] }),
      I(sam, mum, 'Kids\' binoculars', 22, 2, { tags: ['outdoors', 'toys'] }),
      I(null, lea, 'Ceramic pour-over coffee dripper', 35, 2, { tags: ['coffee', 'crafts'], occasion_id: null }),
      I(null, mum, 'Seed library: heirloom tomatoes', 18, 2, { tags: ['gardening'], occasion_id: null }),
      I(dad, mum, 'Coffee grinder', 60, 2, { given_at: `${y - 1}-12-25`, given_by_id: mum.id, occasion_id: null, purchased: true }),
      I(mum, dad, 'Cookbook: Ottolenghi Simple', 30, 2, { given_at: `${y - 1}-12-25`, given_by_id: dad.id, occasion_id: null, purchased: true }),
      I(lea, jo, 'Watercolour set', 45, 2, { given_at: `${y - 1}-03-08`, given_by_id: jo.id, occasion_id: null, purchased: true }),
      I(jo, lea, 'Bird feeder', 25, 2, { given_at: `${y - 1}-12-25`, given_by_id: lea.id, occasion_id: null, purchased: true })
    ];
    const series = [
      { id: uid(), person_id: lea.id, added_by_id: lea.id, title: 'One Piece', author: 'Eiichirō Oda', url: null, image_url: null, price: 7, notes: null, total: 110, running: true,
        owned: Array.from({ length: 24 }, (_, i) => i + 1), ordered: [25, 26], archived: false, gifts: [{ volume: 27, person_id: mum.id, purchased: false }] },
      { id: uid(), person_id: dad.id, added_by_id: dad.id, title: 'Blacksad', author: 'Juan Díaz Canales, Juanjo Guarnido', url: null, image_url: null, price: 16, notes: 'Hardcover, in French', total: 7, running: true,
        owned: [1, 2, 4], ordered: [3], archived: false, gifts: [] }
    ];
    const ines = P('Inès', { city: 'Barcelona', interests: ['travel', 'yoga'], budget: 30 });
    people.push(ines);
    items.push(I(ines, ines, 'Yoga mat, cork', 45, 1, { tags: ['yoga'], occasion_id: null }));
    const M = (p, admin = false) => ({ id: p.id, admin, show_list: true });
    const groups = [
      { id: uid(), name: 'Family', code: 'demo', open: true, created_by: mum.id, members: [M(mum, true), M(dad, true), M(lea, true), M(jo), M(sam)] },
      { id: uid(), name: 'Friends', code: 'friends', open: false, created_by: lea.id, members: [M(lea, true), M(ines), { id: mum.id, admin: false, show_list: false }] }
    ];
    return { groups, people, series, occasions: [xmas], items, config: { platforms: ['amazon', 'etsy', 'fnac', 'vinted', 'decathlon', 'local'], cities: ['Paris', 'Barcelona', 'Lyon'] } };
  }

  const load = () => {
    const d = store.get('demo') || (x => (store.set('demo', x), x))(seed()); d.series ||= [];
    d.groups ||= [{ id: uid(), name: 'Family', code: 'demo', open: true, created_by: null, members: d.people.map(p => ({ id: p.id, admin: !!p.linked, show_list: true })) }];
    return d;
  };
  // the same rules as the database: who shares a group, whose list each group sees
  const mine = (d, me) => d.groups.filter(g => g.members.some(m => m.id === me));
  const inCircle = (d, me, pid) => pid === me || mine(d, me).some(g => g.members.some(m => m.id === pid));
  const seesList = (d, me, pid, gs) => pid === me || mine(d, me).some(g => (!gs || gs.includes(g.id)) && g.members.some(m => m.id === pid && m.show_list));
  const reaches = (d, me, i) => i.added_by_id === me || i.claimed_by_id === me || (i.with_ids || []).includes(me) || i.recipient_id === me || (i.also_for || []).includes(me) || i.contributions.some(c => c.person_id === me)
    || (i.recipient_id ? (!i.only_me || !!i.given_at) && [i.recipient_id, ...(i.also_for || [])].some(x => seesList(d, me, x, i.groups)) : mine(d, me).some(g => (!i.groups || i.groups.includes(g.id)) && g.members.some(m => m.id === i.added_by_id)));
  const myGroups = (d, me, gs) => { if (!gs || !gs.length) return null; const v = gs.filter(id => mine(d, me).some(g => g.id === id)); if (!v.length) fail('not_allowed'); return v; };
  const adminOf = (d, me, gid) => { const g = d.groups.find(x => x.id === gid); if (!g || !g.members.some(m => m.id === me && m.admin)) fail('not_allowed'); return g; };
  const codeOk = (d, code, gid) => { const c = String(code || '').trim(); if (c.length < 6) fail('code_short'); if (d.groups.some(g => g.id !== gid && g.code.toLowerCase() === c.toLowerCase())) fail('code_taken'); return c; };
  const byCode = (d, code) => d.groups.find(g => g.code.toLowerCase() === String(code || '').trim().toLowerCase());
  const save = d => store.set('demo', d);
  const meId = () => store.get('demoMe');
  const fail = code => { throw new Error(code); };
  const viewer = d => { const m = meId(); if (!m || !d.people.some(p => p.id === m)) fail('not_joined'); return m; };
  const canManage = (d, pid) => { const p = d.people.find(x => x.id === pid); return p && (p.id === meId() || (!p.linked && inCircle(d, meId(), p.id))); };
  const trim = s => (s == null ? null : String(s).trim() || null);

  const shown = i => i.visible ?? (!i.recipient_id || i.recipient_id === i.added_by_id);

  function view(d, me) {
    const visible = d.items.filter(i => reaches(d, me, i) && (i.given_at || (
      (i.added_by_id === me || i.claimed_by_id === me || (i.with_ids || []).includes(me) || i.contributions.some(c => c.person_id === me) || shown(i)
        || (i.recipient_id && i.recipient_id !== me && !(i.also_for || []).includes(me) && i.recipient_id !== i.added_by_id)) &&
      (!i.archived || i.claimed_by_id === me || (i.with_ids || []).includes(me) || i.contributions.some(c => c.person_id === me)))));
    return {
      me, config: d.config,
      groups: mine(d, me).map(g => ({ id: g.id, name: g.name, open: g.open, created_by: g.created_by,
        code: g.open || g.members.some(m => m.id === me && m.admin) ? g.code : null, members: g.members.map(m => ({ ...m })) })),
      people: d.people.filter(p => inCircle(d, me, p.id)).sort((a, b) => a.name.localeCompare(b.name)).map(({ pin, ...p }) => ({ ...p, list_shown: seesList(d, me, p.id) })),
      series: d.series.filter(s => (!s.archived && (s.added_by_id === me || seesList(d, me, s.person_id))) || (s.person_id !== me && s.gifts.some(g => g.person_id === me)))
        .map(s => ({ ...s, owned: [...s.owned], ordered: [...s.ordered], gifts: s.person_id === me ? [] : s.gifts.map(g => ({ ...g })).sort((a, b) => a.volume - b.volume) }))
        .sort((a, b) => a.title.localeCompare(b.title)),
      occasions: d.occasions.filter(o => !o.person_id || inCircle(d, me, o.person_id)).sort((a, b) => a.date.localeCompare(b.date)),
      items: visible.map(i => {
        const secret = (i.recipient_id === me || (i.also_for || []).includes(me)) && !i.given_at;
        return { ...i, also_for: [...(i.also_for || [])], visible: shown(i), claimed_by_id: secret ? null : i.claimed_by_id, purchased: secret ? false : i.purchased,
          with_ids: secret ? [] : [...(i.with_ids || [])], given_by_ids: i.given_at ? (i.given_by_ids || (i.given_by_id ? [i.given_by_id] : [])) : null,
          contributions: secret ? [] : i.contributions.map(c => ({ ...c })), given_by_id: i.given_at ? i.given_by_id : null };
      }).sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at))
    };
  }

  const vols = (list, total, except = []) => [...new Set(list || [])].filter(v => v >= 1 && v <= total && !except.includes(v)).sort((a, b) => a - b);
  const editable = (d, me, id) => {
    const s = d.series.find(x => x.id === id && !x.archived);
    if (!s || !(s.person_id === me || s.added_by_id === me || canManage(d, s.person_id))) fail('not_allowed');
    return s;
  };
  const dropEmpty = d => { d.series = d.series.filter(s => !s.archived || s.gifts.length); };

  const fns = {
    save_series(d, me, a) {
      const owned = vols(a.p_owned, a.p_total);
      const f = { title: trim(a.p_title), author: trim(a.p_author), url: trim(a.p_url), image_url: trim(a.p_image_url), price: a.p_price, notes: trim(a.p_notes),
        total: a.p_total, running: !!a.p_running, owned, ordered: vols(a.p_ordered, a.p_total, owned) };
      if (a.p_id) { Object.assign(editable(d, me, a.p_id), f); return a.p_id; }
      const s = { id: uid(), person_id: a.p_person, added_by_id: me, archived: false, gifts: [], ...f };
      d.series.push(s); return s.id;
    },
    set_volume(d, me, { p_id, p_volume, p_status }) {
      const s = editable(d, me, p_id);
      for (const k of ['owned', 'ordered']) s[k] = vols([...s[k].filter(v => v !== p_volume), ...(k === p_status ? [p_volume] : [])], s.total);
    },
    delete_series(d, me, { p_id }) {
      const s = editable(d, me, p_id);
      if (s.gifts.some(g => g.person_id !== me)) s.archived = true; else d.series = d.series.filter(x => x !== s);
    },
    claim_volume(d, me, { p_id, p_volume, p_claim }) {
      const s = d.series.find(x => x.id === p_id);
      if (p_claim) {
        if (!s || s.person_id === me || s.archived || p_volume < 1 || p_volume > s.total || [...s.owned, ...s.ordered].includes(p_volume)
          || s.gifts.some(g => g.volume === p_volume)) fail('already_claimed');
        s.gifts.push({ volume: p_volume, person_id: me, purchased: false });
      } else if (s) { s.gifts = s.gifts.filter(g => !(g.volume === p_volume && g.person_id === me)); dropEmpty(d); }
    },
    volume_purchased(d, me, { p_id, p_volume, p_value }) {
      const g = d.series.find(x => x.id === p_id)?.gifts.find(x => x.volume === p_volume && x.person_id === me);
      if (g) g.purchased = p_value;
    },
    volume_given(d, me, { p_id, p_volume, p_date }) {
      const s = d.series.find(x => x.id === p_id), g = s?.gifts.find(x => x.volume === p_volume && x.person_id === me);
      if (!g) fail('not_allowed');
      const hid = fns.add_history(d, me, { p_recipient: s.person_id, p_title: s.title + ' #' + p_volume, p_given_at: p_date });
      Object.assign(d.items.find(i => i.id === hid), { price: s.price, image_url: s.image_url });
      s.total = Math.max(s.total, p_volume);
      s.gifts = s.gifts.filter(x => x !== g);
      s.owned = vols([...s.owned, p_volume], s.total); s.ordered = s.ordered.filter(v => v !== p_volume);
      dropEmpty(d);
    },
    send_feedback(d, me, { p_kind, p_body, p_page, p_device }) {
      const body = trim(p_body); if (!body || body.length < 3 || !['bug', 'idea'].includes(p_kind)) fail('not_allowed');
      (d.feedback ||= []).push({ id: uid(), person_id: me, kind: p_kind, body, page: p_page, device: p_device, status: 'new', reply: null, created_at: new Date().toISOString() });
    },
    feedback_list(d, me) {
      const first = d.groups[0], admin = !!first?.members.some(m => m.id === me && m.admin);
      return { admin, items: (d.feedback || []).filter(f => admin || f.person_id === me).slice().reverse().map(f => ({ ...f, mine: f.person_id === me,
        author: admin ? d.people.find(p => p.id === f.person_id)?.name || '?' : null, device: admin ? f.device : null })) };
    },
    feedback_status(d, me, { p_id, p_status, p_reply }) {
      if (!fns.feedback_list(d, me).admin) fail('not_allowed');
      Object.assign((d.feedback || []).find(f => f.id === p_id) || {}, { status: p_status, reply: trim(p_reply) });
    },
    create_group(d, me, { p_name, p_code }) {
      const g = { id: uid(), name: trim(p_name), code: codeOk(d, p_code, null), open: true, created_by: me, members: [{ id: me, admin: true, show_list: true }] };
      if (!g.name) fail('name_required');
      d.groups.push(g); return g.id;
    },
    save_group(d, me, { p_id, p_name, p_code, p_open }) {
      const g = adminOf(d, me, p_id);
      Object.assign(g, { name: trim(p_name) || g.name, code: codeOk(d, p_code, p_id), open: p_open ?? g.open });
    },
    delete_group(d, me, { p_id }) {
      adminOf(d, me, p_id);
      d.groups = d.groups.filter(g => g.id !== p_id);
      d.items.forEach(i => { if (i.groups) i.groups = i.groups.filter(x => x !== p_id); });
    },
    group_add(d, me, { p_group, p_person }) {
      const g = d.groups.find(x => x.id === p_group);
      if (!g || !g.members.some(m => m.id === me && (m.admin || g.open)) || !inCircle(d, me, p_person)) fail('not_allowed');
      if (!g.members.some(m => m.id === p_person)) g.members.push({ id: p_person, admin: false, show_list: true });
    },
    group_remove(d, me, { p_group, p_person }) {
      const g = d.groups.find(x => x.id === p_group);
      if (!g || !(p_person === me || g.members.some(m => m.id === me && m.admin))) fail('not_allowed');
      g.members = g.members.filter(m => m.id !== p_person);
      if (!g.members.length) fns.delete_group(d, me, { p_id: g.id }, true);
      else if (!g.members.some(m => m.admin)) g.members[0].admin = true;
    },
    group_admin(d, me, { p_group, p_person, p_admin }) {
      const g = adminOf(d, me, p_group);
      if (!p_admin && !g.members.some(m => m.admin && m.id !== p_person)) fail('last_admin');
      const m = g.members.find(x => x.id === p_person); if (m) m.admin = p_admin;
    },
    group_show(d, me, { p_group, p_person, p_show }) {
      if (!canManage(d, p_person)) fail('not_allowed');
      const m = d.groups.find(x => x.id === p_group)?.members.find(x => x.id === p_person);
      if (!m) fail('not_allowed'); m.show_list = p_show !== false;
    },
    add_member(d, me, { p_name, p_group }) {
      const gid = p_group || mine(d, me).find(g => g.open || g.members.some(m => m.id === me && m.admin))?.id;
      const g = d.groups.find(x => x.id === gid);
      if (!g || !g.members.some(m => m.id === me && (m.admin || g.open))) fail('not_allowed');
      const n = trim(p_name); if (!n) fail('name_required');
      if (d.people.some(p => p.name.toLowerCase() === n.toLowerCase())) fail('name_taken');
      const p = { id: uid(), name: n, linked: false, birthday: null, city: null, age_group: null, interests: [], sizes: null, dislikes: null, budget: null };
      d.people.push(p); g.members.push({ id: p.id, admin: false, show_list: true }); return p.id;
    },
    reset_pin(d, me, { p_person }) {
      const p = d.people.find(x => x.id === p_person); if (p) p.pin = null;
      if (p_person === me) store.set('demoMe', null);
    },
    idea_owned(d, me, { p_person, p_idea, p_owned }) {
      const p = d.people.find(x => x.id === p_person); if (!p) return;
      p.owned_ideas = [...(p.owned_ideas || []).filter(x => x !== p_idea), ...(p_owned ? [p_idea] : [])];
    },
    save_prefs(d, me, { p_person, p_prefs, p_sizes, p_dislikes }) {
      if (!canManage(d, p_person) || !inCircle(d, me, p_person)) fail('not_allowed');
      const keys = ['top', 'bottom', 'shoes', 'dress', 'ring', 'hat', 'kids', 'colours', 'loves', 'diet'];
      Object.assign(d.people.find(p => p.id === p_person), { prefs: Object.fromEntries(Object.entries(p_prefs || {}).filter(([k, v]) => keys.includes(k) && trim(v)).map(([k, v]) => [k, trim(v)])),
        sizes: trim(p_sizes), dislikes: trim(p_dislikes), prefs_updated: today(), prefs_snooze: null });
    },
    prefs_later(d, me, { p_days }) {
      const dt = new Date(); dt.setDate(dt.getDate() + Math.max(1, Math.min(p_days || 7, 400)));
      d.people.find(p => p.id === me).prefs_snooze = dt.toISOString().slice(0, 10);
    },
    save_profile(d, me, a) {
      if (!canManage(d, a.p_person) || !inCircle(d, me, a.p_person)) fail('not_allowed');
      Object.assign(d.people.find(p => p.id === a.p_person), {
        name: trim(a.p_name), birthday: a.p_birthday || null, city: trim(a.p_city), age_group: a.p_age_group || null,
        interests: a.p_interests || [], sizes: trim(a.p_sizes), dislikes: trim(a.p_dislikes), budget: a.p_budget
      });
    },
    save_item(d, me, a) {
      const f = { recipient_id: a.p_recipient || null, title: trim(a.p_title), url: trim(a.p_url), image_url: trim(a.p_image_url),
        price: a.p_price, notes: trim(a.p_notes), priority: a.p_priority || 2, tags: a.p_tags || [], shop: trim(a.p_shop),
        city: trim(a.p_city), occasion_id: a.p_occasion || null, visible: a.p_visible };
      const old = a.p_id && d.items.find(i => i.id === a.p_id);
      f.only_me = !!(a.p_only_me ?? old?.only_me) && !f.visible && !!f.recipient_id && f.recipient_id !== me;
      if (f.only_me && old && (old.claimed_by_id || old.contributions.length)) fail('not_allowed');
      if (f.recipient_id && !seesList(d, me, f.recipient_id)) fail('not_allowed');
      if (a.p_also) f.also_for = f.recipient_id ? [...new Set(a.p_also)].filter(x => x && x !== f.recipient_id) : [];
      else if (old) f.also_for = f.recipient_id ? (old.also_for || []).filter(x => x !== f.recipient_id) : [];
      if ((f.also_for || []).some(x => !seesList(d, me, x)) || (f.also_for || []).length > 10) fail('not_allowed');
      if (a.p_groups) f.groups = myGroups(d, me, a.p_groups);
      if (!a.p_id) {
        const it = { id: uid(), added_by_id: me, claimed_by_id: null, purchased: false, archived: false, given_at: null, given_by_id: null,
          created_at: new Date().toISOString(), contributions: [], ...f };
        d.items.push(it); return it.id;
      }
      const it = d.items.find(i => i.id === a.p_id && i.added_by_id === me && !i.archived && !i.given_at);
      if (!it) fail('not_allowed');
      Object.assign(it, f); return it.id;
    },
    set_vis(d, me, { p_id, p_vis }) {
      const it = d.items.find(i => i.id === p_id && i.added_by_id === me && !i.archived && !i.given_at);
      const other = it && it.recipient_id && it.recipient_id !== me;
      if (!it || !['me', 'givers', 'all'].includes(p_vis) || (p_vis === 'givers' && !other) || (p_vis === 'me' && (it.claimed_by_id || it.contributions.length))) fail('not_allowed');
      it.visible = p_vis === 'all'; it.only_me = p_vis === 'me' && !!other;
    },
    set_visible(d, me, { p_id, p_visible }) {
      const it = d.items.find(i => i.id === p_id && i.added_by_id === me && !i.archived && !i.given_at);
      if (!it) fail('not_allowed');
      it.visible = p_visible;
    },
    assign(d, me, { p_id, p_recipient }) {
      const it = d.items.find(i => i.id === p_id && !i.recipient_id && !i.given_at);
      if (!it) fail('not_allowed');
      it.only_me = !shown(it) && p_recipient !== it.added_by_id;
      it.recipient_id = p_recipient; it.visible = p_recipient === it.added_by_id;
    },
    delete_item(d, me, { p_id }) {
      const it = d.items.find(i => i.id === p_id);
      if (!it || !(it.added_by_id === me || (it.given_at && (it.given_by_ids || [it.given_by_id]).includes(me)))) fail('not_allowed');
      if (!it.given_at && ((it.claimed_by_id && it.claimed_by_id !== me) || it.contributions.some(c => c.person_id !== me))) it.archived = true;
      else d.items = d.items.filter(i => i !== it);
    },
    claim(d, me, { p_id, p_claim }) {
      const it = d.items.find(i => i.id === p_id);
      if (p_claim) {
        if (it && !reaches(d, me, it)) fail('not_allowed');
        if (!it || !it.recipient_id || it.recipient_id === me || (it.also_for || []).includes(me) || it.claimed_by_id || it.archived || it.given_at || it.contributions.length) fail('already_claimed');
        it.claimed_by_id = me;
      } else if (it && (it.with_ids || []).includes(me) && !it.given_at) {
        it.with_ids = it.with_ids.filter(x => x !== me);
      } else if (it && it.claimed_by_id === me && it.with_ids?.length && !it.given_at) {
        it.claimed_by_id = it.with_ids[0]; it.with_ids = it.with_ids.slice(1);
      } else if (it && it.claimed_by_id === me && !it.given_at) {
        if (it.archived) d.items = d.items.filter(i => i !== it);
        else { it.claimed_by_id = null; it.purchased = false; }
      }
    },
    contribute(d, me, { p_id, p_amount }) {
      const it = d.items.find(i => i.id === p_id);
      if (!it) return;
      if (!reaches(d, me, it)) fail('not_allowed');
      if (!p_amount || p_amount <= 0) {
        it.contributions = it.contributions.filter(c => c.person_id !== me);
        if (it.archived && !it.contributions.length) d.items = d.items.filter(i => i !== it);
        return;
      }
      if (!it.recipient_id || it.recipient_id === me || (it.also_for || []).includes(me) || it.claimed_by_id || it.archived || it.given_at) fail('already_claimed');
      const c = it.contributions.find(x => x.person_id === me);
      if (c) c.amount = p_amount; else it.contributions.push({ person_id: me, amount: p_amount });
    },
    set_purchased(d, me, { p_id, p_value }) {
      const it = d.items.find(i => i.id === p_id && (i.claimed_by_id === me || (i.with_ids || []).includes(me) || i.contributions.some(c => c.person_id === me)));
      if (it) it.purchased = p_value;
    },
    mark_given(d, me, { p_id, p_date }) {
      const it = d.items.find(i => i.id === p_id && !i.given_at && i.recipient_id && (i.claimed_by_id === me || (i.with_ids || []).includes(me) || i.contributions.some(c => c.person_id === me)));
      if (!it) fail('not_allowed');
      const g = [...new Set([me, it.claimed_by_id, ...(it.with_ids || []), ...it.contributions.map(c => c.person_id)].filter(Boolean))];
      Object.assign(it, { given_at: p_date || today(), given_by_id: me, given_by_ids: g, purchased: true, archived: false });
    },
    claim_with(d, me, { p_id, p_with }) {
      const it = d.items.find(i => i.id === p_id);
      if (!it || it.given_at || it.archived || it.only_me || !(it.claimed_by_id === me || (it.with_ids || []).includes(me))) fail('not_allowed');
      it.with_ids = [...new Set(p_with || [])].filter(x => x !== it.claimed_by_id && x !== it.recipient_id && !(it.also_for || []).includes(x) && inCircle(d, me, x) && seesList(d, x, it.recipient_id));
    },
    set_givers(d, me, { p_id, p_givers }) {
      const it = d.items.find(i => i.id === p_id);
      const g = it && (it.given_by_ids || [it.given_by_id]);
      if (!it || !it.given_at || !(it.added_by_id === me || g.includes(me))) fail('not_allowed');
      const v = [...new Set(p_givers || [])].filter(x => x !== it.recipient_id && !(it.also_for || []).includes(x) && inCircle(d, me, x));
      if (!v.length) fail('not_allowed');
      it.given_by_ids = v; it.given_by_id = v[0];
    },
    add_history(d, me, a) {
      const it = { id: uid(), recipient_id: a.p_recipient, also_for: [...new Set(a.p_also || [])].filter(x => x !== a.p_recipient && inCircle(d, me, x)),
        added_by_id: me, title: trim(a.p_title), url: null, image_url: null, price: null,
        notes: trim(a.p_notes), priority: 2, tags: [], shop: null, city: null, occasion_id: null, claimed_by_id: null, purchased: true,
        archived: false, given_at: a.p_given_at || today(), given_by_id: a.p_givers?.[0] || a.p_giver || me, given_by_ids: a.p_givers?.length ? a.p_givers : [a.p_giver || me], created_at: new Date().toISOString(), contributions: [] };
      d.items.push(it); return it.id;
    },
    save_occasion(d, me, { p_id, p_name, p_date, p_person }) {
      if (!p_id) { const o = { id: uid(), name: trim(p_name), date: p_date, person_id: p_person || null }; d.occasions.push(o); return o.id; }
      Object.assign(d.occasions.find(o => o.id === p_id), { name: trim(p_name), date: p_date, person_id: p_person || null });
      return p_id;
    },
    delete_occasion(d, me, { p_id }) {
      d.occasions = d.occasions.filter(o => o.id !== p_id);
      d.items.forEach(i => { if (i.occasion_id === p_id) i.occasion_id = null; });
    },
    save_settings(d, me, { p_platforms, p_cities }) { d.config = { ...d.config, platforms: p_platforms, cities: p_cities }; }
  };

  return {
    kind: 'demo',
    features: { ai: false, preview: false },
    async names(code) {
      const d = load(), g = byCode(d, code); if (!g) fail('bad_code');
      return d.people.filter(p => g.members.some(m => m.id === p.id)).map(p => ({ id: p.id, name: p.name, has_pin: !!p.pin }));
    },
    async joinGroup(code) {
      const d = load(), me = viewer(d), g = byCode(d, code); if (!g) fail('bad_code');
      if (!g.members.some(m => m.id === me)) g.members.push({ id: me, admin: false, show_list: true });
      save(d); return g.id;
    },
    async join(code, person, name, pin) {
      const d = load(), g = byCode(d, code); if (!g) fail('bad_code');
      if (!/^[0-9]{4}$/.test(pin || '')) fail('pin_format');
      let p = d.people.find(x => x.id === person && g.members.some(m => m.id === x.id));
      if (!p) {
        const n = trim(name); if (!n) fail('name_required');
        if (d.people.some(x => x.name.toLowerCase() === n.toLowerCase())) fail('name_taken');
        p = { id: uid(), name: n, linked: true, birthday: null, city: null, age_group: null, interests: [], sizes: null, dislikes: null, budget: null };
        d.people.push(p); g.members.push({ id: p.id, admin: !g.members.some(m => m.admin), show_list: true });
      }
      if (p.pin && p.pin !== pin) fail('bad_pin');
      p.pin = pin; p.linked = true; save(d); store.set('demoMe', p.id); return p.id;
    },
    async leave() { store.set('demoMe', null); },
    async state() { const d = load(); const m = meId(); return m && d.people.some(p => p.id === m) ? view(d, m) : null; },
    async call(fn, args) { const d = load(); const r = fns[fn](d, viewer(d), args); save(d); return r; },
    async uploadPhoto(blob) {
      return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
    },
    async linkPreview() { throw new Error('preview_unavailable'); },
    async recommend() { throw new Error('ai_not_configured'); },
    reset() { store.set('demo', null); store.set('demoMe', null); }
  };
}
