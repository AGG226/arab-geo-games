// Step 10 (optional): subdivision lines for the world cities game, outside the Arab world.
// (The Arab countries use the same subdivision files as the subdivisions game.)
//
// Writes public/data/world/subdivisions.topo.json: one set of lines per state, only those
// INSIDE the state; the national borders are already on the map.
//
// Run by 09-world.js at its end, or on its own:  node scripts/10-world-subdivisions.js

import path from 'node:path';
import { mesh } from 'topojson-client';
import { readJSON, readShp, unzipOnce, writeJSON } from './lib/io.js';
import { ms } from './lib/ms.js';
import { sparql } from './lib/wikidata.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const rules = readJSON('data/world-rules.json');
const { _comment, ...underState } = rules.underState;
const { mapShapes, subdivisionShapes, subdivisionGroups } = rules;
const arab = new Set(ARAB_COUNTRIES.map((c) => c.iso2));
const a3 = {};
for (const r of await sparql('SELECT ?a2 ?a3 WHERE { ?item wdt:P297 ?a2; wdt:P298 ?a3 }')) a3[r.a3] = r.a2;

/** The state a Natural Earth subdivision belongs to on our map (null = leave it out). */
function stateOf(p) {
  if (p.iso_3166_2 in subdivisionShapes) return subdivisionShapes[p.iso_3166_2];
  const code = p.adm0_a3 in subdivisionShapes ? subdivisionShapes[p.adm0_a3]
    : p.adm0_a3 in mapShapes ? mapShapes[p.adm0_a3] : a3[p.adm0_a3];
  if (code === undefined) throw new Error(`No state for ${p.adm0_a3} (${p.name})`);
  return code && (underState[code] || code);
}

await unzipOnce('ne_10m_admin_1_states_provinces');
const raw = await readShp('ne_10m_admin_1_states_provinces', 'adm0_a3,iso_3166_2,adm1_code,name,region,geonunit');
const features = [];
for (const f of raw.features) {
  const p = f.properties;
  const state = stateOf(p);
  if (!state || arab.has(state) || !f.geometry) continue;
  const groupField = subdivisionGroups[p.adm0_a3];
  features.push({
    type: 'Feature',
    properties: { state, unit: `${state}|${(groupField && p[groupField]) || p.adm1_code}` },
    geometry: f.geometry,
  });
}
console.log(`${features.length} subdivisions read`);

// Join the units, then take the lines shared by two units of the same state
const { 'out.json': units } = await ms('-i in.json -dissolve2 unit copy-fields=state -o out.json format=topojson quantization=1000000',
  { 'in.json': { type: 'FeatureCollection', features } });
const all = Object.values(units.objects)[0].geometries;
const out = [];
for (const state of [...new Set(all.map((g) => g.properties.state))].sort()) {
  const geometries = all.filter((g) => g.properties.state === state);
  const geometry = mesh(units, { type: 'GeometryCollection', geometries }, (a, b) => a !== b);
  if (geometry.coordinates.length) out.push({ type: 'Feature', properties: { id: state }, geometry });
}
const { 'out.json': topo } = await ms('-i in.json -simplify interval=1000 -o out.json format=topojson quantization=100000',
  { 'in.json': { type: 'FeatureCollection', features: out } });
topo.objects = { lines: Object.values(topo.objects)[0] };
writeJSON(path.resolve('public/data/world/subdivisions.topo.json'), topo);
console.log(`Lines for ${out.length} states: ${(JSON.stringify(topo).length / 1e6).toFixed(2)} MB`);
