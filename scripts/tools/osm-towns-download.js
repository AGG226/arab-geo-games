// Cities and towns on OpenStreetMap (ODbL licence) in the Arab world, and villages with a
// recorded population. scripts/tools/osm-towns-compare.js then lists the ones the game doesn't have.
// Uses the public Overpass servers, one country at a time. Cached in scripts/.cache/osm_towns.json,
// so it can be stopped and run again.
//
// Run with:  node scripts/tools/osm-towns-download.js

import fs from 'node:fs';
import path from 'node:path';
import { writeJSON, CACHE } from '../lib/io.js';

const FILE = path.join(CACHE, 'osm_towns.json');
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
// Boxes (south, west, north, east) where the map differs from OpenStreetMap's borders; the rest by country code
const PLACES = {
  ...Object.fromEntries('AE BH DJ EG IQ JO KM KW LB LY MR OM QA SA SD SO SY TN YE DZ MA'.split(' ').map((c) => [c, `area["ISO3166-1"="${c}"][admin_level=2]->.a;`])),
  EH: '(20.7,-17.2,27.7,-8.6)', PS: '(29.4,34.1,33.5,35.95)', ABYEI: '(9.2,27.8,10.2,29.1)', HALAIB: '(21.9,33.5,23.2,37.0)',
};
const store = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { done: [], places: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(query) {
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      const res = await fetch(ENDPOINTS[attempt % ENDPOINTS.length], {
        method: 'POST',
        headers: { 'User-Agent': 'geo-quiz-data-check', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(240000),
      });
      const data = await res.json(); // (a busy server answers with HTML, which fails here)
      if (!data.remark) return data.elements;
    } catch { /* try the next server */ }
    await sleep(5000 + 4000 * attempt);
  }
  throw new Error('The Overpass servers are busy: run this again later (it continues where it stopped).');
}

for (const [id, where] of Object.entries(PLACES)) {
  if (store.done.includes(id)) continue;
  const box = where.startsWith('(');
  const at = box ? where : '(area.a)';
  const elements = await ask(`[out:json][timeout:200];${box ? '' : where}(nwr["place"~"^(city|town)$"]["name"]${at};nwr["place"="village"]["name"]["population"]${at};);out tags center;`);
  for (const e of elements) {
    const tags = Object.fromEntries(Object.entries(e.tags).filter(([k]) => /^(place|population|population:date|wikidata|int_name|abandoned|disused|(old_|alt_|official_|loc_)?name(:(ar|en|fr))?)$/.test(k)));
    store.places[e.type[0] + e.id] = { lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, ...tags };
  }
  store.done.push(id);
  writeJSON(FILE, store);
  console.log(id, elements.length, 'total', Object.keys(store.places).length);
  await sleep(3000);
}
