// Step 2 of the data pipeline: download the few things only OpenStreetMap has
// (ODbL licence, attribution required), via the Overpass API.
//
//   - Algeria's 58 wilayas (geoBoundaries and Natural Earth still have the old 48)
//   - Mauritania's 15 wilayas (others still have Nouakchott as one unit, not three)
//   - Abu Musa and the Greater and Lesser Tunbs (too small for Natural Earth 10m)
//
// Run with:  node scripts/02-download-osm.js
// Results are cached in scripts/.cache/osm_*.geojson, so later runs skip the download.

import fs from 'node:fs';
import path from 'node:path';
import osmtogeojson from 'osmtogeojson';

const CACHE = path.resolve('scripts/.cache');

// Several public Overpass servers; if one is busy we try the next.
const ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

const QUERIES = {
  // admin_level 4 = first-level divisions (wilayas) in both countries
  osm_DZA_ADM1: '[out:json][timeout:300];area["ISO3166-1"="DZ"][admin_level=2]->.a;rel(area.a)["boundary"="administrative"]["admin_level"="4"];out geom;',
  osm_MRT_ADM1: '[out:json][timeout:300];area["ISO3166-1"="MR"][admin_level=2]->.a;rel(area.a)["boundary"="administrative"]["admin_level"="4"];out geom;',
  // The three islands' coastline ways (looked up by their OSM ids)
  osm_GULF_ISLANDS: '[out:json][timeout:60];way(id:468798441,160056026,160056054);out geom;',
};

async function overpass(query) {
  let wait = 5000;
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': 'arab-geo-games-data-pipeline', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(6 * 60 * 1000), // give up on a server after 6 minutes
      });
      const text = await res.text();
      if (res.ok && text.startsWith('{')) return JSON.parse(text);
      console.log(`    ${url} busy (HTTP ${res.status}), retrying in ${wait / 1000}s`);
    } catch (err) {
      console.log(`    ${url} failed (${err.message}), retrying in ${wait / 1000}s`);
    }
    await new Promise((r) => setTimeout(r, wait));
    wait *= 2;
  }
  throw new Error('All Overpass servers failed');
}

// Optional: name specific extracts on the command line, e.g.
//   node scripts/02-download-osm.js osm_GULF_ISLANDS
const only = process.argv.slice(2);

console.log('Downloading OpenStreetMap extracts ...');
for (const [name, query] of Object.entries(QUERIES)) {
  if (only.length && !only.includes(name)) continue;
  const dest = path.join(CACHE, name + '.geojson');
  if (fs.existsSync(dest)) { console.log(`  skip  ${name}`); continue; }
  console.log(`  get   ${name}`);
  const osm = await overpass(query);
  // Convert OSM relations/ways to GeoJSON polygons, keeping only polygon features.
  const gj = osmtogeojson(osm);
  gj.features = gj.features.filter((f) => /Polygon/.test(f.geometry?.type));
  fs.writeFileSync(dest, JSON.stringify(gj));
  console.log(`        ${gj.features.length} polygons`);
}
console.log('Done.');
