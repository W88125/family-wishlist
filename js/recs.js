// Gift suggestions: scores every idea of the bank for one person and says why.
// Pure functions (no page, no network), so they can be tested on their own.
//
// What counts, roughly in order of weight:
//  - interests they ticked or typed, and the interests behind what is on their own list
//    (what they put there and rated highly says more than the profile)
//  - their "loves" (brands, styles, scents) and colours; "please avoid" and diet rule ideas out
//  - age, budget (an idea over budget can still be a group gift in a big family)
//  - the next occasion: its season, and how many days are left (little time: no delivery needed)
//  - history: never twice the same gift, and a little variety across the years
//  - what the family marked "already owned" or "not for them" (and what that teaches)
//  - what the family actually adds: an idea already on other lists is a proven pick, more
//    so on the list of someone who shares their interests
// Then a variety pass so six suggestions do not all come from one interest.

import { IDEAS, TAGS, autoTags } from './ideas.js';

const fold = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const STOP = new Set('the and for with from their them your you les des une pour avec dans sur par aux pas plus que qui ses son leur leurs of to in a an de du la le un et en au no non sans'.split(' '));
const toks = s => fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w));
const AGE = { baby: 'b', kid: 'k', teen: 't', adult: 'a', senior: 's' };
const SEASON = d => { const m = d.getMonth() + 1, day = d.getDate(); return (m === 11 && day >= 15) || m === 12 || m <= 2 ? 'w' : m <= 5 ? 'p' : m <= 8 ? 'u' : 'f'; };
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const SET_ASIDE = 'no:';      // "not for them" ideas are kept with the owned ones, with this prefix

// words of an idea: its names plus the keywords of its interests
const ideaWords = x => new Set([...toks(x.en), ...toks(x.fr), ...x.tags.flatMap(t => (TAGS[t]?.kw || '').split(' ').filter(w => w.length > 2))]);
// "no perfume, pas de mugs" -> the words to stay away from
const avoidWords = s => toks(s).filter(w => !['avoid', 'eviter', 'already', 'deja', 'trop', 'many', 'much', 'merci', 'please', 'thanks', 'has', 'have', 'got', 'enough', 'assez'].includes(w));
const hit = (set, w) => set.has(w) || [...set].some(x => Math.min(x.length, w.length) > 3 && (x.startsWith(w) || w.startsWith(x)));
const ALCOHOL = /alcohol|alcool|sober|sobre|pregnan|enceinte|sans alcool|no alcohol|halal/;

/**
 * person: { id, age_group, interests, budget, prefs, dislikes, owned_ideas }
 * ctx: { items (all visible items), people (all visible people), occasion ({ date, name } or null), familySize, today (Date), similar(a, b) }
 * returns [{ x, s, why: [[key, params]], fit, sizeKey }] best first
 */
export function rankIdeas(person, ctx) {
  const p = person, today = ctx.today || new Date(), similar = ctx.similar;
  const own = p.owned_ideas || [];
  const setAside = own.filter(x => x.startsWith(SET_ASIDE)).map(x => x.slice(SET_ASIDE.length));
  const owned = own.filter(x => !x.startsWith(SET_ASIDE));
  const byIdea = en => IDEAS.find(x => x.en === en);

  // what their own list says: interests behind the things they want, weighted by how much
  const isFor = i => i.recipient_id === p.id || (i.also_for || []).includes(p.id);
  const list = ctx.items.filter(i => isFor(i) && !i.given_at);
  const listTags = {};
  for (const i of list) for (const t of new Set([...(i.tags || []).filter(t => TAGS[t]), ...autoTags(i.title)])) listTags[t] = (listTags[t] || 0) + (i.priority === 1 ? 1.5 : 1);
  // what they received before: never the same thing, and some variety
  const past = ctx.items.filter(i => isFor(i) && i.given_at);
  const recent = past.filter(i => (today - new Date(i.given_at)) / 864e5 < 800);
  const pastTags = {};
  for (const i of recent) for (const t of autoTags(i.title)) pastTags[t] = (pastTags[t] || 0) + 1;
  // what the family has set aside teaches which interests miss
  const missTags = {}, ownTags = {};
  for (const en of setAside) for (const t of byIdea(en)?.tags || []) missTags[t] = (missTags[t] || 0) + 1;
  for (const en of owned) for (const t of byIdea(en)?.tags || []) ownTags[t] = (ownTags[t] || 0) + 1;

  // what the rest of the family put on lists, and who shares at least two interests with them
  const ticked0 = (p.interests || []).filter(x => TAGS[x]);
  const kin = new Set((ctx.people || []).filter(q => q.id !== p.id && (q.interests || []).filter(x => ticked0.includes(x)).length >= 2).map(q => q.id));
  const others = ctx.items.filter(i => i.recipient_id && !isFor(i));
  const nameOf = id => (ctx.people || []).find(q => q.id === id)?.name || '';

  const pr = p.prefs || {};
  const loves = new Set(toks([pr.loves, pr.colours].filter(Boolean).join(' ')));
  const avoid = avoidWords(p.dislikes || '');
  const noAlcohol = ALCOHOL.test(fold([pr.diet, p.dislikes].join(' ')));
  const typed = (p.interests || []).filter(x => !TAGS[x]);
  const ticked = (p.interests || []).filter(x => TAGS[x]);
  const occ = ctx.occasion, occDate = occ ? new Date(occ.date) : null;
  const days = occDate ? Math.round((occDate - today) / 864e5) : null;
  const season = SEASON(occDate && days >= 0 && days < 120 ? occDate : today);
  const age = AGE[p.age_group];
  const b = p.budget != null ? +p.budget : null;
  const day = today.toISOString().slice(0, 10);

  const out = [];
  for (const x of IDEAS) {
    if (owned.includes(x.en) || setAside.includes(x.en)) continue;
    // age: a known age must fit; without one, leave out what is only for small children
    if (age ? !x.ages.includes(age) : !/[tas]/.test(x.ages)) continue;
    const W = ideaWords(x);
    if (avoid.some(w => hit(W, w))) continue;
    if (noAlcohol && x.tags.includes('wine')) continue;
    if (list.some(i => similar(i.title, x.en) || similar(i.title, x.fr))) continue;
    if (past.some(i => similar(i.title, x.en) || similar(i.title, x.fr))) continue;

    let s = 0; const why = [];
    const tick = x.tags.filter(t => ticked.includes(t));
    tick.forEach((t, k) => { s += k ? 2 : 4; });
    if (tick.length) why.push(['rInterest', { tag: tick[0] }]);
    const typedHit = typed.filter(w => toks(w).length && toks(w).every(k => hit(W, k)));
    if (typedHit.length) { s += 4; why.push(['rTyped', { what: typedHit[0] }]); }
    const lt = x.tags.map(t => listTags[t] || 0), lts = Math.min(4, lt.reduce((a, v) => a + v, 0));
    if (lts) { s += 1.2 * lts; why.push(['rTheirList', { tag: x.tags[lt.indexOf(Math.max(...lt))] }]); }
    // a prize-winner: a safe, specific pick for someone who likes that kind of thing
    if (x.award) { s += tick.length || lts ? .8 : .2; why.splice(Math.min(1, why.length), 0, ['rAward', { what: x.award, year: x.award.year }]); }
    const lv = [...loves].filter(w => hit(W, w));
    if (lv.length) { s += 2.5; why.push(['rLoves', { what: lv[0] }]); }
    // the family's own picks
    const on = others.filter(i => similar(i.title, x.en) || similar(i.title, x.fr));
    if (on.length) {
      const who = [...new Set(on.map(i => i.recipient_id))], mate = who.find(id => kin.has(id));
      s += Math.min(2.5, 1 + .5 * (who.length - 1)) + (mate ? 1.5 : 0);
      why.push(mate ? ['rLikeMinded', { name: nameOf(mate) }] : [who.length > 1 ? 'rPopular' : 'rPopular1', { n: who.length }]);
    }
    for (const t of x.tags) { s -= 1.5 * (missTags[t] || 0); s += .5 * Math.min(2, ownTags[t] || 0); }
    // nothing known about them yet: gentle, broad ideas first
    if (!ticked.length && !typed.length && !list.length) s += x.tags.some(t => ['experiences', 'home', 'wellness', 'boardgames', 'reading', 'movies'].includes(t)) ? 2 : 0;
    if (x.tags.includes('toys') && age && 'bk'.includes(age)) s += 1;

    // budget
    let group = false;
    if (b != null) {
      if (x.max <= b) { s += 1.5; why.push(['rBudget', {}]); }
      else if (x.min <= b) s += .8;
      else if (x.min <= b * 3 && (ctx.familySize || 1) >= 3) { s -= .5; group = true; why.push(['rGroup', {}]); }
      else s -= 6;
    }
    // occasion and time left
    if (x.seasons.includes(season)) { s += 1; if (occ && days >= 0 && days < 60) why.push(['rSeason', { occ: occ.name }]); }
    else if (x.seasons && !x.seasons.includes(season)) s -= 1;
    if (days != null && days >= 0 && days <= 7) {
      if (x.tags.includes('experiences')) { s += 2; why.push(['rLast', {}]); } else s -= .5;
    }
    // variety: a gift of the same kind lately is less exciting
    const same = x.tags.reduce((a, t) => a + (pastTags[t] || 0), 0);
    if (same) s -= Math.min(3, same);
    else if (recent.length && tick.length) why.push(['rFresh', {}]);

    out.push({ x, s, why: why.slice(0, 3), group, sizeKey: x.size, r: hash(x.id + day + p.id) });
  }
  out.sort((a, c) => c.s - a.s || a.r - c.r);

  // variety pass: each pick makes the next one from the same interest a little less likely
  const picked = [], used = {}, rest = out.slice();
  while (rest.length) {
    let best = 0, bs = -Infinity;
    for (let k = 0; k < Math.min(rest.length, 40); k++) {
      const o = rest[k], pen = o.x.tags.reduce((a, t) => a + (used[t] || 0), 0) * 1.6;
      if (o.s - pen > bs) { bs = o.s - pen; best = k; }
    }
    const [o] = rest.splice(best, 1);
    o.x.tags.forEach(t => { used[t] = (used[t] || 0) + 1; });
    picked.push(o);
  }
  // how well it fits, for a small label
  const top = picked[0]?.s || 1;
  // only when it matches something real about them, never on general picks
  const real = o => o.why.some(([k]) => ['rInterest', 'rTyped', 'rTheirList', 'rLoves', 'rLikeMinded'].includes(k));
  for (const o of picked) o.fit = !real(o) ? null : o.s >= 6 && o.s >= top * .6 ? 'great' : o.s >= 3 ? 'good' : null;
  return picked;
}
