// Collects award-winning books and board games from Wikidata (open data, CC0) for the gift ideas.
// Run once a year:  node tools/awards.mjs > js/awards.js
// Book covers are looked up later by the site (Open Library); prices are typical shop prices.
const SINCE = new Date().getFullYear() - 10;
// award id -> [short name en, short name fr, kind, ages, tags, typical price min, max]
const AWARDS = {
  Q1128609:  ['Spiel des Jahres', 'Spiel des Jahres', 'game', 'ktas', 'boardgames', 20, 40],
  Q2297867:  ['Kinderspiel des Jahres', 'Kinderspiel des Jahres', 'game', 'k', 'boardgames toys', 15, 35],
  Q27983243: ['Kennerspiel des Jahres', 'Kennerspiel des Jahres', 'game', 'tas', 'boardgames', 30, 55],
  Q720006:   ["As d'Or (game of the year)", "As d'Or Jeu de l'année", 'game', 'ktas', 'boardgames', 20, 40],
  Q113128695:["As d'Or (children's game)", "As d'Or Jeu enfant", 'game', 'k', 'boardgames toys', 15, 35],
  Q113130550:["As d'Or (expert game)", "As d'Or Jeu expert", 'game', 'tas', 'boardgames', 35, 60],
  Q187300:   ['Prix Goncourt', 'Prix Goncourt', 'novel', 'as', 'reading', 20, 25],
  Q930356:   ['Goncourt des lycéens', 'Goncourt des lycéens', 'novel', 'tas', 'reading', 20, 25],
  Q755723:   ['Prix Renaudot', 'Prix Renaudot', 'novel', 'as', 'reading', 20, 25],
  Q1320436:  ['Prix des libraires', 'Prix des libraires', 'novel', 'as', 'reading', 20, 25],
  Q3405825:  ['Prix du Livre Inter', 'Prix du Livre Inter', 'novel', 'as', 'reading', 20, 25],
  Q2004825:  ['Angoulême best comic', "Fauve d'or d'Angoulême", 'comic', 'tas', 'reading art', 18, 30],
  Q911005:   ['Prix Sorcières', 'Prix Sorcières', 'kids', 'kt', 'reading', 12, 20],
};
const ids = Object.keys(AWARDS).map(q => 'wd:' + q).join(' ');
// A prize can sit on the work itself, or on its author with the work given as "for work" (P1686).
const query = `
SELECT ?x ?fw ?award ?year ?xen ?xfr ?fwen ?fwfr ?human ?maker ?minAge WHERE {
  VALUES ?award { ${ids} }
  ?x p:P166 ?st . ?st ps:P166 ?award . ?st pq:P585 ?t . BIND(YEAR(?t) AS ?year)
  FILTER(?year >= ${SINCE})
  OPTIONAL { ?st pq:P1686 ?fw .
    OPTIONAL { ?fw rdfs:label ?fwen FILTER(LANG(?fwen) = "en") }
    OPTIONAL { ?fw rdfs:label ?fwfr FILTER(LANG(?fwfr) = "fr") } }
  OPTIONAL { ?x wdt:P31 wd:Q5 . BIND(true AS ?human) }
  OPTIONAL { ?x rdfs:label ?xen FILTER(LANG(?xen) = "en") }
  OPTIONAL { ?x rdfs:label ?xfr FILTER(LANG(?xfr) = "fr") }
  OPTIONAL { ?x wdt:P50|wdt:P178 ?m . ?m rdfs:label ?maker FILTER(LANG(?maker) = "fr") }
  OPTIONAL { ?x wdt:P2899 ?minAge }
}`;
const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query), {
  headers: { 'User-Agent': 'family-wishlist-ideas/1.0 (personal family site)', Accept: 'application/sparql-results+json' } });
if (!r.ok) throw new Error('Wikidata ' + r.status);
const rows = (await r.json()).results.bindings;
const v = (b, k) => b[k]?.value;
const byWork = new Map(); let skipped = 0;
for (const b of rows) {
  const aw = v(b, 'award').split('/').pop(), year = +v(b, 'year');
  let id, en, fr, by = [];
  if (b.fw) { id = v(b, 'fw'); en = v(b, 'fwen'); fr = v(b, 'fwfr'); if (b.human) by = [v(b, 'xfr') || v(b, 'xen')]; }
  else if (b.human) { skipped++; continue; }          // a person without the book named: nothing to offer
  else { id = v(b, 'x'); en = v(b, 'xen'); fr = v(b, 'xfr'); if (b.maker) by = [v(b, 'maker')]; }
  id = id.split('/').pop();
  const w = byWork.get(id) || { id, en, fr, by: new Set(), awards: new Map(), minAge: null };
  w.en ||= en; w.fr ||= fr; by.filter(Boolean).forEach(x => w.by.add(x));
  if (b.minAge && !b.human) w.minAge = +v(b, 'minAge');
  if (!w.awards.has(aw) || w.awards.get(aw) < year) w.awards.set(aw, year);
  byWork.set(id, w);
}
const out = [];
for (const w of byWork.values()) {
  const name = w.fr || w.en; if (!name || /^Q\d+$/.test(name)) continue;
  const [aw, year] = [...w.awards].sort((a, b) => b[1] - a[1])[0];
  const [awEn, awFr, kind, ages0, tags, min, max] = AWARDS[aw];
  let ages = ages0;
  if (kind === 'game' && w.minAge) ages = w.minAge <= 7 ? 'kta' : w.minAge <= 11 ? 'ktas' : 'tas';
  out.push({ wd: w.id, kind, en: w.en || name, fr: name, by: [...w.by].slice(0, 2).join(', '), award: [awEn, awFr], year, tags, min, max, ages });
}
out.sort((a, b) => b.year - a.year || a.fr.localeCompare(b.fr));
console.log(`// Award-winning books and board games, from Wikidata (CC0). Made by tools/awards.mjs on ${new Date().toISOString().slice(0, 10)}.
// kind: game, novel, comic or kids (children's book); by: authors or designers; prices are typical, not live.
export const AWARDS = ${JSON.stringify(out).replace(/\},\{/g, '},\n{')};`);
console.error(out.length, 'works;', Object.entries(out.reduce((a, x) => (a[x.kind] = (a[x.kind] || 0) + 1, a), {})).map(e => e.join(' ')).join(', '), '; people without the book named:', skipped);
