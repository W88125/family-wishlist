// Looks a book or comic series up in free public catalogues (no key, no AI):
//   BnF (French national library): authors and numbered volumes
//   AniList: manga, whether it is still running
//   Open Library: covers, and a first guess at the author
// Only the series name and author are sent.
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(?:les?|la|the)\s+|^l'/, '').replace(/[^a-z0-9]+/g, '');
const decode = s => s.replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/[\u0080-\u009f]/g, '').normalize('NFC').trim();
const get = async (url, kind, opt = {}) => {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('lookup ' + r.status);
  return r[kind]();
};
const lastNames = a => (a || '').split(/,|&| et | and /).map(x => norm(x.trim().split(/\s+/).pop())).filter(x => x.length > 2);

function readBnf(xml) {
  return xml.split('<srw:record>').slice(1).map(rec => [...rec.matchAll(/<mxc:datafield[^>]*tag="(\d+)"[^>]*>([\s\S]*?)<\/mxc:datafield>/g)]
    .map(m => ({ tag: m[1], sub: [...m[2].matchAll(/code="(.)"[^>]*>([^<]*)/g)].map(x => [x[1], decode(x[2])]) })));
}
async function bnf(title, author) {
  const clean = s => s.replace(/["\\]/g, ' ').trim();
  const q = `bib.title adj "${clean(title)}" and bib.doctype any "a" and bib.language any "fre"` + (author ? ` and bib.author all "${clean(author)}"` : '');
  const page = n => get('https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=unimarcXchange&maximumRecords=100&startRecord=' + n
    + '&query=' + encodeURIComponent(q), 'text');
  const first = await page(1), count = +(first.match(/numberOfRecords>(\d+)/)?.[1] || 0);
  const more = [];
  for (let n = 101; n <= Math.min(count, 400); n += 100) more.push(page(n).catch(() => ''));
  const want = norm(title), vols = new Set(), names = new Map();
  for (const rec of [first, ...await Promise.all(more)].flatMap(readBnf)) {
    const val = (f, c) => f.sub.find(x => x[0] === c)?.[1];
    const own = rec.find(f => f.tag === '200'), ser = rec.filter(f => ['225', '461', '410'].includes(f.tag));
    const isOwn = own && norm(val(own, 'a')) === want, inSer = ser.filter(f => norm(val(f, 'a') || val(f, 't')) === want);
    const people = rec.filter(f => ['700', '701', '702'].includes(f.tag));
    if (!(isOwn || inSer.length) || !people.length) continue;
    for (const v of [isOwn && val(own, 'h'), ...inSer.map(f => val(f, 'v'))]) if (/^\d{1,3}$/.test(v || '') && +v) vols.add(+v);
    for (const p of people) {
      if (!['070', '440', undefined].includes(val(p, '4'))) continue;       // writers and artists, not translators
      const name = [val(p, 'b'), val(p, 'a')].filter(Boolean).join(' ');
      const n = names.get(name) || { n: 0, w: 0 };
      n.n++; if (val(p, '4') === '070') n.w++;
      names.set(name, n);
    }
  }
  // highest number, ignoring one that jumps far ahead of the others
  let total = 0;
  for (const v of [...vols].sort((a, b) => a - b)) { if (v - total > 5 + total * 0.3) break; total = v; }
  const top = [...names].sort((a, b) => b[1].n - a[1].n);
  return { count, total: total > 1 ? total : null, author: top.filter(x => x[1].n >= top[0][1].n * 0.35).slice(0, 2).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n).map(x => x[0]).join(', ') || null };
}
async function anilist(title) {
  const r = await get('https://graphql.anilist.co', 'json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    query: 'query($s:String){Page(perPage:5){media(search:$s,type:MANGA,isAdult:false){title{romaji english}synonyms volumes status format coverImage{large}staff(perPage:3){edges{role node{name{full}}}}}}}',
    variables: { s: title } }) });
  const m = r.data?.Page?.media?.find(x => x.format !== 'NOVEL' && [x.title.romaji, x.title.english, ...x.synonyms].some(n => n && norm(n) === norm(title)));
  return m && { total: m.volumes || null, running: m.status === 'RELEASING', image: m.coverImage?.large || null,
    author: [...new Set(m.staff.edges.filter(e => /^(story|art)/i.test(e.role)).map(e => e.node.name.full))].slice(0, 2).join(', ') || null };
}
async function openLibrary(title, author) {
  const r = await get('https://openlibrary.org/search.json?limit=20&fields=title,author_name,cover_i&q=' + encodeURIComponent(title + (author ? ' ' + author.split(',')[0] : '')), 'json');
  return (r.docs || []).filter(d => norm(d.title).startsWith(norm(title)) && d.author_name?.length);
}

// {author, total, running, image, sources} or null. An author narrows common titles down.
export async function lookupSeries(title, author = '') {
  const known = author.split(',')[0].trim().split(/\s+/).pop() || '';
  const ok = p => p.catch(e => { console.warn(e); return null; });
  const fits = a => !known || lastNames(a).some(n => n === norm(known));
  let [lib, manga, docs] = await Promise.all([ok(bnf(title, known)), ok(anilist(title)), ok(openLibrary(title, author))]);
  if (!lib && !manga && !docs) throw new Error('lookup_failed');
  if (manga && !fits(manga.author)) manga = null;
  docs = (docs || []).filter(d => fits(d.author_name.join(',')));
  if (!known && (lib?.count || 0) > 800) {                                  // a common word: try again with a likely author
    const guess = manga?.author || docs.find(d => norm(d.title) === norm(title))?.author_name[0];
    if (guess) { const l = await ok(bnf(title, guess.split(',')[0].trim().split(/\s+/).pop())); lib = l?.author ? l : { author: guess, total: null }; }
  }
  const who = lib?.author || manga?.author || docs[0]?.author_name.slice(0, 2).join(', ') || null;
  const cover = docs.find(d => d.cover_i && lastNames(d.author_name.join(',')).some(n => lastNames(who).includes(n)));
  // AniList counts the original volumes; the French edition is what people here buy
  const out = { author: who, total: lib?.total || manga?.total || null, running: !!manga?.running,
    image: manga?.image || (cover ? `https://covers.openlibrary.org/b/id/${cover.cover_i}-L.jpg` : null),
    sources: [lib?.author && 'BnF', manga && 'AniList', docs.length && 'Open Library'].filter(Boolean) };
  return out.author || out.total || out.image ? out : null;
}

// One book, from its title alone: up to 3 likely matches [{title, author, year, pages, image, link, about}].
// Open Library first (covers, pages, a summary for the best match); the BnF gives at least an author for French books it lacks.
export async function lookupBook(title) {
  const q = title.replace(/\s*[-–(].*$/, '').trim() || title, want = norm(q);
  const r = await get('https://openlibrary.org/search.json?limit=10&fields=key,title,author_name,cover_i,first_publish_year,number_of_pages_median&q='
    + encodeURIComponent(q), 'json').catch(() => null);
  const docs = (r?.docs || []).filter(d => d.author_name?.length)
    .map(d => ({ d, fit: norm(d.title) === want ? 3 : norm(d.title).startsWith(want) || want.startsWith(norm(d.title)) ? 2 : 0 }))
    .filter(x => x.fit).sort((a, b) => b.fit - a.fit).slice(0, 3)
    .map(({ d }) => ({ title: d.title, author: d.author_name.slice(0, 2).join(', '), year: d.first_publish_year || null, pages: d.number_of_pages_median || null,
      image: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null, link: 'https://openlibrary.org' + d.key, key: d.key }));
  if (docs[0]) {
    const w = await get('https://openlibrary.org' + docs[0].key + '.json', 'json').catch(() => null);
    const about = typeof w?.description === 'string' ? w.description : w?.description?.value;
    if (about) docs[0].about = about.replace(/\s*\(?\[source\][\s\S]*$/i, '').replace(/[-–—]{3,}[\s\S]*$/, '').replace(/\s+/g, ' ').trim();
  }
  if (docs.length) return docs;
  if (!r) throw new Error('lookup_failed');
  const lib = await bnf(q, '').catch(() => null);
  return lib?.author ? [{ title: q, author: lib.author, year: null, pages: null, image: null, link: 'https://catalogue.bnf.fr/rechercher.do?motRecherche=' + encodeURIComponent(q) }] : [];
}
