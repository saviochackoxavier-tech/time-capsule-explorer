// api.js - key-free data layer. Every public call returns { data, error }.
import { cached } from './cache.js';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
export const OLD_BEFORE = 1975;   // "Then"
export const NOW_FROM = 2005;     // "Now"

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url, { retries = 1, timeout = 12000, ...opts } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeout) });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      const json = await res.json();
      if (json.error) throw Object.assign(new Error(json.error.info || 'API error'), { status: 400 });
      return json;
    } catch (e) {
      const permanent = e.status >= 400 && e.status < 500 && e.status !== 429;
      if (permanent || attempt >= retries) throw e;
      await sleep(1500 * (attempt + 1));
    }
  }
}

async function safe(fn, fallback) {
  try { return { data: await fn(), error: null }; }
  catch (e) { console.warn(e); return { data: fallback, error: e.message }; }
}

const mw = (base, params) =>
  `${base}?${new URLSearchParams({ action: 'query', format: 'json', origin: '*', ...params })}`;

const at = ({ lat, lng }) => `${(+lat).toFixed(5)},${(+lng).toFixed(5)}`;

export function distanceM(a, b) {
  const rad = d => d * Math.PI / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(h)));
}

/* ---------- Geocoding: Nominatim allows max 1 req/s, no autocomplete ---------- */
let nextSlot = 0;
export const geocode = query => cached(`geo:${query.trim().toLowerCase()}`, () => safe(async () => {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Date.now() + wait + 1100;
  await sleep(wait);
  const hits = await getJSON(`${NOMINATIM}?${new URLSearchParams({ format: 'json', limit: 5, q: query.trim() })}`);
  return hits.map(h => ({
    lat: +h.lat, lng: +h.lon,
    name: h.name || h.display_name.split(',')[0],
    label: h.display_name,
  }));
}, []));

/* ---------- Photos: Wikimedia Commons ---------- */
const text = html => String(html ?? '').replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/\s+/g, ' ').trim();

export const parseYear = s => {
  const m = text(s).match(/(?<!\d)(1[89]\d\d|20\d\d)(?!\d)/);
  return m ? +m[1] : null;
};

function toPhoto(page, origin, match) {
  const info = page.imageinfo?.[0];
  if (!info || !/\.(jpe?g|png|tiff?)$/i.test(page.title)) return null;
  const meta = info.extmetadata ?? {};
  const get = k => text(meta[k]?.value);
  const lat = parseFloat(get('GPSLatitude')), lng = parseFloat(get('GPSLongitude'));
  return {
    title: page.title.replace(/^File:|\.\w+$/g, ''),
    url: info.thumburl || info.url,
    page: info.descriptionurl,
    year: parseYear(get('DateTimeOriginal')), // never the upload date
    author: get('Artist') || 'Unknown',
    license: get('LicenseShortName') || 'See source page',
    description: get('ImageDescription'),
    distance: Number.isFinite(lat) && Number.isFinite(lng) ? distanceM(origin, { lat, lng }) : null,
    match, // 'nearby' | 'name' (location NOT verified)
    isPlaceholder: false,
  };
}

async function commons(params, origin, match) {
  const json = await getJSON(mw(COMMONS, {
    ...params, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: 1280,
  }));
  return Object.values(json.query?.pages ?? {}).map(p => toPhoto(p, origin, match)).filter(Boolean);
}

const placeholder = label => ({
  title: label, year: null, author: null, license: null, page: null, distance: null,
  description: '', match: null, isPlaceholder: true,
  url: 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#d6c7a8"/><text x="400" y="255" font-family="Georgia" font-size="32" text-anchor="middle" fill="#5b4a30">${label}</text></svg>`),
});

export const getPhotos = (place, radius = 500) =>
  cached(`photos:${at(place)}:${radius}:${place.name ?? ''}`, () => fetchPhotos(place, radius));

async function fetchPhotos({ lat, lng, name }, radius) {
  const origin = { lat, lng };
  const errors = [];
  const run = async (params, match) => {
    const r = await safe(() => commons(params, origin, match), []);
    if (r.error) errors.push(r.error);
    return r.data;
  };
  const search = (q, match) =>
    run({ generator: 'search', gsrsearch: q, gsrnamespace: 6, gsrlimit: 40 }, match);
  const isOld = p => p.year && p.year < OLD_BEFORE;

  let photos = await run({
    generator: 'geosearch', ggscoord: `${lat}|${lng}`, ggsradius: radius,
    ggsnamespace: 6, ggslimit: 50,
  }, 'nearby');

  // Nearest-50 is mostly modern, so target old date fields within 1 km
  if (!photos.some(isOld))
    photos = photos.concat(await search(
      `nearcoord:1km,${lat},${lng} insource:/[Dd]ate *= *1(8|9[0-6])/`, 'nearby'));

  // Last resort: match by place name
  if (!photos.some(isOld) && name)
    photos = photos.concat(await search(`"${name.replace(/"/g, '')}" old filetype:bitmap`, 'name'));

  const unique = [...new Map(photos.map(p => [p.page, p])).values()];
  const byDistance = (a, b) => (a.distance ?? 1e9) - (b.distance ?? 1e9);
  const then = unique.filter(isOld)
    .sort((a, b) => (a.match === 'name') - (b.match === 'name') || byDistance(a, b));
  const now = unique.filter(p => p.year >= NOW_FROM && p.match === 'nearby').sort(byDistance);

  return {
    data: {
      then: then.length ? then : [placeholder('No historic photo found')],
      now: now.length ? now : [placeholder('No recent photo found')],
    },
    error: errors[0] ?? null, // error + placeholder = lookup may be incomplete
  };
}

/* ---------- Stories: Wikipedia ---------- */
// 1000-2099, skipping measurements such as "1500 metres"
const EVENT_YEAR = /(?<![\d,.])(1\d{3}|20\d\d)(?![\d,]*\d)(?!\s?(?:m|km|ft|metres|meters|feet|people|seats)\b)/;
export const getStories = ({ lat, lng }, radius = 500) =>
  cached(`stories:${at({ lat, lng })}:${radius}`, () => safe(async () => {
  const json = await getJSON(mw(WIKI, {
    generator: 'geosearch', ggscoord: `${lat}|${lng}`, ggsradius: radius, ggslimit: 10,
    prop: 'extracts|pageimages|coordinates', exintro: 1, explaintext: 1, exlimit: 'max',
    piprop: 'thumbnail', pithumbsize: 400, pilimit: 'max', colimit: 'max',
  }));
  return Object.values(json.query?.pages ?? {}).map(p => {
    const c = p.coordinates?.[0];
    const extract = p.extract ?? '';
    return {
      title: p.title,
      summary: extract.length > 400 ? extract.slice(0, 400).trimEnd() + '…' : extract,
      events: (extract.match(/[^.!?\n]+[.!?]/g) ?? [])
        .map(t => ({ year: +(t.match(EVENT_YEAR)?.[1] ?? 0), text: t.trim() }))
        .filter(ev => ev.year).slice(0, 3),
      image: p.thumbnail?.source ?? null,
      url: `https://en.wikipedia.org/?curid=${p.pageid}`,
      distance: c ? distanceM({ lat, lng }, { lat: c.lat, lng: c.lon }) : null,
    };
  }).sort((a, b) => (a.distance ?? 1e9) - (b.distance ?? 1e9));
}, []));

/* ---------- Buildings, landmarks, plaques: Overpass ---------- */
export const getLandmarks = ({ lat, lng }, radius = 250) =>
  cached(`landmarks:${at({ lat, lng })}:${radius}`, () => safe(async () => {
  const around = `(around:${radius},${lat},${lng})`;
  const body = new URLSearchParams({ data:
    `[out:json][timeout:20];(nwr${around}[historic];nwr${around}[building][start_date];` +
    `nwr${around}[building][name];nwr${around}[memorial];);out center tags 60;` });
  let lastError;
  for (const url of OVERPASS) {
    try {
      const json = await getJSON(url, { method: 'POST', body, retries: 0, timeout: 25000 });
      // Overpass reports query timeouts as HTTP 200 + remark
      if (json.remark && !json.elements.length) throw new Error(json.remark);
      return json.elements.map(({ type, id, tags = {}, lat: y, lon: x, center }) => {
        const point = { lat: y ?? center?.lat, lng: x ?? center?.lon };
        return {
          ...point,
          name: tags.name || tags['addr:housename'] || tags.historic || 'Unnamed',
          built: parseYear(tags.start_date),
          kind: tags.historic || tags.memorial || tags.building,
          // Plaques are the only source here that records past residents
          inscription: tags.inscription || null,
          person: tags['subject:name'] || tags['name:etymology'] || null,
          url: `https://www.openstreetmap.org/${type}/${id}`,
          distance: distanceM({ lat, lng }, point),
        };
      }).sort((a, b) => a.distance - b.distance);
    } catch (e) { lastError = e; }
  }
  throw lastError;
}, []));

/* ---------- Everything for one place ---------- */
export async function loadPlace(place) {
  const [photos, stories, landmarks] = await Promise.all(
    [getPhotos(place), getStories(place), getLandmarks(place)]);
  return {
    place,
    photos: photos.data,
    stories: stories.data,
    landmarks: landmarks.data,
    errors: { photos: photos.error, stories: stories.error, landmarks: landmarks.error },
  };
}
