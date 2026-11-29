// Step 1 of the data pipeline: download every raw source file into scripts/.cache/.
//
// Run with:  node scripts/01-download.js
//
// Files that are already downloaded are skipped, so it is safe to run again.
// Nothing in scripts/.cache is deployed: it is raw input only (and git-ignored).

import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { ARAB_ISO3 } from './lib/countries.js';

const CACHE = path.resolve('scripts/.cache');
fs.mkdirSync(CACHE, { recursive: true });

const NE = 'https://naciscdn.org/naturalearth/10m/cultural';

// Every remote file we need: [local file name, URL]
const FILES = [
  // Natural Earth admin-0, "point of view" edition for Saudi Arabia (public domain)
  ['ne_10m_admin_0_countries_sau.zip', `${NE}/ne_10m_admin_0_countries_sau.zip`],
  // Natural Earth disputed areas (used to find small areas such as Hala'ib, Bir Tawil, Abu Musa)
  ['ne_10m_admin_0_disputed_areas.zip', `${NE}/ne_10m_admin_0_disputed_areas.zip`],
  // Natural Earth admin-1 (states/provinces), used as an alternative to geoBoundaries
  ['ne_10m_admin_1_states_provinces.zip', `${NE}/ne_10m_admin_1_states_provinces.zip`],
  // Natural Earth lakes (public domain)
  ['ne_10m_lakes.zip', 'https://naciscdn.org/naturalearth/10m/physical/ne_10m_lakes.zip'],
  // GeoNames (CC BY 4.0): populated places with population >= 500, and all alternate names
  ['cities500.zip', 'https://download.geonames.org/export/dump/cities500.zip'],
  ['alternateNamesV2.zip', 'https://download.geonames.org/export/dump/alternateNamesV2.zip'],
];

async function download(name, url) {
  const dest = path.join(CACHE, name);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log(`  skip  ${name} (already downloaded)`);
    return;
  }
  console.log(`  get   ${name}`);
  const res = await fetch(url, { headers: { 'User-Agent': 'arab-geo-games-data-pipeline' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const tmp = dest + '.part';
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, dest);
}

// geoBoundaries: their API tells us where the current ADM1 file for each country lives.
async function downloadGeoBoundaries(iso3, level) {
  const name = `gb_${iso3}_${level}.geojson`;
  const metaName = `gb_${iso3}_${level}.meta.json`;
  if (fs.existsSync(path.join(CACHE, name))) {
    console.log(`  skip  ${name} (already downloaded)`);
    return;
  }
  const api = `https://www.geoboundaries.org/api/current/gbOpen/${iso3}/${level}/`;
  const res = await fetch(api);
  if (!res.ok) {
    console.log(`  none  geoBoundaries ${iso3} ${level} (HTTP ${res.status})`);
    return;
  }
  const meta = await res.json();
  fs.writeFileSync(path.join(CACHE, metaName), JSON.stringify(meta, null, 2));
  await download(name, meta.gjDownloadURL);
}

console.log('Downloading raw data into scripts/.cache ...');
for (const [name, url] of FILES) await download(name, url);
for (const iso3 of ARAB_ISO3) await downloadGeoBoundaries(iso3, 'ADM1');
// Palestine's 16 governorates are level ADM2 in geoBoundaries (ADM1 is just West Bank / Gaza).
await downloadGeoBoundaries('PSE', 'ADM2');
console.log('Done.');
