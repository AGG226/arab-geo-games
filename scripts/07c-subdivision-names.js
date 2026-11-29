// Step 7c of the data pipeline: the names of the Arab countries' subdivisions, in one small
// file, for the "state, country" line of the cities games. (The subdivision files of the
// subdivisions game have them too, but with all the borders.)
//
// Run with:  node scripts/07c-subdivision-names.js   (after step 7)

import fs from 'node:fs';
import path from 'node:path';
import { readJSON, writeJSON } from './lib/io.js';

const names = {};
for (const file of fs.readdirSync('public/data/admin1').sort()) {
  const topo = readJSON(path.join('public/data/admin1', file));
  for (const { properties: p } of topo.objects.subdivisions.geometries) if (p.ar) names[p.id] = [p.ar, p.en];
}
writeJSON(path.resolve('public/data/subdivision-names.json'), names);
console.log(`Names of ${Object.keys(names).length} subdivisions`);
