# Time-Capsule Street Explorer

Pick a street or landmark and compare old and recent photos, then read nearby stories, dated mentions and mapped plaques. No API keys, no backend, no build step.

## Quick start
```bash
cd time-capsule
python -m http.server 8000   # open http://localhost:8000
```
An internet connection is required. Don't open `index.html` through `file://`. To publish it, copy the folder to any static host and check the fair-use limits below.

## Who it's for
Students, teachers, travelers, urban planners and developers looking for a starting point for local research. It is not an authoritative historical record.

## Problems it addresses
| Problem | How it is handled |
|---|---|
| History sources are scattered | `api.js` queries Commons, Wikipedia and OpenStreetMap together |
| Nearest photos are mostly modern | `api.js` falls back to an old-date search within 1 km, then a name search |
| Repeat lookups strain free services | `cache.js` keeps successful results for 24 hours |
| Comparing two photos is awkward | `slider.js` overlays them with a draggable divider |

## Features
- Split-image slider: mouse, touch and keyboard (arrows, Shift for bigger steps, Home, End)
- Dropdowns to choose each photo when more than one is available
- "Then" means dated before 1975; "Now" means dated 2005 or later
- Year and era pills on dated Wikipedia sentences
- `tc1:` localStorage cache (24h) with sharing of identical in-flight requests
- 10 Random Historic Spots
- `Location unverified` marks photos matched by name only
- `Commemorates` shows who an OSM tag refers to; it does not mean they lived there

## Project structure
```
time-capsule/
├── index.html
├── css/styles.css
├── js/
│   ├── api.js      # data requests and fallbacks
│   ├── app.js      # map, search, rendering
│   ├── cache.js    # 24h cache
│   └── slider.js   # Then/Now slider
├── README.md
├── LICENSE
├── PRIVACY_POLICY.md
├── TERMS_OF_USE.md
├── SECURITY.md
└── .gitignore
```

## How it works
```mermaid
flowchart TD
  A[Search / map click / random spot] --> B{cache.js: fresh entry?}
  B -- yes --> R[UI render]
  B -- no --> C[api.js]
  C --> P[Commons: nearby, then old-date, then name]
  C --> W[Wikipedia]
  C --> O[Overpass, with mirror]
  P --> S[Store error-free results]
  W --> S
  O --> S
  S --> R
```
Typed searches first go through Nominatim (also cached). The three place lookups run in parallel.

## Usage examples
1. **Search "Fort Kochi":** press Search and choose a result. The map flies there and the panels fill in.
2. **Click the map:** explore an unnamed street. No place name is known, so the name-based photo fallback is skipped.
3. **Random Historic Spot:** loads one of 10 places. If that spot comes up again within 24 hours, its successful lookups come from the cache.

## Case studies (illustrative scenarios, not real deployments)
**Zero-budget history lesson.** A teacher wants students to discuss how a landmark changed. They search for it, compare two photos with the slider and check the linked sources. Where no old photo exists, the class can discuss that gap. The teacher should preview the place beforehand.

**Static portfolio app.** A developer wants to show API integration without running a server. They deploy the folder to a static host. Caching and request sharing cut repeat calls, but do not guarantee staying within rate limits under heavy traffic.

## Data sources and attribution
| Source | Used for | Terms |
|---|---|---|
| [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) | Search | Max 1 request/second, no autocomplete; data ODbL |
| [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) | Landmarks, plaques | Shared public servers; data ODbL |
| [OSM tiles](https://operations.osmfoundation.org/policies/tiles/) | Map | Attribution required; no heavy use |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | Photos | License varies per file |
| [Wikipedia](https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content) | Summaries | CC BY-SA |

Also loaded: Leaflet and its CSS (cdnjs), Tailwind (its CDN) and Google Fonts.

## Limitations
- Photos may show different subjects or camera angles; the slider does not align them.
- Dates, locations, past residents and events are incomplete and may be wrong.
- Coverage of the 10 spots has not been verified against the live services.
- Tested in a headless browser with mocked services, not against live APIs or on a physical phone.
- The Tailwind CDN script is not recommended for production.
