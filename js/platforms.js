// Where to buy: online platforms (with search links) and local shops (Google Maps).
// A shop's country follows the chosen city when we know it, else config.country.

const CITY_COUNTRY = {
  paris: 'fr', lyon: 'fr', marseille: 'fr', toulouse: 'fr', bordeaux: 'fr', lille: 'fr', nantes: 'fr', nice: 'fr',
  strasbourg: 'fr', montpellier: 'fr', rennes: 'fr', grenoble: 'fr',
  barcelona: 'es', barcelone: 'es', madrid: 'es', valencia: 'es', valence: 'es', seville: 'es', sevilla: 'es', bilbao: 'es', malaga: 'es',
  london: 'uk', londres: 'uk', manchester: 'uk', edinburgh: 'uk',
  berlin: 'de', munich: 'de', münchen: 'de', hamburg: 'de', cologne: 'de', köln: 'de', frankfurt: 'de',
  rome: 'it', roma: 'it', milan: 'it', milano: 'it', turin: 'it', florence: 'it', naples: 'it',
  brussels: 'be', bruxelles: 'be', liège: 'be', anvers: 'be', antwerp: 'be',
  geneva: 'ch', genève: 'ch', lausanne: 'ch', zurich: 'ch',
  lisbon: 'pt', lisbonne: 'pt', porto: 'pt', amsterdam: 'nl', rotterdam: 'nl',
  montreal: 'ca', montréal: 'ca', quebec: 'ca', québec: 'ca', 'new york': 'us', 'los angeles': 'us'
};

const AMAZON = { fr: 'amazon.fr', es: 'amazon.es', uk: 'amazon.co.uk', de: 'amazon.de', it: 'amazon.it', be: 'amazon.com.be', nl: 'amazon.nl', ca: 'amazon.ca', us: 'amazon.com', ch: 'amazon.de', pt: 'amazon.es' };
const EBAY = { fr: 'ebay.fr', es: 'ebay.es', uk: 'ebay.co.uk', de: 'ebay.de', it: 'ebay.it', be: 'befr.ebay.be', nl: 'ebay.nl', ca: 'ebay.ca', us: 'ebay.com', ch: 'ebay.ch', pt: 'ebay.es' };
const VINTED = { fr: 'vinted.fr', es: 'vinted.es', uk: 'vinted.co.uk', de: 'vinted.de', it: 'vinted.it', be: 'vinted.be', nl: 'vinted.nl', pt: 'vinted.pt', us: 'vinted.com', ca: 'vinted.com', ch: 'vinted.fr' };
const DECATHLON = { fr: 'decathlon.fr', es: 'decathlon.es', uk: 'decathlon.co.uk', de: 'decathlon.de', it: 'decathlon.it', be: 'decathlon.be', nl: 'decathlon.nl', pt: 'decathlon.pt', ch: 'decathlon.ch', ca: 'decathlon.ca', us: 'decathlon.com' };

export const PLATFORMS = [
  { id: 'amazon', name: 'Amazon', url: (q, cc) => `https://www.${AMAZON[cc] || 'amazon.fr'}/s?k=${q}` },
  { id: 'etsy', name: 'Etsy', url: q => `https://www.etsy.com/search?q=${q}` },
  { id: 'fnac', name: 'Fnac', url: q => `https://www.fnac.com/SearchResult/ResultList.aspx?Search=${q}` },
  { id: 'vinted', name: 'Vinted', url: (q, cc) => `https://www.${VINTED[cc] || 'vinted.fr'}/catalog?search_text=${q}` },
  { id: 'decathlon', name: 'Decathlon', url: (q, cc) => `https://www.${DECATHLON[cc] || 'decathlon.fr'}/search?Ntt=${q}` },
  { id: 'leboncoin', name: 'Leboncoin', url: q => `https://www.leboncoin.fr/recherche?text=${q}` },
  { id: 'ebay', name: 'eBay', url: (q, cc) => `https://www.${EBAY[cc] || 'ebay.fr'}/sch/i.html?_nkw=${q}` },
  { id: 'ikea', name: 'IKEA', url: q => `https://www.ikea.com/search/?q=${q}` },
  { id: 'zalando', name: 'Zalando', url: q => `https://www.zalando.fr/catalogue/?q=${q}` },
  { id: 'cultura', name: 'Cultura', url: q => `https://www.cultura.com/search/results?search_query=${q}` },
  { id: 'natdec', name: 'Nature & Découvertes', url: q => `https://www.natureetdecouvertes.com/recherche?q=${q}` },
  { id: 'elcorteingles', name: 'El Corte Inglés', url: q => `https://www.elcorteingles.es/search-nwx/1/?s=${q}` },
  { id: 'google', name: 'Google Shopping', url: q => `https://www.google.com/search?tbm=shop&q=${q}` },
  { id: 'local', name: 'Local shops', local: true }
];

export const platform = id => PLATFORMS.find(p => p.id === id);
export const countryOf = (city, fallback = 'fr') => CITY_COUNTRY[(city || '').trim().toLowerCase()] || fallback;

export const mapsLink = (query, city) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([query, city].filter(Boolean).join(' '))}`;

// [{name, href}] for the family's chosen platforms
export function searchLinks(query, enabled, city, fallbackCountry, localLabel) {
  const q = encodeURIComponent(query);
  const cc = countryOf(city, fallbackCountry);
  return enabled.map(platform).filter(Boolean).map(p => p.local
    ? { name: city ? localLabel(city) : p.name, href: mapsLink(query, city), local: true }
    : { name: p.name, href: p.url(q, cc) });
}
