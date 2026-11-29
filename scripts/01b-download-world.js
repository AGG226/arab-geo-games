// Downloads for the world cities game: newer subdivision boundaries for the countries where
// Natural Earth is out of date (geoBoundaries, simplified files; about 20 MB in all).
// The list is in data/world-subdivision-sources.json.
//
// Run with:  node scripts/01b-download-world.js   (files already there are skipped)

import fs from 'node:fs';
import path from 'node:path';
import { CACHE, readJSON, writeJSON } from './lib/io.js';

const { countries } = readJSON('data/world-subdivision-sources.json');
for (const [state, { iso3, level }] of Object.entries(countries)) {
  const name = `gbw_${iso3}_${level}`;
  if (fs.existsSync(path.join(CACHE, `${name}.geojson`))) { console.log(`  skip  ${name}`); continue; }
  const meta = await (await fetch(`https://www.geoboundaries.org/api/current/gbOpen/${iso3}/${level}/`)).json();
  const res = await fetch(meta.simplifiedGeometryGeoJSON);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const data = await res.json(); // stops here if it is not valid JSON
  writeJSON(path.join(CACHE, `${name}.geojson`), data);
  writeJSON(path.join(CACHE, `${name}.meta.json`), meta);
  console.log(`  get   ${name} (${state}): ${data.features.length} shapes, ${meta.boundaryYearRepresented}, ${meta.boundaryLicense}`);
}
