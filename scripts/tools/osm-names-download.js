// Arabic names from OpenStreetMap (ODbL licence), for Arab cities whose other sources have none.
// This downloads them; scripts/tools/osm-names-match.js picks the names.
//
// For each such city: every place within 5 km, with its names. Uses the public Overpass
// servers in small batches (about 4 MB in all). Cached in scripts/.cache/osm_places.json, so
// it can be stopped and run again.
//
// Run with:  node scripts/tools/osm-names-download.js      (after 06-cities.js has been run once)

import fs from 'node:fs';
import path from 'node:path';
import { cacheJSON, writeJSON, CACHE } from '../lib/io.js';

const FILE = path.join(CACHE, 'osm_places.json');
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const BATCH = 40;

const isArabic = (s) => /\p{Script=Arabic}/u.test(s || '');
const wanted = cacheJSON('cities.json').filter((c) => !isArabic(c.ar) || /\p{Script=Latin}/u.test(c.ar));
const store = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { done: [], places: {} };
const done = new Set(store.done);
const todo = wanted.filter((c) => !done.has(c.id)).sort((a, b) => (a.country < b.country ? -1 : a.country > b.country ? 1 : a.lat - b.lat));
console.log(`${wanted.length} cities, ${todo.length} to look up`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(query) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const res = await fetch(ENDPOINTS[attempt % ENDPOINTS.length], {
        method: 'POST',
        headers: { 'User-Agent': 'geo-quiz-data-check', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(90000),
      });
      const data = await res.json(); // (a busy server answers with HTML, which fails here)
      if (!data.remark) return data.elements;
    } catch { /* try the next server */ }
    await sleep(4000 + 3000 * attempt);
  }
  throw new Error('The Overpass servers are busy: run this again later (it continues where it stopped).');
}

for (let i = 0; i < todo.length; i += BATCH) {
  const batch = todo.slice(i, i + BATCH);
  const elements = await ask(`[out:json][timeout:120];(${batch.map((c) => `nwr["place"]["name"](around:5000,${c.lat},${c.lon});`).join('')});out tags center;`);
  for (const e of elements) {
    const tags = Object.fromEntries(Object.entries(e.tags).filter(([k]) => /^(place|wikidata|int_name|(old_|alt_|official_|loc_)?name(:(ar|en|fr))?)$/.test(k)));
    store.places[e.type[0] + e.id] = { lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, ...tags };
  }
  store.done.push(...batch.map((c) => c.id));
  writeJSON(FILE, store);
  console.log(`${Math.min(i + BATCH, todo.length)} / ${todo.length}   ${Object.keys(store.places).length} places`);
  await sleep(2500);
}
