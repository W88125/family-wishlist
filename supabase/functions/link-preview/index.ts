// Supabase Edge Function: read a shop page and return its title, photo and price.
// Deploy: npx supabase functions deploy link-preview --project-ref <ref>
// Only people who joined the family can use it: wl_is_member() is asked first.
// Some big shops block this kind of request; the website then falls back to
// guessing a title from the link itself.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Anyone can open an anonymous session, so a login token alone proves nothing.
async function isMember(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization"), key = req.headers.get("apikey");
  if (!auth || !key) return false;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/wl_is_member`, {
    method: "POST",
    headers: { authorization: auth, apikey: key, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  return res.ok && (await res.json()) === true;
}

// Refuse addresses inside private networks.
function blockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (h.includes(":")) return true; // IPv6 literals
  return false;
}

async function fetchPage(raw: string): Promise<{ html: string; url: URL }> {
  let url = new URL(raw);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.port || url.username || blockedHost(url.hostname)) throw new Error("blocked");
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; FamilyWishlistPreview/1.0)",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "fr,en;q=0.8",
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) throw new Error("unreadable");
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < 1_500_000) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    reader.cancel().catch(() => {});
    const buf = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { buf.set(c.subarray(0, Math.min(c.length, size - off)), off); off += c.length; }
    const head = new TextDecoder("latin1").decode(buf.subarray(0, 3000));
    const charset = (res.headers.get("content-type") + " " + head).match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
    let dec: TextDecoder;
    try { dec = new TextDecoder(charset); } catch { dec = new TextDecoder(); }
    return { html: dec.decode(buf), url };
  }
  throw new Error("too_many_redirects");
}

const decode = (s: string): string =>
  s.replace(/&nbsp;/g, " ").replace(/&(eacute|egrave|agrave|ecirc|ccedil|rsquo);/g, (_, n) =>
    ({ eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç", rsquo: "’" } as Record<string, string>)[n])
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, " ").trim();

// "29.90", "29,90 €", "1 299,00", "1,299.00"
function toPrice(v: unknown): number | null {
  let s = String(v ?? "").replace(/[^\d.,]/g, "");
  const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (comma >= 0) s = /,\d{3}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 && n < 1e6 ? Math.round(n * 100) / 100 : null;
}

// pages shown to robots instead of the product
const WALL = /just a moment|access denied|robot|captcha|attention required|are you human|pardon our interruption|access to this page|acc[eè]s refus|403 forbidden|page not found|page introuvable/i;

// all <meta> values, by property / name / itemprop
function metas(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attr = (n: string) => { const m = tag.match(new RegExp(`\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i")); return m ? m[1] ?? m[2] : null; };
    const key = (attr("property") ?? attr("name") ?? attr("itemprop"))?.toLowerCase(), val = attr("content");
    if (key && val && !out.has(key)) out.set(key, decode(val));
  }
  return out;
}

type Found = { name?: string; image?: string; price?: unknown; currency?: string };
// deno-lint-ignore no-explicit-any
function readProduct(d: any): Found {
  const first = (x: any) => (Array.isArray(x) ? x[0] : x);
  const variant = first(d.hasVariant);
  const offer = first(d.offers) ?? first(variant?.offers);
  const spec = first(offer?.priceSpecification);
  const img = first(d.image) ?? first(variant?.image);
  return {
    name: typeof d.name === "string" ? decode(d.name) : undefined,
    image: typeof img === "string" ? img : first(img?.url) ?? first(img?.contentUrl),
    price: offer?.price ?? offer?.lowPrice ?? spec?.price ?? first(offer?.offers)?.price,
    currency: offer?.priceCurrency ?? spec?.priceCurrency,
  };
}
function jsonLdProduct(html: string): Found {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const queue = [JSON.parse(m[1])];
      for (let n = 0; queue.length && n < 200; n++) {
        const d = queue.shift();
        if (Array.isArray(d)) { queue.push(...d); continue; }
        if (!d || typeof d !== "object") continue;
        const type = [d["@type"]].flat();
        if (type.some((x) => x === "Product" || x === "ProductGroup" || x === "Book")) return readProduct(d);
        queue.push(d["@graph"], d.mainEntity);
      }
    } catch { /* ignore broken JSON-LD */ }
  }
  return {};
}

// Amazon has no product data in standard form
function amazonProduct(html: string): Found {
  const core = html.slice(Math.max(0, html.search(/id="corePrice/)));
  const price = /id="corePrice/.test(html) ? core.slice(0, 6000).match(/class="a-offscreen">([^<]+)</)?.[1] : undefined;
  const img = html.match(/<img\b[^>]*id="landingImage"[^>]*>/)?.[0] ?? "";
  return {
    name: decode(html.match(/id="productTitle"[^>]*>([^<]+)</)?.[1] ?? "") || undefined,
    image: img.match(/data-old-hires="(https[^"]+)"/)?.[1] ?? img.match(/\ssrc="(https[^"]+)"/)?.[1],
    price,
    currency: price && decode(price).includes("€") ? "EUR" : price && price.includes("£") ? "GBP" : price && price.includes("$") ? "USD" : undefined,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (!(await isMember(req))) return json({ error: "not_joined" }, 403);
    const { url } = await req.json();
    if (typeof url !== "string" || url.length > 1000) return json({ error: "bad_url" }, 400);
    const { html, url: finalUrl } = await fetchPage(url);
    const ld = /(^|\.)amazon\./.test(finalUrl.hostname) ? amazonProduct(html) : jsonLdProduct(html), mt = metas(html);
    const pick = (...names: string[]) => names.map((n) => mt.get(n)).find(Boolean);
    const title = ld.name ?? pick("og:title", "twitter:title") ?? decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "");
    const site = finalUrl.hostname.replace(/^www\./, "");
    if (!title || WALL.test(title) || title.toLowerCase() === site) return json({ error: "unreadable" });
    let image: string | null = ld.image ?? pick("og:image:secure_url", "og:image", "twitter:image") ?? null;
    try { image = image && new URL(image, finalUrl).href.replace(/^http:/, "https:"); } catch { image = null; }
    if (image && (!image.startsWith("https://") || image.length > 1000)) image = null;
    const price = toPrice(ld.price) ?? toPrice(pick("product:price:amount", "og:price:amount", "product:sale_price:amount", "price"));
    const currency = ld.currency ?? pick("product:price:currency", "og:price:currency", "pricecurrency") ?? null;
    return json({ title: title.slice(0, 120), image, price, currency, site });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "failed" }, 200);
  }
});
