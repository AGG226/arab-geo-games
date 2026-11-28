// Step 4 of the data pipeline: first-level subdivisions that exactly tile the
// edited countries from step 3.
//
// For each of the 22 countries:
//   1. read its subdivisions from the source chosen in data/subdivision-sources.json
//   2. give every unit an id (its ISO 3166-2 code, e.g. "SA-01")
//   3. clip the units to the edited country outline (drops Mayotte, Abyei, etc.)
//   4. fill the gaps: any part of the country not covered by a unit (Western Sahara
//      slivers, coastline differences, the Gulf islands...) is given to the
//      neighbouring unit it touches most, or to a unit named in "assign"
//   5. run the checks (e.g. Laayoune must be in MA-11)
//
// Output: scripts/.cache/subdivisions.json (full detail; simplified in step 7)
// Run with:  node scripts/04-subdivisions.js

import path from 'node:path';
import { ms } from './lib/ms.js';
import { CACHE, cacheJSON, readJSON, writeJSON, readShp, unzipOnce } from './lib/io.js';
import { bbox, makeLocator, pointInGeometry } from './lib/geo.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const config = readJSON('data/subdivision-sources.json');
const countries = cacheJSON('edited_countries.json');

// ---------- reading each source ----------

let neAdmin1 = null; // loaded on first use
async function loadSource(c, cfg) {
  if (cfg.source === 'gb') {
    const gj = cacheJSON(`gb_${c.iso3}_${cfg.level}.geojson`);
    return gj.features
      .filter((f) => !(cfg.exclude || []).includes(f.properties.shapeName))
      .map((f) => unit(f, f.properties.shapeISO, f.properties.shapeName, null));
  }
  if (cfg.source === 'ne') {
    if (!neAdmin1) {
      await unzipOnce('ne_10m_admin_1_states_provinces');
      neAdmin1 = await readShp('ne_10m_admin_1_states_provinces', 'adm0_a3,iso_3166_2,name,wikidataid');
    }
    return neAdmin1.features
      .filter((f) => f.properties.adm0_a3 === c.iso3)
      .map((f) => unit(f, f.properties.iso_3166_2, f.properties.name, f.properties.wikidataid || null));
  }
  if (cfg.source === 'osm') {
    const gj = cacheJSON(cfg.file);
    return gj.features
      .filter((f) => String(f.properties['ISO3166-2'] || '').startsWith(c.iso2 + '-'))
      .map((f) => unit(f, f.properties['ISO3166-2'], f.properties['name:en'] || f.properties.name, f.properties.wikidata || null));
  }
  if (cfg.source === 'file') {
    // A boundary file made by an earlier step (Palestine's 1945 sub-districts, step 3b)
    return cacheJSON(cfg.file).features.map((f) => unit(f, f.properties.id, f.properties.sourceName, f.properties.wikidata || null));
  }
  throw new Error(`Unknown source ${cfg.source}`);
}

/** Normalise one source feature to { id, sourceName, wikidata } + geometry. */
function unit(f, code, sourceName, wikidata) {
  const id = String(code || '')
    .replace(/\*$/, '')        // geoBoundaries marks a few codes with a trailing *
    .replace('_', '-')         // ...and has one "PS_JEN"
    .replace(/^SYR-/, 'SY-');  // ...and uses SYR- instead of SY- for Syria
  return { type: 'Feature', properties: { id, sourceName, wikidata }, geometry: f.geometry };
}

// ---------- small geometry helpers ----------

const EARTH_RADIUS_KM = 6371;
/**
 * Area in km² of a Polygon/MultiPolygon on the sphere (holes subtract).
 * Uses the standard "spherical trapezoid" sum, accurate enough for big countries.
 */
function areaKm2(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  const rad = Math.PI / 180;
  let total = 0;
  for (const poly of polys) {
    poly.forEach((ring, i) => {
      let a = 0;
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
        a += (ring[k][0] - ring[j][0]) * rad * (2 + Math.sin(ring[j][1] * rad) + Math.sin(ring[k][1] * rad));
      }
      const km2 = Math.abs(a * EARTH_RADIUS_KM * EARTH_RADIUS_KM / 2);
      total += i === 0 ? km2 : -km2;
    });
  }
  return total;
}

/**
 * Index every vertex of the units in a grid, so we can quickly ask
 * "which unit has a vertex closest to this point?"
 */
function makeVertexIndex(units, cell = 0.05) {
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  for (const u of units) {
    const walk = (c) => {
      if (typeof c[0] === 'number') {
        const k = key(c[0], c[1]);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push([c[0], c[1], u.properties.id]);
      } else c.forEach(walk);
    };
    walk(u.geometry.coordinates);
  }
  return function nearestId(x, y) {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let r = 1; r <= 40; r++) { // search outwards, ring by ring, up to ~2 degrees
      let best = null;
      let bestD = Infinity;
      for (let i = cx - r; i <= cx + r; i++) {
        for (let j = cy - r; j <= cy + r; j++) {
          for (const [vx, vy, id] of grid.get(`${i},${j}`) || []) {
            const d = (vx - x) ** 2 + (vy - y) ** 2;
            if (d < bestD) { bestD = d; best = id; }
          }
        }
      }
      if (best) return best;
    }
    return null;
  };
}

/** A point that is inside a polygon (tries the ring centre first, then vertices' midpoints). */
function interiorPoint(geom) {
  const poly = geom.type === 'Polygon' ? geom.coordinates : geom.coordinates[0];
  const ring = poly[0];
  const b = bbox({ coordinates: ring });
  const candidates = [[(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]];
  for (let i = 0; i + 2 < ring.length; i++) {
    candidates.push([(ring[i][0] + ring[i + 2][0]) / 2, (ring[i][1] + ring[i + 2][1]) / 2]);
  }
  return candidates.find((p) => pointInGeometry(p, geom)) || ring[0];
}

// ---------- main ----------

const output = [];
const report = [];

for (const c of ARAB_COUNTRIES) {
  const cfg = { ...config.default, ...(config.countries[c.iso2] || {}) };
  const country = countries.features.find((f) => f.properties.id === c.iso2);
  let units = await loadSource(c, cfg);

  // Recode wrong source codes, and merge units back into a parent (Algeria)
  for (const u of units) {
    if (cfg.codeFor?.[u.properties.sourceName]) u.properties.id = cfg.codeFor[u.properties.sourceName];
    if (cfg.recode?.[u.properties.id]) u.properties.id = cfg.recode[u.properties.id];
    if (cfg.mergeInto?.[u.properties.id]) u.properties.id = cfg.mergeInto[u.properties.id];
  }
  const missingId = units.filter((u) => !/^[A-Z]{2}-[A-Z0-9]+$/.test(u.properties.id));
  if (missingId.length) throw new Error(`${c.iso2}: units without a code: ${missingId.map((u) => u.properties.sourceName)}`);

  // Dissolve by id (joins merged units), clip to the country, and compute the gaps.
  const countryFC = { type: 'FeatureCollection', features: [country] };
  const unitsFC = { type: 'FeatureCollection', features: units };
  const out = await ms(
    '-i units.json country.json combine-files ' +
    '-dissolve2 id copy-fields=sourceName,wikidata target=units ' +
    '-clean target=units ' +              // removes overlaps between neighbouring units
    '-clip country target=units ' +
    '-erase units target=country + name=gaps ' +
    '-explode target=gaps ' +
    '-o units.json target=units format=geojson ' +
    '-o gaps.json target=gaps format=geojson',
    { 'units.json': unitsFC, 'country.json': countryFC });
  units = out['units.json'].features;
  const gaps = (out['gaps.json']?.features || []).filter((g) => g.geometry); // no file = no gaps

  // Assign each gap piece to a unit.
  const nearestId = makeVertexIndex(units);
  const pieces = [];
  let restKm2 = 0;
  for (const g of gaps) {
    const km2 = areaKm2(g.geometry);
    // 1) an explicit assignment from the config (Gulf islands)?
    const forced = config.assign.find((a) => a.country === c.iso2 && pointInGeometry(a.point, g.geometry));
    let id;
    if (forced) id = forced.to;
    // 2) Palestine: large pieces outside the governorates become the "rest" area
    else if (cfg.rest && km2 >= cfg.rest.minAreaKm2) { id = cfg.rest.id; restKm2 += km2; }
    // 3) otherwise: majority vote of the nearest unit to each vertex of the gap
    else {
      const votes = {};
      const ring = (g.geometry.type === 'Polygon' ? g.geometry.coordinates : g.geometry.coordinates[0])[0];
      const step = Math.max(1, Math.floor(ring.length / 50)); // sample up to ~50 vertices
      for (let i = 0; i < ring.length; i += step) {
        const v = nearestId(ring[i][0], ring[i][1]);
        if (v) votes[v] = (votes[v] || 0) + 1;
      }
      const centre = interiorPoint(g.geometry);
      const v = nearestId(centre[0], centre[1]);
      if (v) votes[v] = (votes[v] || 0) + 1;
      id = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0];
    }
    if (!id) throw new Error(`${c.iso2}: could not assign a gap of ${km2.toFixed(1)} km²`);
    if (km2 > 20) report.push(`${c.iso2}: gap of ${Math.round(km2)} km² -> ${id}`);
    pieces.push({ type: 'Feature', properties: { id }, geometry: g.geometry });
  }

  // Merge the gap pieces into their units (dissolve again by id).
  const merged = await ms(
    '-i in.json -dissolve2 id copy-fields=sourceName,wikidata -o out.json format=geojson',
    { 'in.json': { type: 'FeatureCollection', features: [...units, ...pieces] } });
  const final = merged['out.json'].features;
  for (const f of final) {
    f.properties.country = c.iso2;
    if (cfg.rest && f.properties.id === cfg.rest.id) f.properties.playable = false;
  }

  const countryKm2 = areaKm2(country.geometry);
  const unitsKm2 = final.reduce((s, f) => s + areaKm2(f.geometry), 0);
  const playable = final.filter((f) => f.properties.playable !== false).length;
  console.log(`  ${c.iso2}  ${String(playable).padStart(3)} units  (${cfg.source}${cfg.level ? ' ' + cfg.level : ''})` +
    `  coverage ${(100 * unitsKm2 / countryKm2).toFixed(2)}%  ${gaps.length} gap pieces filled` +
    (restKm2 ? `, rest-of-country area ${Math.round(restKm2)} km²` : ''));
  output.push(...final);
}

// ---------- checks ----------
const locate = makeLocator(output);
let failures = 0;
for (const chk of config.checks) {
  const got = locate(...chk.point)?.properties.id || '(none)';
  const ok = got === chk.expect;
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${chk.name.padEnd(16)} -> ${got}`);
}
const ids = output.map((f) => f.properties.id);
const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dupes.length) throw new Error(`Duplicate subdivision ids: ${dupes}`);
if (failures) throw new Error(`${failures} subdivision check(s) failed`);

console.log('\nLarger gaps that were filled (worth a look in the preview):\n  ' + report.join('\n  '));
writeJSON(path.join(CACHE, 'subdivisions.json'), { type: 'FeatureCollection', features: output });
console.log(`\nWrote scripts/.cache/subdivisions.json (${output.length} units)`);
