// Step 9 (optional): the map and cities of the WORLD cities game.
//
//   - Arab world: exactly the same borders and cities as the Arab games (copied, not rebuilt)
//   - everywhere else: the United Nations' position (data/world-rules.json)
//   - cities: GeoNames cities500 (about 500 people and up), Arabic names from GeoNames and Wikidata
//
// Needs the cache of steps 1-7, and once: node scripts/01b-download-world.js. Writes public/data/world/:
//   map.topo.json       every UN state's outline (territories joined to their state)
//   states.json         names of the states and of their territories
//   subdivisions.topo.json   subdivision lines (step 10)
//   cities/<CC>.json    one state's cities (the Arab ones stay in public/data/cities/)
//
// Run with:  node scripts/09-world.js   (first run: about 15 minutes, for the Wikidata names)

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { CACHE, cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { ms } from './lib/ms.js';
import { fixWindingForD3, makeLocator } from './lib/geo.js';
import { sparql, qid, chunks } from './lib/wikidata.js';
import { cleanAliasList } from './lib/aliases.js';
import { ARAB_COUNTRIES } from './lib/countries.js';
import { normalize } from '../src/game/normalize.js';

const OUT = path.resolve('public/data/world');
fs.rmSync(OUT, { recursive: true, force: true });

const rules = readJSON('data/world-rules.json');
const cityRules = readJSON('data/city-rules.json');
const arabIds = new Set(ARAB_COUNTRIES.map((c) => c.iso2));
const { _comment, ...underState } = rules.underState;
const stateOf = (code) => underState[code] || code;
const skip = new Set([...arabIds, ...rules.skipCodes.list]);
const banned = /(?<!d)israel|إسرائيل|اسرائيل|ישראל/i; // same rule as the Arab games ("Disraeli" in Canada is fine)
const isLatin = (s) => /^[\p{Script=Latin}\d\s'’‘`.,()\-]+$/u.test(s);
const isArabic = (s) => /\p{Script=Arabic}/u.test(s) && !/[\p{Script=Latin}\p{Script=Hebrew}]/u.test(s);

async function* zipLines(zipName, entry) {
  const child = spawn('unzip', ['-p', path.join(CACHE, zipName), entry]);
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

// ---------- 1. cities ----------
console.log('Reading cities500 ...');
const arabCityIds = new Set(cacheJSON('cities.json').map((c) => c.id));
const cities = new Map(); // geonames id -> city
for await (const line of zipLines('cities500.zip', 'cities500.txt')) {
  const c = line.split('\t');
  if (!c[8] || skip.has(c[8]) || arabCityIds.has('c' + c[0]) || cityRules.excludeFeatureCodes[c[7]]) continue;
  cities.set(c[0], {
    id: c[0], code: c[8], name: c[1], ascii: c[2], feature: c[7], lat: Number(c[4]), lon: Number(c[5]),
    pop: Number(c[14]) || 0, ar: [], latin: [], arPreferred: null, enPreferred: null, wikidata: null,
  });
}
console.log(`  ${cities.size} places outside the Arab world`);

console.log('Reading alternateNamesV2 (this takes a while) ...');
const arabicLangs = new Set(cityRules.nameLanguages.arabic);
const latinLangs = new Set(rules.latinNameLanguages);
for await (const line of zipLines('alternateNamesV2.zip', 'alternateNamesV2.txt')) {
  const tab = line.indexOf('\t');
  const city = cities.get(line.slice(tab + 1, line.indexOf('\t', tab + 1)));
  if (!city) continue;
  const [, , lang, name, preferred, , colloquial, historic] = line.split('\t');
  if (lang === 'wkdt') { city.wikidata ??= name; continue; }
  if (colloquial === '1' || historic === '1' || banned.test(name)) continue;
  if (arabicLangs.has(lang) && isArabic(name)) {
    city.ar.push(name);
    if (lang === 'ar' && (preferred === '1' || !city.arPreferred)) city.arPreferred = name;
  } else if (latinLangs.has(lang) && isLatin(name)) {
    city.latin.push(name);
    if (lang === 'en' && (preferred === '1' || !city.enPreferred)) city.enPreferred = name;
  }
}

// Arabic names from Wikidata
const ids = [...new Set([...cities.values()].map((c) => c.wikidata).filter((q) => /^Q\d+$/.test(q || '')))].sort();
console.log(`Fetching Arabic names for ${ids.length} places from Wikidata ...`);
const arLabels = new Map();
const batches = chunks(ids, 600);
for (const [i, batch] of batches.entries()) {
  const rows = await sparql(`
    SELECT ?item ?label WHERE { VALUES ?item { ${batch.map((q) => 'wd:' + q).join(' ')} } ?item rdfs:label ?label. FILTER(LANG(?label) = "ar") }`);
  for (const r of rows) arLabels.set(qid(r.item), r.label);
  if (i % 20 === 19) console.log(`  ${i + 1}/${batches.length}`);
}

// ... and by GeoNames number, for the places GeoNames does not link to Wikidata itself
const byNumber = new Map();
const missing = [...cities.values()].filter((c) => !c.arPreferred && !c.ar.length && !arLabels.has(c.wikidata)).map((c) => c.id).sort();
console.log(`Looking up ${missing.length} more by GeoNames number ...`);
const numberBatches = chunks(missing, 1000);
for (const [i, batch] of numberBatches.entries()) {
  const rows = await sparql(`
    SELECT ?id ?label WHERE { VALUES ?id { ${batch.map((n) => `"${n}"`).join(' ')} } ?item wdt:P1566 ?id; rdfs:label ?label. FILTER(LANG(?label) = "ar") }`);
  for (const r of rows) byNumber.set(r.id, r.label);
  if (i % 20 === 19) console.log(`  ${i + 1}/${numberBatches.length}`);
}

// ---------- 2. states and territories ----------
const codes = new Set([...cities.values()].map((c) => c.code));
const stateIds = [...new Set([...[...codes].map(stateOf), ...arabIds])].sort();
const regionAr = new Intl.DisplayNames(['ar'], { type: 'region' });
const regionEn = new Intl.DisplayNames(['en'], { type: 'region' });
const wdNames = {};
for (const r of await sparql(`
  SELECT ?code ?name WHERE { ?item wdt:P297 ?code. FILTER NOT EXISTS { ?item wdt:P576 ?end }
    { ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name } FILTER(LANG(?name) IN ("ar", "en")) }`)) {
  (wdNames[r.code] ||= []).push(r.name);
}
const tidy = (s) => s.replace(/ SAR China$/, '').replace(/ (الصينية|\(منطقة إدارية خاصة\)).*$/, '').replace(/^.*?\((.*)\)$/, (m) => m);
const namesOf = (code) => [...new Set([tidy(regionAr.of(code)), tidy(regionEn.of(code)),
  ...(rules.qualifiers[code] || []), ...cleanAliasList(wdNames[code] || [])])].filter((n) => !banned.test(n));
const arabCountries = new Map(readJSON('public/data/countries.json').map((c) => [c.id, c]));
const capitals = {};
for (const c of cities.values()) if (c.feature === 'PPLC' && !underState[c.code]) capitals[c.code] = 'c' + c.id;

const states = stateIds.map((id) => {
  if (arabIds.has(id)) {
    const c = arabCountries.get(id);
    return { id, arab: 1, ar: c.ar, en: c.en, names: [...c.aliasesAr, ...c.aliasesEn], capital: c.capital.id };
  }
  const [ar, en] = (rules.displayNames[id] || [regionAr.of(id), regionEn.of(id)]).map((n) => n.replace(' & ', ' and '));
  const territories = Object.keys(underState).filter((t) => underState[t] === id && codes.has(t)).map((t) => ({ id: t, names: namesOf(t) }));
  return { id, ar, en, names: namesOf(id).filter((n) => n !== ar && n !== en), capital: capitals[id] || null, ...(territories.length && { territories }) };
});

// ---------- 3. write cities ----------
// Rows are short arrays: [number, Arabic name or 0, Latin name, lon, lat, population, other accepted names, territory]
// Only names with a different comparison key are kept, so files stay small.
const roundPop = (n) => (n ? Number(n.toPrecision(3)) : 0);
const clean = (s) => s && s.replace(/\s*[(（].*$/, '').split(/[,،]/)[0].trim();
const byState = new Map(stateIds.map((id) => [id, []]));
const report = { total: 0, arabic: 0, leftOut: [], perState: {} };
for (const c of cities.values()) {
  const label = arLabels.get(c.wikidata) || byNumber.get(c.id);
  const ar = [label && isArabic(label) && !banned.test(label) && clean(label), c.arPreferred, ...c.ar].filter(Boolean);
  const en = clean(c.enPreferred) || clean(c.name) || c.name;
  if (banned.test(c.name) || banned.test(en)) { report.leftOut.push(`${c.name} (${c.code})`); continue; }
  const arName = ar.length ? clean(ar[0]) : null;
  const seen = new Set([normalize(en), ...(arName ? [normalize(arName)] : [])]);
  const others = [];
  for (const n of cleanAliasList([clean(c.name), clean(c.ascii), ...ar, ...c.latin])) {
    const key = normalize(n);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    others.push(n);
  }
  const row = [Number(c.id), arName || 0, en, Math.round(c.lon * 1e3) / 1e3, Math.round(c.lat * 1e3) / 1e3, roundPop(c.pop), others];
  if (underState[c.code]) row.push(c.code);
  else if (!others.length) row.pop();
  byState.get(stateOf(c.code)).push(row);
  report.total++;
  if (arName) report.arabic++;
}
for (const [id, rows] of byState) {
  if (arabIds.has(id)) continue;
  rows.sort((a, b) => b[5] - a[5]);
  report.perState[id] = rows.length;
  writeJSON(path.join(OUT, 'cities', `${id}.json`), rows);
}
writeJSON(path.join(OUT, 'states.json'), states);
console.log(`${report.total} cities in ${stateIds.length - arabIds.size} states (+ the 22 Arab countries); Arabic name: ${report.arabic}`);
console.log('Left out because of their name:', report.leftOut);

// ---------- 4. map ----------
console.log('Building the map ...');
const raw = cacheJSON('edited_countries.json').features;
const a3 = {};
for (const r of await sparql('SELECT ?a2 ?a3 WHERE { ?item wdt:P297 ?a2; wdt:P298 ?a3 }')) a3[r.a3] = r.a2;
const unmatched = [];
const shapes = raw.flatMap((f) => {
  const nid = f.properties.id;
  if (nid === 'ATA') return [{ ...f, properties: { id: 'AQ' } }];
  let code = f.properties.arab ? nid : nid in rules.mapShapes ? rules.mapShapes[nid] : a3[nid];
  if (!code) { if (code !== null) unmatched.push(nid); return []; }
  code = stateOf(code);
  return [{ type: 'Feature', properties: { id: code, ...(f.properties.arab && { arab: 1 }) }, geometry: f.geometry }];
});
if (unmatched.length) throw new Error('Map shapes without a state: ' + unmatched.join(', '));
const arabShapes = new Set(shapes.filter((f) => f.properties.arab).map((f) => f.properties.id));
const { 'out.json': dissolved } = await ms('-i in.json -dissolve2 id -o out.json format=geojson',
  { 'in.json': { type: 'FeatureCollection', features: shapes } });
for (const f of dissolved.features) f.properties.arab = arabShapes.has(f.properties.id);

// UN positions: the build stops if one of these points is in the wrong state
const locate = makeLocator(dissolved.features);
for (const [name, lon, lat, expect] of [
  ['Simferopol', 34.1, 44.95, 'UA'], ['Donetsk', 37.8, 48.0, 'UA'], ['Sukhumi', 41.01, 43.0, 'GE'], ['Tskhinvali', 43.96, 42.22, 'GE'],
  ['Khankendi', 46.75, 39.82, 'AZ'], ['Tiraspol', 29.6, 46.84, 'MD'], ['Famagusta', 33.9, 35.15, 'CY'], ['Pristina', 21.16, 42.66, 'XK'], ['Belgrade', 20.46, 44.81, 'RS'],
  ['Taipei', 121.5, 25.04, 'CN'], ['Hong Kong', 114.15, 22.35, 'CN'], ['San Juan', -66.1, 18.4, 'US'], ['central Greenland', -42, 72, 'DK'],
  ['Cayenne', -52.3, 4.9, 'FR'], ['Lethem', -59.8, 3.38, 'GY'], ['Diego Garcia', 72.42, -7.31, 'MU'], ['Mamoudzou', 45.15, -12.82, 'FR'],
  ['Laayoune', -13.2, 27.15, 'MA'], ['Haifa', 34.99, 32.8, 'PS'], ['Majdal Shams', 35.77, 33.27, 'SY'], ['Hargeisa', 44.06, 9.56, 'SO'],
]) {
  const got = locate(lon, lat)?.properties.id;
  if (got !== expect) throw new Error(`Map check: ${name} is in ${got}, expected ${expect}`);
}

const { 'out.json': simple } = await ms('-i in.json -simplify variable interval="arab ? 250 : 1000" keep-shapes -o out.json format=geojson', { 'in.json': dissolved });
simple.features.forEach(fixWindingForD3);
const known = new Set(stateIds);
console.log('Shapes without cities:', simple.features.map((f) => f.properties.id).filter((id) => !known.has(id)).join(' '));
for (const f of simple.features) f.properties = { id: f.properties.id, ...(f.properties.arab && { arab: 1 }) };
const topo = await ms('-i in.json name=countries -o out.json format=topojson quantization=100000', { 'in.json': simple });
const t = topo['out.json'];
t.objects = { countries: Object.values(t.objects)[0] };
writeJSON(path.join(OUT, 'map.topo.json'), t);

// ---------- 5. flags ----------
for (const id of [...stateIds, 'UN']) {
  const to = path.resolve('public/flags', `${id.toLowerCase()}.svg`);
  if (!fs.existsSync(to)) fs.copyFileSync(path.resolve('node_modules/flag-icons/flags/4x3', `${id.toLowerCase()}.svg`), to);
}
// ---------- 6. subdivision lines ----------
await import('./10-world-subdivisions.js');

// ---------- 7. the other world games ----------
await import('./11-world-games.js');
console.log('Done.');
