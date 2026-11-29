// Runs the whole data pipeline in order.   npm run data
//
// Each step reads what the previous steps left in scripts/.cache/ and the hand-written
// config in data/. Downloads are cached, so only the first run is slow.

import { execFileSync } from 'node:child_process';

const STEPS = [
  '01-download.js',      // Natural Earth, GeoNames, geoBoundaries
  '02-download-osm.js',  // OpenStreetMap extras (Algeria, Mauritania, Gulf islands)
  '03-borders.js',       // apply the map rules -> edited countries
  '03b-palestine-mandate.js', // trace Palestine's 1945 sub-districts from the Commons map
  '04-subdivisions.js',  // subdivisions that tile the edited countries
  '05-wikidata.js',      // names, aliases, capitals, populations
  '06-cities.js',        // cities by point-in-polygon
  '07-output.js',        // simplify and write public/data/
  '07c-subdivision-names.js', // short list for the cities games
  '07b-lakes.js',        // the large lakes
  '08-report.js',        // list everything still missing
];

for (const step of STEPS) {
  console.log(`\n=== ${step} ===`);
  execFileSync(process.execPath, [`scripts/${step}`], { stdio: 'inherit' });
}
