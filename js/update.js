// Notices when a new version of the site has been published while the app stays open
// (an installed phone app can sit in the background for days) and offers a one-tap update.
// It only reads the site's own files; nothing about the family is sent anywhere.

const FILES = ['index.html', 'style.css', ...['app', 'backend', 'fun', 'i18n', 'ideas', 'kids', 'lookup', 'platforms', 'quickadd', 'recs', 'themes', 'update', 'awards'].map(f => `js/${f}.js`)];
const EVERY = 15 * 60e3;          // at most one check every 15 minutes
let base = null, last = 0, shown = false;

const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
// one short tag per file: the server's ETag when it gives one (GitHub Pages does), else a hash of the file
async function tag(f) {
  const r = await fetch(f, { method: 'HEAD', cache: 'no-store' });
  const e = r.headers.get('etag') || r.headers.get('last-modified');
  if (r.ok && e) return e;
  const g = await fetch(f, { cache: 'no-store' });
  return g.ok ? hash(await g.text()) : '';
}
export const fingerprint = async () => (await Promise.all(FILES.map(f => tag(f).catch(() => '')))).join('|');

export function initUpdates({ onUpdate }) {
  const check = async (force) => {
    if (shown || !navigator.onLine || (!force && Date.now() - last < EVERY)) return;
    last = Date.now();
    try {
      const now = await fingerprint();
      if (base === null) { base = now; return; }
      // a file that could not be read gives an empty tag: never call that an update
      const a = base.split('|'), b = now.split('|');
      if (b.some((x, i) => x && a[i] && x !== a[i])) { shown = true; onUpdate(); }
    } catch { /* offline or blocked: try again later */ }
  };
  check(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(() => { if (document.visibilityState === 'visible') check(); }, EVERY);
  window.addEventListener('online', () => check());
  return { check };
}
