// Turns pasted notes into draft ideas, with fixed rules (no AI).
const fold = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'");
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const STAMP = /^\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+(?:à\s+)?\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s?[ap]m)?\]?\s*(?:-\s*)?/i;   // chat exports
const DONE = /^(?:[✓✔☑✅]\uFE0F?|\[x\])\s*/i;
const BULLET = /^(?:[-*•·–—▪◦☐]|\[\s?\]|\d{1,2}[.)])\s+/;
const URL_RE = /https?:\/\/[^\s<>"]+/i;
const PRICE = /(?:\b(?:environ|about|around|env\.?)\s+|~\s*)?(?:€\s*(\d{1,5}(?:[.,]\d{1,2})?)|(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:€|euros?\b|eur\b))/i;
const VOLS = /[\s,:(-]*\b(?:tomes?|volumes?|vols?\.?)\s*((?:\d{1,3})(?:\s*(?:-|–|à|a|to|,|et|and|&)\s*\d{1,3})+)\)?/i;

// people: [{id, name}], fallback: id used when no name is found
export function parseNotes(text, people, fallback = '') {
  const names = people.map(p => ({ id: p.id, n: reEsc(fold(p.name)) })).sort((a, b) => b.n.length - a.n.length);
  let current = fallback;
  const out = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    const chat = STAMP.test(line);
    if (chat) line = line.replace(STAMP, '').replace(/^[^:]{1,40}:\s*/, '');       // the sender is not the recipient
    line = line.replace(BULLET, '');
    const bought = DONE.test(line);
    line = line.replace(DONE, '').replace(BULLET, '').trim();
    if (!/[\p{L}\p{N}]/u.test(line)) { if (!line) current = fallback; continue; }  // a blank line ends a heading

    const url = line.match(URL_RE)?.[0].replace(/[).,;]+$/, '') || null;
    if (url) line = line.replace(url, ' ').trim();

    let price = null;
    const pm = line.match(PRICE);
    if (pm) { price = +(pm[1] || pm[2]).replace(',', '.'); line = line.replace(pm[0], ' ').trim(); }

    let person = current;
    const cut = re => { const m = fold(line).match(re); if (m && fold(line).length === line.length) { line = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).trim(); } return !!m; };
    line = line.normalize('NFC');
    for (const { id, n } of names) {
      if (new RegExp(`^(?:pour |for )?${n}\\s*:?$`).test(fold(line)) && !url) { current = id; line = ''; break; }   // heading
      if (cut(new RegExp(`^(?:pour |for )?${n}\\s*(?::|-|–|—|=|>|$)\\s*`)) || cut(new RegExp(`[\\s,(-]+(?:pour|for)\\s+${n}\\)?\\s*$`))) { person = id; break; }
      if (new RegExp(`(?:^|[^a-z0-9])${n}(?![a-z0-9])`).test(fold(line))) { person = id; break; }
    }
    if (!line && !url) continue;

    let volumes = null;
    const vm = line.match(VOLS);
    if (vm && line.slice(0, vm.index).trim()) {
      volumes = vm[1].replace(/\s*(?:à|\ba\b|\bto\b|–|-)\s*/gi, '-').replace(/\s*(?:et|and|&|,)\s*/gi, ', ');
      line = line.replace(vm[0], ' ');
    }
    const title = line.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:,;>–—-]+|[\s:,;(>–—-]+$/g, '').slice(0, volumes ? 100 : 120);
    if (!title && !url) continue;
    out.push({ person, title, url, price, bought, volumes });
    if (out.length >= 60) break;
  }
  return out;
}
