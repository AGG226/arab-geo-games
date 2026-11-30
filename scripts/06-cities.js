// Step 6 of the data pipeline: every city in the 22 countries.
//
//   1. read GeoNames cities500 (populated places with >= 500 people, or admin seats)
//   2. keep only those whose point falls inside one of the 22 countries on the EDITED
//      map (so GeoNames "EH" towns end up in Morocco, "IL" towns in Palestine, Abu Musa
//      in the UAE, the Golan in Syria) - point-in-polygon, not GeoNames country codes
//   3. find each city's subdivision the same way
//   4. collect Arabic and Latin names from alternateNamesV2
//   5. population: Wikidata's latest dated figure if the city is linked to Wikidata,
//      otherwise GeoNames' figure, marked approximate (GeoNames gives no year)
//
// Output: scripts/.cache/cities.json
// Run with:  node scripts/06-cities.js   (takes a few minutes: alternateNamesV2 is ~790 MB)

import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { CACHE, cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { makeLocator, makeNearestLocator } from './lib/geo.js';
import { sparql, qid, chunks } from './lib/wikidata.js';

const rules = readJSON('data/city-rules.json');
const nameOverrides = readJSON('data/name-overrides.json');
const osmNames = readJSON('data/osm-arabic-names.json').names; // for cities the other sources have no Arabic name for
const world = cacheJSON('edited_countries.json').features;
const countries = world.filter((f) => f.properties.arab);
const subdivisions = cacheJSON('subdivisions.json').features;

/** Read a text file inside a zip, line by line. */
async function* zipLines(zipName, entry) {
  const child = spawn('unzip', ['-p', path.join(CACHE, zipName), entry]);
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

// Countries are found exactly. Only a town whose point is in the SEA (a coastal town
// slightly offshore, because borders are not perfectly precise) is given to the nearest
// Arab country within ~5 km. A town inside any other country is never moved.
const anyCountry = makeLocator(world);
const nearestArab = makeNearestLocator(countries, 0.05);
const findCountry = (lon, lat) => {
  const inside = anyCountry(lon, lat);
  if (inside) return inside.properties.arab ? { feature: inside, exact: true } : null;
  return nearestArab(lon, lat);
};
const findSub = makeNearestLocator(subdivisions, 0.1);

// ---------- 1-3. cities500 ----------
console.log('Reading cities500 ...');
const cities = new Map();
const stats = { read: 0, inArab: 0, excludedCode: {}, offshore: 0, movedCountry: {} };
for await (const line of zipLines('cities500.zip', 'cities500.txt')) {
  const c = line.split('\t');
  const lon = Number(c[5]);
  const lat = Number(c[4]);
  stats.read++;
  if (lon < -18.5 || lon > 60 || lat < -13 || lat > 38) continue; // far outside the Arab world
  const hit = findCountry(lon, lat);
  if (!hit) continue;
  const id = 'c' + c[0];
  const code = c[7];
  if (rules.excludeFeatureCodes[code] && !rules.keep[id]) {
    stats.excludedCode[code] = (stats.excludedCode[code] || 0) + 1;
    continue;
  }
  const country = hit.feature.properties.id;
  if (!hit.exact) stats.offshore++;
  if (c[8] !== country) {
    const k = `${c[8]}->${country}`;
    stats.movedCountry[k] = (stats.movedCountry[k] || 0) + 1;
  }
  const sub = findSub(lon, lat);
  cities.set(id, {
    id, geonames: Number(c[0]), gnName: c[1], ascii: c[2], code,
    lon: Math.round(lon * 1e4) / 1e4, lat: Math.round(lat * 1e4) / 1e4,
    country, sub: sub && sub.feature.properties.country === country ? sub.feature.properties.id : null,
    gnPopulation: Number(c[14]) || 0,
    ar: [], latin: new Set([c[1], c[2]]), arPreferred: null, enPreferred: null, wikidata: null,
  });
  stats.inArab++;
}
console.log(`  ${stats.read} read, ${stats.inArab} inside the 22 countries (${stats.offshore} matched to the nearest coast)`);
console.log('  left out by feature code:', stats.excludedCode);
console.log('  country changed by the edited map (GeoNames code -> ours):', stats.movedCountry);

// ---------- 4. alternate names ----------
console.log('Reading alternateNamesV2 (this takes a while) ...');
const arabicLangs = new Set(rules.nameLanguages.arabic);
const latinLangs = new Set(rules.nameLanguages.latin);
const isLatin = (s) => /^[\p{Script=Latin}\d\s'’‘`.,()\-]+$/u.test(s);
const isArabic = (s) => /\p{Script=Arabic}/u.test(s) && !/[\p{Script=Latin}\p{Script=Hebrew}]/u.test(s);
const banned = /israel|إسرائيل|اسرائيل|ישראל/i;
for await (const line of zipLines('alternateNamesV2.zip', 'alternateNamesV2.txt')) {
  const tab = line.indexOf('\t');
  const tab2 = line.indexOf('\t', tab + 1);
  const city = cities.get('c' + line.slice(tab + 1, tab2));
  if (!city) continue;
  const [, , lang, name, preferred, , colloquial] = line.split('\t');
  if (lang === 'wkdt') { city.wikidata ??= name; continue; }
  if (colloquial === '1' || banned.test(name)) continue;
  if (arabicLangs.has(lang) && isArabic(name)) {
    city.ar.push(name);
    if (lang === 'ar' && (preferred === '1' || !city.arPreferred)) city.arPreferred = name;
  } else if (latinLangs.has(lang) && isLatin(name)) {
    city.latin.add(name);
    if (lang === 'en' && (preferred === '1' || !city.enPreferred)) city.enPreferred = name;
  }
}

// ---------- 5. Wikidata: population with year, and the settlement exclusion ----------
const linked = [...cities.values()].filter((c) => c.wikidata);
console.log(`Fetching Wikidata populations for ${linked.length} linked cities ...`);
const classes = Object.keys(rules.excludeWikidataClasses).map((q) => 'wd:' + q).join(' ');
const excluded = new Set();
const wdPop = {};
const wdLabels = {}; // Q-id -> { ar, en }
for (const batch of chunks(linked.map((c) => c.wikidata), 250)) {
  const values = batch.map((q) => 'wd:' + q).join(' ');
  const rows = await sparql(`
    SELECT ?item ?pop ?date ?rank WHERE {
      VALUES ?item { ${values} }
      ?item p:P1082 ?st. ?st ps:P1082 ?pop; wikibase:rank ?rank; pq:P585 ?date.
      FILTER(?rank != wikibase:DeprecatedRank)
    }`);
  for (const r of rows) {
    const q = qid(r.item);
    const year = Number(r.date.slice(0, 4));
    const pref = r.rank.endsWith('PreferredRank');
    const cur = wdPop[q];
    // prefer preferred-rank, then the latest year
    if (!cur || (pref && !cur.pref) || (pref === cur.pref && year > cur.year)) {
      wdPop[q] = { value: Math.round(Number(r.pop)), year, pref };
    }
  }
  const sett = await sparql(`
    SELECT ?item WHERE { VALUES ?item { ${values} } VALUES ?cls { ${classes} } ?item wdt:P31/wdt:P279* ?cls }`);
  for (const r of sett) excluded.add(qid(r.item));
  // Wikidata's Arabic and English names: usually cleaner than GeoNames' (e.g. "البصرة"
  // rather than "بصرة", "Agadir" rather than "Santa Cruz"), so they become display names.
  const labels = await sparql(`
    SELECT ?item ?label WHERE { VALUES ?item { ${values} } ?item rdfs:label ?label. FILTER(LANG(?label) IN ("ar", "en")) }`);
  for (const r of labels) {
    const q = qid(r.item);
    const lang = r['label'] && /\p{Script=Arabic}/u.test(r.label) ? 'ar' : 'en';
    (wdLabels[q] ||= {})[lang] ??= r.label;
  }
}

// ---------- assemble ----------
const out = [];
const report = { noArabicName: {}, wikidataPopulation: 0, geonamesPopulation: 0, noPopulation: 0, settlementsExcluded: [] };
for (const c of cities.values()) {
  if (rules.excludeCities[c.id] || (c.wikidata && excluded.has(c.wikidata))) { report.settlementsExcluded.push(c.gnName); continue; }
  const ov = nameOverrides[c.id];
  if (ov?.expect && ov.expect !== c.gnName) throw new Error(`name-overrides: ${c.id} is "${c.gnName}", expected "${ov.expect}"`);

  const wp = c.wikidata && wdPop[c.wikidata];
  let population, populationYear = null, populationApprox = false;
  if (wp) { population = wp.value; populationYear = wp.year; report.wikidataPopulation++; }
  else if (c.gnPopulation) { population = c.gnPopulation; populationApprox = true; report.geonamesPopulation++; }
  else { population = null; report.noPopulation++; }

  const ar = [...new Set(c.ar)];
  // Display names: hand override, else Wikidata's label, else GeoNames' preferred name.
  // (Labels mentioning a banned name are never used.)
  const wl = (c.wikidata && wdLabels[c.wikidata]) || {};
  const okLabel = (s) => s && !banned.test(s) && !/[,،(]/.test(s) ? s : null;
  const displayAr = ov?.ar || (isArabic(wl.ar || '') && okLabel(wl.ar)) || c.arPreferred || ar[0] || osmNames[c.id] || null;
  const displayEn = ov?.en || okLabel(wl.en) || c.enPreferred || c.gnName;
  // The GeoNames names stay accepted as answers
  if (c.arPreferred) ar.push(c.arPreferred);
  if (c.enPreferred) c.latin.add(c.enPreferred);
  if (!displayAr) report.noArabicName[c.country] = (report.noArabicName[c.country] || 0) + 1;

  out.push({
    id: c.id, country: c.country, sub: c.sub, lon: c.lon, lat: c.lat,
    ar: displayAr, en: displayEn,
    aliasesAr: [...new Set([...ar, ...(ov?.addAliases || []).filter(isArabic)])].filter((n) => n !== displayAr),
    aliasesEn: [...new Set([...c.latin, ...(ov?.addAliases || []).filter((n) => !isArabic(n))])].filter((n) => n !== displayEn && !ov?.dropAliases?.includes(n)),
    population, populationYear, populationApprox, wikidata: c.wikidata,
  });
}
for (const id of Object.keys(nameOverrides)) {
  if (id.startsWith('c') && !cities.has(id)) console.log(`  warning: name-overrides id ${id} is not in the city list`);
}

// ---------- cities that GeoNames doesn't have ----------
for (const file of ['data/extra-cities.json', 'data/saudi-villages.json']) {
  for (const { osm, ...c } of readJSON(file).cities) out.push(c);
}

out.sort((a, b) => (b.population || 0) - (a.population || 0));
writeJSON(path.join(CACHE, 'cities.json'), out);
writeJSON(path.join(CACHE, 'cities_report.json'), report);
console.log(`\nWrote scripts/.cache/cities.json (${out.length} cities)`);
console.log(`  population from Wikidata (with year): ${report.wikidataPopulation}`);
console.log(`  population from GeoNames (approx., no year): ${report.geonamesPopulation}`);
console.log(`  no population at all: ${report.noPopulation}`);
console.log(`  settlements left out: ${report.settlementsExcluded.length}`);
console.log('  cities with no Arabic name, by country:', report.noArabicName);
