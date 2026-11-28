// Step 5 of the data pipeline: names, aliases, capitals and populations from Wikidata.
//
//   countries    : the 22 items in scripts/lib/countries.js
//   capitals     : the items in data/capitals.json
//   subdivisions : matched to Wikidata by ISO 3166-2 code (property P300), or by the
//                  Wikidata id the boundary source already carries (OSM / Natural Earth),
//                  or by data/subdivision-overrides.json
//   subdivision capitals : each subdivision's P36 (capital / seat)
//
// Output: scripts/.cache/wikidata_places.json
// Run with:  node scripts/05-wikidata.js

import path from 'node:path';
import { CACHE, cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { sparql, qid, fetchPlaces } from './lib/wikidata.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const capitalsCfg = readJSON('data/capitals.json');
const popOverrides = readJSON('data/population-overrides.json');
const subOverrides = readJSON('data/subdivision-overrides.json');
// Palestine's 1945 sub-districts: English names, Arabic fixes and seat towns come from
// data/palestine-mandate.json. 'capitalCity' is a city id; step 7 fills in its names.
const mandate = readJSON('data/palestine-mandate.json');
for (const sd of mandate.subdistricts) {
  subOverrides[sd.id] = {
    ...subOverrides[sd.id], en: sd.en, ...(sd.ar && { ar: sd.ar }), capitalCity: sd.seat,
    stripArPrefix: mandate.names.stripArPrefix,   // "قضاء عكا" -> "عكا"
    populationMethod: mandate.population.method,  // computed from the cities in step 7
  };
}
const subdivisions = cacheJSON('subdivisions.json').features.filter((f) => f.properties.playable !== false);

// ---------- 1. match every subdivision to a Wikidata item ----------
console.log('Matching subdivisions to Wikidata ...');
const prefixes = ARAB_COUNTRIES.map((c) => c.iso2).join('|');
const isoRows = await sparql(`
  SELECT ?item ?iso ?dissolved WHERE {
    ?item wdt:P300 ?iso.
    FILTER(REGEX(?iso, "^(${prefixes})-"))
    OPTIONAL { ?item wdt:P576 ?dissolved }
  }`);
// ISO code -> item; prefer items that are not dissolved
const byIso = {};
for (const r of isoRows.sort((a, b) => Boolean(a.dissolved) - Boolean(b.dissolved))) {
  byIso[r.iso] ??= qid(r.item);
}

const subQid = {};
const unmatched = [];
for (const f of subdivisions) {
  const { id, wikidata } = f.properties;
  const q = subOverrides[id]?.wikidata || byIso[id] || wikidata;
  if (q) subQid[id] = q;
  else unmatched.push(`${id} (${f.properties.sourceName})`);
}
if (unmatched.length) {
  console.log('  Not matched (add them to data/subdivision-overrides.json):\n    ' + unmatched.join('\n    '));
}
// Two subdivisions must never share one Wikidata item
const seen = {};
for (const [id, q] of Object.entries(subQid)) {
  if (seen[q]) throw new Error(`${id} and ${seen[q]} both matched ${q}`);
  seen[q] = id;
}

// ---------- 2. fetch everything ----------
const countryIds = ARAB_COUNTRIES.map((c) => c.wikidata);
const capitalIds = Object.entries(capitalsCfg).filter(([k]) => !k.startsWith('_')).map(([, v]) => v.wikidata);
const extraIds = Object.values(popOverrides).filter((v) => v.sumOf).flatMap((v) => v.sumOf);

console.log('Fetching countries, capitals and subdivisions ...');
const places = await fetchPlaces([...new Set([...countryIds, ...capitalIds, ...extraIds, ...Object.values(subQid)])]);

// Subdivision capitals (seats)
const seatIds = [...new Set(Object.values(subQid).map((q) => places[q].capital).filter(Boolean))];
console.log(`Fetching ${seatIds.length} subdivision capitals ...`);
const seats = await fetchPlaces(seatIds.filter((q) => !places[q]));
Object.assign(places, seats);

// GeoNames ids (P1566) for every capital and seat, so they link to the city data
const cityIds = [...new Set([...capitalIds, ...seatIds])];
const gnRows = await sparql(`
  SELECT ?item ?gn WHERE { VALUES ?item { ${cityIds.map((q) => 'wd:' + q).join(' ')} } ?item wdt:P1566 ?gn }`);
for (const r of gnRows) places[qid(r.item)].geonames ??= Number(r.gn);

// ---------- 3. assemble ----------
const pick = (p) => p && ({
  wikidata: undefined, ar: p.ar, en: p.en, aliasesAr: p.aliasesAr, aliasesEn: p.aliasesEn,
  population: p.population ?? null, populationYear: p.populationYear ?? null,
  coord: p.coord ?? null, geonames: p.geonames ?? null,
});

const result = { countries: {}, capitals: {}, subdivisions: {} };
const missing = [];

for (const c of ARAB_COUNTRIES) {
  const p = places[c.wikidata];
  const entry = { ...pick(p), wikidata: c.wikidata };
  const ov = popOverrides[c.iso2];
  if (ov?.sumOf) {
    const parts = ov.sumOf.map((q) => places[q]);
    const total = parts.reduce((s, x) => s + (x.population || 0), 0);
    entry.population = Math.round(total / ov.roundTo) * ov.roundTo;
    entry.populationYear = Math.min(...parts.map((x) => x.populationYear));
    entry.populationApprox = true;
    console.log(`  ${c.iso2} population: ${parts.map((x) => `${x.population} (${x.populationYear})`).join(' + ')} ≈ ${entry.population}`);
  }
  if (!entry.population) missing.push(`${c.iso2}: population`);
  result.countries[c.iso2] = entry;

  const cap = capitalsCfg[c.iso2];
  const cp = places[cap.wikidata];
  result.capitals[c.iso2] = {
    ...pick(cp), wikidata: cap.wikidata,
    ...(cap.nameAr && { ar: cap.nameAr }), ...(cap.nameEn && { en: cap.nameEn }),
    alsoAccept: cap.alsoAccept || [],
  };
  if (!cp.population) missing.push(`capital of ${c.iso2}: population`);
  if (!cp.geonames) missing.push(`capital of ${c.iso2}: GeoNames link`);
}

for (const f of subdivisions) {
  const { id } = f.properties;
  const q = subQid[id];
  if (!q) { missing.push(`${id}: no Wikidata item`); continue; }
  const p = places[q];
  const ov = subOverrides[id] || {};
  const seatQ = ov.capital || p.capital;
  const seat = seatQ ? places[seatQ] : null;
  result.subdivisions[id] = {
    ...pick(p), wikidata: q,
    // An overridden name replaces the display name; the old one stays an accepted answer.
    ...(ov.ar && { ar: ov.ar, aliasesAr: [...p.aliasesAr, p.ar].filter(Boolean) }),
    ...(ov.en && { en: ov.en, aliasesEn: [...p.aliasesEn, p.en].filter(Boolean) }),
    ...(ov.population && { population: ov.population, populationYear: ov.populationYear }),
    capital: ov.capitalCity ? { cityId: ov.capitalCity } : seat ? { ...pick(seat), wikidata: seatQ } : null,
  };
  const s = result.subdivisions[id];
  // Drop a leading word such as "قضاء" from the Arabic name; the full name stays an alias.
  if (ov.stripArPrefix && !ov.ar && s.ar?.startsWith(ov.stripArPrefix + ' ')) {
    s.aliasesAr = [...s.aliasesAr, s.ar];
    s.ar = s.ar.slice(ov.stripArPrefix.length + 1).trim();
  }
  if (ov.populationMethod) s.populationMethod = ov.populationMethod;
  if (!s.ar) missing.push(`${id}: Arabic name`);
  if (!s.population && !s.populationMethod) missing.push(`${id}: population`);
  if (!s.capital) missing.push(`${id}: capital`);
  else if (!s.capital.cityId && !s.capital.ar) missing.push(`${id}: capital's Arabic name`);
}

writeJSON(path.join(CACHE, 'wikidata_places.json'), result);
console.log(`\nWrote scripts/.cache/wikidata_places.json`);
console.log(`Still missing (${missing.length}):\n  ` + (missing.join('\n  ') || 'nothing'));
writeJSON(path.join(CACHE, 'wikidata_missing.json'), missing);
