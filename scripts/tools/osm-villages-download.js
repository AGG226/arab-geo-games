// All named villages of one country on OpenStreetMap (ODbL licence), with or without a population.
// Saved in scripts/.cache/osm_villages_<CC>.json.
//
// Run with:  node scripts/tools/osm-villages-download.js SA

import path from 'node:path';
import { writeJSON, CACHE } from '../lib/io.js';

const cc = process.argv[2];
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const query = `[out:json][timeout:200];area["ISO3166-1"="${cc}"][admin_level=2]->.a;nwr["place"="village"]["name"](area.a);out tags center;`;
for (let attempt = 0; ; attempt++) {
  if (attempt === 15) throw new Error('The Overpass servers are busy: run this again later.');
  try {
    const res = await fetch(ENDPOINTS[attempt % ENDPOINTS.length], {
      method: 'POST',
      headers: { 'User-Agent': 'geo-quiz-data-check', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query),
      signal: AbortSignal.timeout(240000),
    });
    const data = await res.json(); // (a busy server answers with HTML, which fails here)
    if (data.remark) throw new Error(data.remark);
    const places = {};
    for (const e of data.elements) {
      const tags = Object.fromEntries(Object.entries(e.tags).filter(([k]) => /^(place|population|population:date|wikidata|int_name|abandoned|disused|(old_|alt_|official_|loc_)?name(:(ar|en|fr))?)$/.test(k)));
      places[e.type[0] + e.id] = { lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, ...tags };
    }
    writeJSON(path.join(CACHE, `osm_villages_${cc}.json`), places);
    console.log(Object.keys(places).length, 'villages');
    break;
  } catch { await new Promise((r) => setTimeout(r, 5000 + 4000 * attempt)); }
}
