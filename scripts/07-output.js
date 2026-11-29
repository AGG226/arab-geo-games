// Step 7 of the data pipeline: write the compact files the website loads.
//
//   public/data/world.topo.json         every country's border (Arab countries in more detail)
//   public/data/countries.json          the 22 countries: names, aliases, population, capital
//   public/data/admin1/<CC>.topo.json   one country's subdivisions (loaded only when needed)
//   public/data/cities/<CC>.json        one country's cities (loaded only when needed)
//
// Countries and subdivisions are simplified together in one mapshaper run, so a
// subdivision's outer edge matches its country's border exactly.
//
// Run with:  node scripts/07-output.js

import fs from 'node:fs';
import path from 'node:path';
import { ms } from './lib/ms.js';
import { cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { bbox, fixWindingForD3 } from './lib/geo.js';
import { cleanAliasList } from './lib/aliases.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const OUT = path.resolve('public/data');
// Clear only what this step writes (sources.json comes from step 8 and must survive
// when this step is run on its own)
for (const name of ['world.topo.json', 'countries.json', 'admin1', 'cities', 'blurbs']) {
  fs.rmSync(path.join(OUT, name), { recursive: true, force: true });
}

const countries = cacheJSON('edited_countries.json');
const subdivisions = cacheJSON('subdivisions.json');
const wd = cacheJSON('wikidata_places.json');
const cities = cacheJSON('cities.json');
const capitalsCfg = readJSON('data/capitals.json');

// Simplification: keep detail down to ~250 m in the Arab world (enough to zoom in on
// Bahrain), and ~4 km elsewhere (the rest of the world is only background).
// Both layers go into ONE layer for simplifying (mapshaper's variable simplification
// works on a single layer), which also makes shared borders simplify identically.
for (const f of countries.features) f.properties.kind = 'country';
for (const f of subdivisions.features) { f.properties.kind = 'sub'; f.properties.arab = true; }
const { 'out.json': simplifiedAll } = await ms(
  // Spain is kept finer too, so tiny Ceuta and Melilla next to Morocco survive.
  '-i in.json -simplify variable interval="arab ? 250 : id == \'ESP\' ? 500 : 4000" keep-shapes -o out.json format=geojson',
  { 'in.json': { type: 'FeatureCollection', features: [...countries.features, ...subdivisions.features] } });
// Make every polygon's ring direction correct for d3 (see lib/geo.js).
let flipped = 0;
for (const f of simplifiedAll.features) {
  const before = JSON.stringify(f.geometry).length && f.geometry.coordinates[0]?.[0]?.[0];
  fixWindingForD3(f);
  if (before !== f.geometry.coordinates[0]?.[0]?.[0]) flipped++;
}
console.log(`Ring direction fixed for d3 on ${flipped} feature(s)`);
const simplified = {
  'countries.json': { features: simplifiedAll.features.filter((f) => f.properties.kind === 'country') },
  'subdivisions.json': { features: simplifiedAll.features.filter((f) => f.properties.kind === 'sub') },
};

/** Round a population for storage (3 significant figures is plenty for display). */
const roundPop = (n) => (n ? Number(n.toPrecision(3)) : null);
/** Clean an alias list: unique, non-empty, not equal to the display names. */
/** Clean an alias list (codes, emoji, vague words removed; see data/alias-rules.json). */
const aliasList = cleanAliasList;
const capitalCityId = (geonames) => (geonames ? 'c' + geonames : null);

// ---------- world.topo.json ----------
const worldFeatures = simplified['countries.json'].features.map((f) => ({
  type: 'Feature', properties: { id: f.properties.id, ...(f.properties.arab && { arab: 1 }) }, geometry: f.geometry,
}));
const world = await ms('-i world.json -o world.topo.json format=topojson quantization=100000',
  { 'world.json': { type: 'FeatureCollection', features: worldFeatures } });
writeJSON(path.join(OUT, 'world.topo.json'), renameObject(world['world.topo.json'], 'countries'));

// ---------- countries.json ----------
const subsByCountry = {};
for (const f of simplified['subdivisions.json'].features) {
  (subsByCountry[f.properties.country] ||= []).push(f);
}
const { countries: extraAliases, displayNames } = readJSON('data/extra-aliases.json');
const extra = (id) => extraAliases[id] || [];
const isArabic = (s) => /\p{Script=Arabic}/u.test(s);
const countryMeta = ARAB_COUNTRIES.map((c) => {
  const p = wd.countries[c.iso2];
  const cap = wd.capitals[c.iso2];
  const feature = countries.features.find((f) => f.properties.id === c.iso2);
  const shown = { ar: p.ar, en: p.en, ...displayNames[c.iso2] }; // display-name overrides
  return {
    id: c.iso2,
    ar: shown.ar, en: shown.en,
    aliasesAr: aliasList([...p.aliasesAr, p.ar, ...extra(c.iso2).filter(isArabic)], shown.ar),
    aliasesEn: aliasList([...p.aliasesEn, p.en, ...extra(c.iso2).filter((s) => !isArabic(s))], shown.en),
    population: roundPop(p.population), populationYear: p.populationYear, populationApprox: p.populationApprox || undefined,
    capital: {
      id: capitalCityId(cap.geonames), ar: cap.ar, en: cap.en,
      aliasesAr: aliasList([...cap.aliasesAr, ...cap.alsoAccept.filter((s) => /\p{Script=Arabic}/u.test(s))], cap.ar),
      aliasesEn: aliasList([...cap.aliasesEn, ...cap.alsoAccept.filter((s) => !/\p{Script=Arabic}/u.test(s))], cap.en),
      lon: cap.coord?.[0], lat: cap.coord?.[1],
      population: roundPop(cap.population), populationYear: cap.populationYear,
    },
    bbox: bbox(feature.geometry).map((x) => Math.round(x * 100) / 100),
    subdivisions: (subsByCountry[c.iso2] || []).filter((f) => f.properties.playable !== false).length,
    cities: cities.filter((x) => x.country === c.iso2).length,
    capitalNote: capitalsCfg[c.iso2].note,
  };
});
writeJSON(path.join(OUT, 'countries.json'), countryMeta);

// ---------- admin1/<CC>.topo.json ----------
/** A capital given as a city id (Palestine's 1945 seats): take its names from the city data. */
function cityCapital(cityId) {
  const c = cities.find((x) => x.id === cityId);
  if (!c) throw new Error(`Capital city ${cityId} is not in the city list`);
  return { id: c.id, ar: c.ar, en: c.en };
}

/**
 * Population of a subdivision as the sum of the cities inside it (used for Palestine's
 * 1945 sub-districts, which have no official modern figure). The year shown is the
 * latest year among the city figures that have one, and the result is marked approximate.
 */
const summedPopulations = {};
function sumOfCities(subId) {
  const inside = cities.filter((x) => x.sub === subId && x.population);
  const total = inside.reduce((n, x) => n + x.population, 0);
  const years = inside.map((x) => x.populationYear).filter(Boolean);
  summedPopulations[subId] = { total, places: inside.length, year: years.length ? Math.max(...years) : null };
  return summedPopulations[subId];
}

for (const c of ARAB_COUNTRIES) {
  const features = (subsByCountry[c.iso2] || []).map((f) => {
    const { id, playable } = f.properties;
    const s = wd.subdivisions[id];
    const props = { id };
    if (playable === false) props.playable = 0;
    else if (s) {
      Object.assign(props, {
        ar: s.ar, en: s.en,
        aliasesAr: aliasList(s.aliasesAr, s.ar), aliasesEn: aliasList(s.aliasesEn, s.en),
        ...(s.populationMethod === 'sumOfCities'
          ? (({ total, year }) => ({ population: roundPop(total), populationYear: year, populationApprox: 1 }))(sumOfCities(id))
          : { population: roundPop(s.population), populationYear: s.populationYear }),
        capital: s.capital && (s.capital.cityId
          ? cityCapital(s.capital.cityId)
          : { id: capitalCityId(s.capital.geonames), ar: s.capital.ar, en: s.capital.en }),
      });
    }
    return { type: 'Feature', properties: props, geometry: f.geometry };
  });
  const topo = await ms('-i in.json -o out.json format=topojson quantization=100000',
    { 'in.json': { type: 'FeatureCollection', features } });
  writeJSON(path.join(OUT, 'admin1', `${c.iso2}.topo.json`), renameObject(topo['out.json'], 'subdivisions'));
}

writeJSON(path.resolve('scripts/.cache/summed_populations.json'), summedPopulations);

/**
 * A few source names contain a comma ("عتليت، حيفا", "Al-Medy Village, قرية المدي").
 * A comma in the answer box means "city, country", so such names could never be typed:
 * keep the place's own name, and split a mixed Arabic/Latin name into its two languages.
 */
function withoutCommas(ar, en) {
  const parts = (s) => (s || '').split(/[,،]/).map((p) => p.trim()).filter(Boolean);
  const all = [...parts(ar), ...parts(en)];
  const arabic = all.find((p) => /\p{Script=Arabic}/u.test(p));
  const latin = all.find((p) => !/\p{Script=Arabic}/u.test(p));
  const clean = (s) => (/[,،]/.test(s || '') ? null : s);
  return [clean(ar) || arabic || latin || ar, clean(en) || latin || arabic || en];
}

// ---------- cities/<CC>.json ----------
// Stored as arrays (not objects) to keep the files small. Field order is listed in
// "fields" at the top of each file, and src/data.js turns rows back into objects.
const FIELDS = ['id', 'ar', 'en', 'lon', 'lat', 'population', 'populationYear', 'sub', 'aliasesAr', 'aliasesEn'];
// A national capital is shown with the same names in the cities game as in the capitals game
const capitalNames = new Map(countryMeta.map((c) => [c.capital.id, c.capital]));
for (const c of ARAB_COUNTRIES) {
  const rows = cities.filter((x) => x.country === c.iso2).map((x) => {
    const cap = capitalNames.get(x.id);
    const [ar, en] = cap ? [cap.ar, cap.en] : withoutCommas(x.ar, x.en);
    return [
      x.id, ar, en, x.lon, x.lat, roundPop(x.population), x.populationYear || 0, x.sub,
      aliasList([...x.aliasesAr, x.ar, ...(cap?.aliasesAr || [])], ar),
      aliasList([...x.aliasesEn, x.en, ...(cap?.aliasesEn || [])], en),
    ];
  });
  writeJSON(path.join(OUT, 'cities', `${c.iso2}.json`), { fields: FIELDS, rows });
}

// ---------- blurbs/*.json (info-box texts from data/blurbs.json) ----------
// countries.json = the 22 countries and their capitals (countries and capitals games);
// <CC>.json = that country's subdivisions and cities (and its capital again).
// The "reviewed" flag stays in data/blurbs.json; only the texts are published.
const allBlurbs = readJSON('data/blurbs.json');
const pickBlurbs = (ids) => Object.fromEntries(ids.filter((id) => allBlurbs[id]).map((id) => [id, { ar: allBlurbs[id].ar, en: allBlurbs[id].en }]));
writeJSON(path.join(OUT, 'blurbs', 'countries.json'),
  pickBlurbs(countryMeta.flatMap((c) => [c.id, c.capital.id])));
for (const c of ARAB_COUNTRIES) {
  const ids = [
    ...(subsByCountry[c.iso2] || []).map((f) => f.properties.id),
    ...cities.filter((x) => x.country === c.iso2).map((x) => x.id),
  ];
  writeJSON(path.join(OUT, 'blurbs', `${c.iso2}.json`), pickBlurbs(ids));
}

// ---------- flags ----------
// The 22 flags from the flag-icons package (MIT licence), 4:3 SVGs, to public/flags/,
const FLAGS = path.resolve('public/flags');
// (the folder is not emptied: scripts/09-world.js keeps more flags there)
fs.mkdirSync(FLAGS, { recursive: true });
// ...plus the flag of the League of Arab States (arab.svg), for "the whole Arab world"
for (const code of [...ARAB_COUNTRIES.map((c) => c.iso2.toLowerCase()), 'arab']) {
  const name = code + '.svg';
  fs.copyFileSync(path.resolve('node_modules/flag-icons/flags/4x3', name), path.join(FLAGS, name));
}

// ---------- size report ----------
let total = 0;
const sizes = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else { const s = fs.statSync(p).size; total += s; sizes.push([path.relative(OUT, p), s]); }
  }
};
walk(OUT);
sizes.sort((a, b) => b[1] - a[1]);
console.log('Largest output files:');
for (const [f, s] of sizes.slice(0, 8)) console.log(`  ${(s / 1024).toFixed(0).padStart(6)} KB  ${f}`);
console.log(`Total public/data: ${(total / 1024 / 1024).toFixed(1)} MB (before gzip)`);

/** mapshaper names the TopoJSON object after the input file; give it a clear name. */
function renameObject(topo, name) {
  const [first] = Object.keys(topo.objects);
  topo.objects = { [name]: topo.objects[first] };
  return topo;
}
