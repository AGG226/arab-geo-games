// Step 10 (optional): subdivisions for the world cities game, outside the Arab world.
// (The Arab countries use the same subdivision files as the subdivisions game.)
//
// Writes public/data/world/
//   subdivisions.topo.json   one set of lines per state, only those INSIDE the state; the
//                            national borders are already on the map
//   subdivision-names.json   { "US": [[Arabic, English], ...], ..., "territories": { "PR": [...] } }
//   cities/<CC>.json         each city's row gets the number of its subdivision in that list
//
// Run by 09-world.js at its end, or on its own:  node scripts/10-world-subdivisions.js

import fs from 'node:fs';
import path from 'node:path';
import { mesh } from 'topojson-client';
import { cacheJSON, readJSON, readShp, unzipOnce, writeJSON } from './lib/io.js';
import { ms } from './lib/ms.js';
import { makeNearestLocator } from './lib/geo.js';
import { unitsFromGeoBoundaries } from './lib/world-subdivisions.js';
import { sparql } from './lib/wikidata.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const rules = readJSON('data/world-rules.json');
const { _comment, ...underState } = rules.underState;
const { mapShapes, subdivisionShapes, subdivisionGroups, subdivisionRenames } = rules;
const arab = new Set(ARAB_COUNTRIES.map((c) => c.iso2));
const a3 = {};
for (const r of await sparql('SELECT ?a2 ?a3 WHERE { ?item wdt:P297 ?a2; wdt:P298 ?a3 }')) a3[r.a3] = r.a2;

/** "PRI" -> "PR" when the shape belongs to a territory that counts for another state. */
const territoryOf = (p) => { const code = a3[p.adm0_a3]; return code in underState ? code : null; };

/** The state a Natural Earth subdivision belongs to on our map (null = leave it out). */
function stateOf(p) {
  if (p.iso_3166_2 in subdivisionShapes) return subdivisionShapes[p.iso_3166_2];
  const code = p.adm0_a3 in subdivisionShapes ? subdivisionShapes[p.adm0_a3]
    : p.adm0_a3 in mapShapes ? mapShapes[p.adm0_a3] : a3[p.adm0_a3];
  if (code === undefined) throw new Error(`No state for ${p.adm0_a3} (${p.name})`);
  return code && (underState[code] || code);
}

await unzipOnce('ne_10m_admin_1_states_provinces');
const raw = await readShp('ne_10m_admin_1_states_provinces', 'adm0_a3,iso_3166_2,adm1_code,name,name_alt,name_en,name_ar,region,geonunit,wikidataid');
// Territories (Puerto Rico...) are one unit each; only those with cities are kept
const region = { ar: new Intl.DisplayNames(['ar'], { type: 'region' }), en: new Intl.DisplayNames(['en'], { type: 'region' }) };
const short = {
  HK: ['هونغ كونغ', 'Hong Kong'], MO: ['ماكاو', 'Macao'], CC: ['جزر كوكوس', 'Cocos Islands'],
  IO: ['أرخبيل تشاغوس', 'Chagos Archipelago'], RE: ['لا ريونيون', 'Réunion'], MQ: ['مارتينيك', 'Martinique'],
};
const dir = path.resolve('public/data/world/cities');
const territories = {};
for (const file of fs.readdirSync(dir)) {
  for (const row of readJSON(path.join(dir, file))) {
    const territory = row[7];
    if (territory) territories[territory] ||= short[territory] || [region.ar.of(territory), region.en.of(territory).replace(' & ', ' and ').replace('St. ', 'Saint ')];
  }
}

const groupNames = readJSON('data/world-subdivision-names.json');
const oneName = (s) => (s || '').split(/[,،]/)[0].replace(/\s*\(.*$/, '').trim();
const names = {};           // state -> [[Arabic, English], ...]
const unitNumber = new Map(); // "US|USA-3521" -> its place in that list
const features = [];
const sources = readJSON('data/world-subdivision-sources.json').countries;
const details = {}; // unit -> { aliases, wikidata }, for the world subdivisions game
const replaced = {}; // state -> its Natural Earth shapes, replaced by geoBoundaries below
const neName = {};   // "HUN|Vas" -> [Arabic, English]
const joinedInto = {}; // "HUN" -> the units others are joined into
for (const [a, m] of Object.entries(subdivisionRenames)) joinedInto[a] = new Set(Object.values(m));
for (const { properties: p } of raw.features) neName[`${p.adm0_a3}|${p.name}`] ||= [oneName(p.name_ar) || oneName(p.name_en || p.name), oneName(p.name_en || p.name)];

for (const f of raw.features) {
  const p = f.properties;
  const state = stateOf(p);
  if (!state || arab.has(state) || !f.geometry) continue;
  if (sources[state]) { // (pieces filed under another code, like Baikonur, are covered too)
    if (p.adm0_a3 === sources[state].iso3) (replaced[state] ||= []).push(f);
    continue;
  }
  const territory = territoryOf(p);
  if (territory && !territories[territory]) continue; // uninhabited
  const groupField = subdivisionGroups[p.adm0_a3];
  const group = territory ? `territory ${territory}` : subdivisionRenames[p.adm0_a3]?.[p.name]
    || (joinedInto[p.adm0_a3]?.has(p.name) ? p.name : groupField && p[groupField]);
  const unit = `${state}|${group || p.adm1_code}`;
  if (!unitNumber.has(unit)) {
    const name = territory ? territories[territory] : group ? groupNames[state]?.[group] || neName[`${p.adm0_a3}|${group}`] : [oneName(p.name_ar) || oneName(p.name_en || p.name), oneName(p.name_en || p.name)];
    if (!name) throw new Error(`data/world-subdivision-names.json: no name for "${group}" (${state})`);
    unitNumber.set(unit, name[1] ? (names[state] ||= []).push(name) - 1 : -1);
  }
  details[unit] ||= { aliases: [], wikidata: null };
  // Other names of the place itself (not of the pieces a group is made of)
  if (!group) details[unit] = { aliases: [p.name, ...(p.name_alt || '').split('|')].filter(Boolean), wikidata: p.wikidataid || null };
  features.push({ type: 'Feature', properties: { state, unit }, geometry: f.geometry });
}
const outlines = new Map(cacheJSON('edited_countries.json').features.map((f) => [f.properties.id, f]));
for (const [state, source] of Object.entries(sources)) {
  const units = await unitsFromGeoBoundaries(source, replaced[state], outlines.get(source.iso3));
  for (const f of units) {
    const name = groupNames[state]?.[f.properties.unit] || neName[`${source.iso3}|${f.properties.unit}`];
    if (!name) throw new Error(`data/world-subdivision-names.json: no name for "${f.properties.unit}" (${state})`);
    const unit = `${state}|${f.properties.unit}`;
    unitNumber.set(unit, (names[state] ||= []).push(name) - 1);
    details[unit] = { aliases: [f.properties.unit], wikidata: null };
    features.push({ type: 'Feature', properties: { state, unit }, geometry: f.geometry });
  }
  console.log(`  ${state}: ${units.length} units from geoBoundaries`);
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

// ---------- each city's subdivision ----------
// Cities of a territory (Puerto Rico...) show the territory instead.
let total = 0;
let without = 0;
for (const file of fs.readdirSync(dir)) {
  const state = file.replace('.json', '');
  // Points just offshore go to the nearest subdivision within about 25 km
  const locate = makeNearestLocator(features.filter((f) => f.properties.state === state), 0.25);
  const rows = readJSON(path.join(dir, file)).map((row) => {
    const [number, ar, en, lon, lat, population, others, territory] = row;
    total++;
    const unit = territory ? null : locate(lon, lat)?.feature.properties.unit;
    const sub = unit ? unitNumber.get(unit) : -1;
    if (!territory && sub < 0) without++;
    const out = [number, ar, en, lon, lat, population, others && others.length ? others : 0, territory || 0];
    if (sub >= 0) out.push(sub);
    else while (!out[out.length - 1] && out.length > 6) out.pop();
    return out;
  });
  writeJSON(path.join(dir, file), rows);
}
writeJSON(path.resolve('public/data/world/subdivision-names.json'), { ...names, territories });
console.log(`${total} cities; ${without} without a subdivision`);

// For the world subdivisions game (scripts/11-world-games.js)
writeJSON(path.resolve('scripts/.cache/world_units.json'), {
  features,
  units: Object.fromEntries([...unitNumber].filter(([, n]) => n >= 0).map(([unit, n]) => {
    const state = unit.split('|')[0];
    return [unit, { state, number: n, name: names[state][n], ...details[unit] }];
  })),
});
