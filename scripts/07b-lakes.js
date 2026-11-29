// Step 7b of the data pipeline: the large lakes drawn on every globe.
//
// Takes Natural Earth's lakes above the size in data/lakes.json, together with the bays
// Natural Earth stores separately (Georgian Bay belongs to Lake Huron), and writes
// public/data/lakes.topo.json.
//
// Run with:  node scripts/07b-lakes.js

import path from 'node:path';
import { createRequire } from 'node:module';
import { readJSON, readShp, unzipOnce, writeJSON } from './lib/io.js';
import { ms } from './lib/ms.js';
import { bbox, fixWindingForD3 } from './lib/geo.js';

const { geoArea } = createRequire(import.meta.url)('d3-geo');
const rules = readJSON('data/lakes.json');
const leaveOut = new Set(rules.leaveOut.names);

await unzipOnce('ne_10m_lakes');
const all = (await readShp('ne_10m_lakes', 'name')).features.filter((f) => f.geometry).map((f) => fixWindingForD3(f));
for (const name of leaveOut) {
  if (!all.some((f) => f.properties.name === name)) throw new Error(`data/lakes.json: no lake called "${name}"`);
}
const km2 = (f) => geoArea(f) * 6371 ** 2;
const corners = (f) => {
  const out = new Set();
  const walk = (c) => { if (typeof c[0] === 'number') out.add(c.join()); else c.forEach(walk); };
  walk(f.geometry.coordinates);
  return out;
};

// The large lakes, then everything that shares a stretch of shore with one (bays, channels)
const chosen = new Set(all.filter((f) => km2(f) >= rules.minimumKm2 && !leaveOut.has(f.properties.name)));
const points = new Map(all.map((f) => [f, corners(f)]));
const overlap = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const boxes = new Map(all.map((f) => [f, bbox(f.geometry)]));
const parts = [];
for (let grew = true; grew;) {
  grew = false;
  for (const f of all) {
    if (chosen.has(f) || leaveOut.has(f.properties.name)) continue;
    const touches = [...chosen].some((lake) => overlap(boxes.get(f), boxes.get(lake))
      && [...points.get(f)].filter((p) => points.get(lake).has(p)).length >= 2);
    if (touches) { chosen.add(f); parts.push(f.properties.name); grew = true; }
  }
}
console.log(`${chosen.size - parts.length} large lakes, plus connected parts: ${parts.filter(Boolean).join(', ')}`);

const { 'out.json': simple } = await ms(
  '-i in.json -dissolve2 -explode -simplify interval=600 keep-shapes -o out.json format=geojson',
  { 'in.json': { type: 'FeatureCollection', features: [...chosen] } });
const features = (simple.features || simple.geometries.map((geometry) => ({ type: 'Feature', geometry })))
  .map((f) => fixWindingForD3({ type: 'Feature', properties: {}, geometry: f.geometry }));
const { 'out.json': topo } = await ms('-i in.json -o out.json format=topojson quantization=100000',
  { 'in.json': { type: 'FeatureCollection', features } });
topo.objects = { lakes: Object.values(topo.objects)[0] };
writeJSON(path.resolve('public/data/lakes.topo.json'), topo);
console.log(`public/data/lakes.topo.json: ${features.length} shapes, ${Math.round(JSON.stringify(topo).length / 1024)} KB`);
