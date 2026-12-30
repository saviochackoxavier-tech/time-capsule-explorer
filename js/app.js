import { geocode, loadPlace } from './api.js';
import { renderSlider } from './slider.js';

const $ = id => document.getElementById(id);

// textContent only: all of this data is user-edited on public wikis
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
const link = (text, href) => el('a', { textContent: text, href, target: '_blank', rel: 'noopener' });
const line = (textContent, className = '') => textContent && el('p', { textContent, className });
const badge = textContent => el('span', { className: 'badge', textContent });
const away = m => (m == null ? '' : `${m} m away`);

const era = year => year < 1800 ? 'Before 1800' : year < 1900 ? '19th century'
  : year < 1950 ? 'Early 1900s' : year < 2000 ? 'Late 1900s' : '21st century';
const pill = year => el('span', { className: 'era', textContent: `${year}, ${era(year)}` });

const SECTIONS = ['slider-container', 'stories', 'events', 'landmarks'];
function showSkeletons() {
  SECTIONS.forEach(id => {
    const bar = kind => el('div', { className: `skeleton ${kind}` });
    $(id).replaceChildren(...(id === 'slider-container'
      ? [bar('sk-photo')] : [bar('sk-line'), bar('sk-line'), bar('sk-line short')]));
    $(id).setAttribute('aria-busy', 'true');
  });
}

function setStatus(message, isError = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', isError);
}

function fill(id, items, emptyText, error) {
  $(id).removeAttribute('aria-busy');
  $(id).replaceChildren(
    ...(error ? [badge('Lookup failed, results may be incomplete')] : []),
    ...(items.length ? items : [line(emptyText, 'empty')]),
  );
}

/* ---------- Map ---------- */
const map = L.map('map').setView([20, 0], 2);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
let marker;

map.on('click', e => {
  const { lat, lng } = e.latlng.wrap();
  select({ lat, lng, label: `${lat.toFixed(5)}, ${lng.toFixed(5)}` }, e.latlng);
});

/* ---------- Rendering ---------- */
function renderPhotos(photos, error) {
  renderSlider($('slider-container'), photos);
  if (error) $('slider-container').prepend(badge('Photo lookup had errors'));
}

function render({ photos, stories, landmarks, errors }) {
  renderPhotos(photos, errors.photos);
  $('slider-container').removeAttribute('aria-busy');

  fill('stories', stories.map(s => el('article', { className: 'item' },
    link(s.title, s.url), line(away(s.distance), 'text-sm'),
    s.events.length > 0 && pill(Math.min(...s.events.map(e => e.year))), line(s.summary),
  )), 'No Wikipedia articles within 500 m.', errors.stories);

  const events = stories
    .flatMap(s => s.events.map(e => ({ ...e, source: s })))
    .sort((a, b) => a.year - b.year);
  fill('events', events.map(e => el('div', { className: 'item' },
    pill(e.year), line(e.text), link(e.source.title, e.source.url),
  )), 'No dated sentences found.', errors.stories);

  // Plaques and people first, then by distance (already sorted)
  const rich = l => Number(Boolean(l.inscription || l.person));
  fill('landmarks', [...landmarks].sort((a, b) => rich(b) - rich(a)).slice(0, 25)
    .map(l => el('article', { className: 'item' },
      link(l.name, l.url),
      line([l.kind === 'yes' ? 'building' : l.kind, l.built && `dated ${l.built}`, away(l.distance)]
        .filter(Boolean).join(', '), 'text-sm'),
      line(l.person && `Commemorates: ${l.person}`),
      line(l.inscription && `Inscription: ${l.inscription}`),
    )), 'No mapped landmarks or plaques within 250 m.', errors.landmarks);
}

/* ---------- Selection ---------- */
let latest = 0;
async function select(place, latlng = [place.lat, place.lng]) {
  const request = ++latest;
  marker?.remove();
  marker = L.marker(latlng).addTo(map);
  map.flyTo(latlng, Math.max(map.getZoom(), 16));
  setStatus(`Loading ${place.label}…`);
  showSkeletons();
  try {
    const result = await loadPlace(place);
    if (request !== latest) return; // a newer pick won
    render(result);
    const failed = Object.keys(result.errors).filter(k => result.errors[k]);
    setStatus(failed.length
      ? `Couldn’t fully load ${failed.join(', ')}. Wait a moment, then pick the place again.`
      : `Showing ${place.label}`, failed.length > 0);
  } catch (e) {
    console.error(e);
    if (request !== latest) return;
    SECTIONS
      .forEach(id => fill(id, [], 'Nothing loaded.'));
    setStatus('Couldn’t load this place. Pick it again to retry.', true);
  }
}

/* ---------- Random Historic Spot ---------- */
const SPOTS = [
  ['Fort Kochi', 9.9682, 76.2422], ['Victoria Memorial, Kolkata', 22.5448, 88.3426],
  ['Gateway of India', 18.922, 72.8347], ['Charminar', 17.3616, 78.4747],
  ['Hawa Mahal', 26.9239, 75.8267], ['Colosseum', 41.8902, 12.4922],
  ['Trafalgar Square', 51.508, -0.1281], ['Gion, Kyoto', 35.0037, 135.775],
  ['Eiffel Tower', 48.8584, 2.2945], ['Times Square', 40.758, -73.9855],
].map(([name, lat, lng]) => ({ name, label: name, lat, lng }));
let lastSpot;
$('random-btn').addEventListener('click', () => {
  const choices = SPOTS.filter(s => s !== lastSpot);
  lastSpot = choices[Math.floor(Math.random() * choices.length)];
  $('search-results').classList.add('hidden');
  select(lastSpot);
});

/* ---------- Search (submit only) ---------- */
$('search-form').addEventListener('submit', async e => {
  e.preventDefault();
  const query = $('search-input').value.trim();
  if (!query) return;
  const list = $('search-results');
  $('search-btn').disabled = true;
  list.classList.add('hidden');
  setStatus('Searching…');
  const { data, error } = await geocode(query);
  $('search-btn').disabled = false;
  if (error) return setStatus('Search failed. Check your connection and try again in a moment.', true);
  if (!data.length) return setStatus('No matches. Add a city or country.', true);
  setStatus('Choose a result.');
  list.replaceChildren(...data.map(place => el('li', {}, el('button', {
    type: 'button', textContent: place.label,
    className: 'w-full text-left py-2 border-t border-white/30 hover:underline',
    onclick: () => { list.classList.add('hidden'); select(place); },
  }))));
  list.classList.remove('hidden');
});
