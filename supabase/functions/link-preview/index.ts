// Supabase Edge Function: read a shop page and return its title, photo and price.
// Deploy: npx supabase functions deploy link-preview --project-ref <ref>
// Only signed-in users can call it (Supabase checks the login token by default).
// Some big shops block this kind of request; the website then falls back to
// guessing a title from the link itself.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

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
    if (!/^https?:$/.test(url.protocol) || blockedHost(url.hostname)) throw new Error("blocked");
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
    return { html: new TextDecoder().decode(buf), url };
  }
  throw new Error("too_many_redirects");
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();

function meta(html: string, names: string[]): string | null {
  for (const n of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${n}["'][^>]*content=["']([^"']+)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${n}["']`, "i");
    const m = html.match(re1) ?? html.match(re2);
    if (m) return decode(m[1]);
  }
  return null;
}

function jsonLdProduct(html: string): { name?: string; image?: string; price?: number; currency?: string } {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const list = Array.isArray(data) ? data : data["@graph"] ?? [data];
      for (const d of list) {
        const type = Array.isArray(d["@type"]) ? d["@type"] : [d["@type"]];
        if (!type.includes("Product")) continue;
        const offer = Array.isArray(d.offers) ? d.offers[0] : d.offers;
        const img = Array.isArray(d.image) ? d.image[0] : d.image;
        return {
          name: d.name,
          image: typeof img === "string" ? img : img?.url,
          price: offer ? Number(offer.price ?? offer.lowPrice) : undefined,
          currency: offer?.priceCurrency,
        };
      }
    } catch { /* ignore broken JSON-LD */ }
  }
  return {};
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { url } = await req.json();
    if (typeof url !== "string" || url.length > 1000) return json({ error: "bad_url" }, 400);
    const { html, url: finalUrl } = await fetchPage(url);
    const ld = jsonLdProduct(html);
    const title = ld.name ?? meta(html, ["og:title", "twitter:title"]) ??
      decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "");
    let image = ld.image ?? meta(html, ["og:image", "og:image:secure_url", "twitter:image"]);
    if (image) image = new URL(image, finalUrl).href;
    if (image && !image.startsWith("https://")) image = null;
    const priceRaw = ld.price ?? Number((meta(html, ["product:price:amount", "og:price:amount", "price"]) ?? "").replace(",", "."));
    const price = Number.isFinite(priceRaw) && priceRaw > 0 ? Math.round(priceRaw * 100) / 100 : null;
    const currency = ld.currency ?? meta(html, ["product:price:currency", "og:price:currency", "priceCurrency"]);
    return json({ title: title?.slice(0, 120) || null, image, price, currency, site: finalUrl.hostname.replace(/^www\./, "") });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "failed" }, 200);
  }
});
