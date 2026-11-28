// Step 3 of the data pipeline: build the edited world map of country borders.
//
// Input : Natural Earth 10m admin-0, Saudi Arabia point-of-view edition
//         (it already draws Western Sahara inside Morocco, Somaliland inside Somalia,
//          the Golan inside Syria, Hala'ib inside Egypt, Tiran & Sanafir inside Saudi
//          Arabia, and Palestine as one unit).
// Edits : data/map-edits.json (merges, island swaps, the Abyei hole), then checks.
// Output: scripts/.cache/edited_countries.json (full detail, used by later steps)
//
// Run with:  node scripts/03-borders.js

import fs from 'node:fs';
import path from 'node:path';
import { ms } from './lib/ms.js';
import { CACHE, readShp, unzipOnce } from './lib/io.js';
import { bbox, makeLocator } from './lib/geo.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const edits = JSON.parse(fs.readFileSync('data/map-edits.json', 'utf8'));

// --- 1. Read the shapefiles as GeoJSON (only the code fields; names are not needed) ---
await unzipOnce('ne_10m_admin_0_countries_sau');
await unzipOnce('ne_10m_admin_0_disputed_areas');
const world = await readShp('ne_10m_admin_0_countries_sau', 'ADM0_A3');
const disputed = await readShp('ne_10m_admin_0_disputed_areas', 'BRK_NAME');
console.log(`Read ${world.features.length} countries`);

const byCode = (code) => world.features.filter((f) => f.properties.ADM0_A3 === code);
const polygonsOf = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates);

// --- 2. Merges: relabel the "from" feature with the "into" code (dissolved below) ---
for (const m of edits.merge) {
  const parts = byCode(m.from);
  if (!parts.length) throw new Error(`merge: no feature ${m.from}`);
  for (const f of parts) f.properties.ADM0_A3 = m.into;
  console.log(`  merge   ${m.from} -> ${m.into}  (rule ${m.rule})`);
}

// --- 3. Remove individual polygon parts that fall inside a bounding box ---
for (const r of edits.removeParts) {
  const [x0, y0, x1, y1] = r.bbox;
  let removed = 0;
  for (const f of byCode(r.from)) {
    const kept = polygonsOf(f.geometry).filter((poly) => {
      const b = bbox({ coordinates: poly });
      const inside = b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1;
      if (inside) removed++;
      return !inside;
    });
    f.geometry = { type: 'MultiPolygon', coordinates: kept };
  }
  if (!removed) throw new Error(`removeParts: nothing removed from ${r.from} in ${r.bbox}`);
  console.log(`  remove  ${removed} part(s) from ${r.from}  (rule ${r.rule})`);
}

// --- 4. Add polygons from another file, e.g. the OSM island outlines ---
for (const a of edits.addPolygons) {
  const src = JSON.parse(fs.readFileSync(path.join(CACHE, a.source), 'utf8'));
  for (const f of src.features) {
    world.features.push({ type: 'Feature', properties: { ADM0_A3: a.into }, geometry: f.geometry });
  }
  console.log(`  add     ${src.features.length} polygon(s) to ${a.into}  (rule ${a.rule})`);
}

// --- 5. Give an area from Natural Earth's disputed-areas layer to a country (Abyei) ---
for (const a of edits.addDisputed || []) {
  const [key, value] = Object.entries(a.match)[0];
  const f = disputed.features.find((d) => d.properties[key] === value);
  if (!f) throw new Error(`addDisputed: no disputed area ${value}`);
  world.features.push({ type: 'Feature', properties: { ADM0_A3: a.into }, geometry: f.geometry });
  console.log(`  add     ${value} -> ${a.into}  (rule ${a.rule})`);
}

// --- 6. Dissolve: one feature per code, with no internal lines between merged pieces ---
const { 'out.json': dissolved } = await ms(
  '-i in.json -dissolve2 ADM0_A3 -clean -o out.json format=geojson',
  { 'in.json': world });

// --- 7. Final ids: Arab countries use their 2-letter code (PS for Palestine); others keep
//        Natural Earth's 3-letter code. No country names are stored in this file at all.
const iso3to2 = Object.fromEntries(ARAB_COUNTRIES.map((c) => [c.iso3, c.iso2]));
iso3to2.PSX = 'PS'; // Natural Earth's code for Palestine
for (const f of dissolved.features) {
  const code = f.properties.ADM0_A3;
  f.properties = { id: iso3to2[code] || code, arab: Boolean(iso3to2[code]) };
  f.properties.ne = code; // kept only for the checks below, removed before output
}

// Every Arab country must exist exactly once.
for (const c of ARAB_COUNTRIES) {
  const n = dissolved.features.filter((f) => f.properties.id === c.iso2).length;
  if (n !== 1) throw new Error(`Expected one feature for ${c.iso2}, found ${n}`);
}

// --- 8. Checks: every test point must land in the expected country ---
const locate = makeLocator(dissolved.features);
let failures = 0;
for (const c of edits.checks) {
  const hit = locate(...c.point);
  const got = hit ? hit.properties.ne : '(sea)';
  const ok = got === c.expect;
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} rule ${c.rule}  ${c.name.padEnd(20)} -> ${got}`);
}
if (failures) throw new Error(`${failures} border check(s) failed`);

for (const f of dissolved.features) delete f.properties.ne;
fs.writeFileSync(path.join(CACHE, 'edited_countries.json'), JSON.stringify(dissolved));
console.log(`Wrote scripts/.cache/edited_countries.json (${dissolved.features.length} features)`);
