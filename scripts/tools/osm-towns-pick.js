// Makes data/extra-cities.json: the cities and towns that scripts/tools/osm-towns-compare.js found
// missing and that have 5,000 people or more, plus the ones the map's borders had lost. Populations
// and names are checked with Wikidata (CC0). 06-cities.js adds the list to the GeoNames cities.
//
// Each city keeps its id (c800000001 and up) forever, because players' saved cities use it.
//
// Run with:  node scripts/tools/osm-towns-pick.js

import fs from 'node:fs';
import { cacheJSON, readJSON } from '../lib/io.js';
import { makeNearestLocator } from '../lib/geo.js';
import { sparql, qid, chunks } from '../lib/wikidata.js';
import { normalize } from '../../src/game/normalize.js';
import { cleanArabic, latinScore } from './osm-names-match.js';

const MIN = 5000;
const FILE = 'data/extra-cities.json';
const review = readJSON('data/osm-towns-review.json');
const isPart = (m) => m.within || (m.nearest && m.nearest.d < 1.5);
const picked = [
  ...cacheJSON('osm_missing.json').filter((m) => m.place !== 'village' && m.population >= MIN && !isPart(m)),
  ...cacheJSON('osm_dropped.json').map((m) => ({ ...m, border: true })),
];
// The same place in both lists
const all = picked.filter((m, i) => !picked.slice(0, i).some((x) => Math.hypot(x.lat - m.lat, x.lon - m.lon) < 0.03 && m.ar.some((a) => x.ar.includes(a))));
/** Names of a district rather than of its town. */
const isDistrict = (n) => /district|governorate|^n[āa][ḩh]iyat |^(محافظة|قضاء|دائرة|ناحية|مركز) /i.test(n);
const keyOf = (m, table) => [...m.en, ...m.ar].map((n) => `${m.country} ${n}`).find((k) => (Array.isArray(table) ? table.includes(k) : table[k]));

// ---------- Wikidata ----------
const wd = {};
for (const batch of chunks([...new Set(all.map((m) => m.wikidata).filter((w) => /^Q\d+$/.test(w || '')))], 200)) {
  const values = batch.map((q) => 'wd:' + q).join(' ');
  for (const r of await sparql(`SELECT ?item ?pop ?date ?rank WHERE { VALUES ?item { ${values} } ?item p:P1082 ?st. ?st ps:P1082 ?pop; wikibase:rank ?rank; pq:P585 ?date. FILTER(?rank != wikibase:DeprecatedRank) }`)) {
    const w = (wd[qid(r.item)] ||= {});
    const next = { value: Math.round(Number(r.pop)), year: Number(r.date.slice(0, 4)), pref: r.rank.endsWith('PreferredRank') };
    if (!w.pop || (next.pref && !w.pop.pref) || (next.pref === w.pop.pref && next.year > w.pop.year)) w.pop = next;
  }
  for (const r of await sparql(`SELECT ?item ?label WHERE { VALUES ?item { ${values} } ?item rdfs:label ?label. FILTER(LANG(?label) IN ("ar", "en")) }`)) {
    (wd[qid(r.item)] ||= {})[/\p{Script=Arabic}/u.test(r.label) ? 'ar' : 'en'] ??= r.label;
  }
}

// ---------- the list ----------
const findSub = makeNearestLocator(cacheJSON('subdivisions.json').features, 0.4);
const subsOf = (c) => makeNearestLocator(cacheJSON('subdivisions.json').features.filter((f) => f.properties.country === c), 0.4);
const before = fs.existsSync(FILE) ? readJSON(FILE).cities : [];
let nextId = Math.max(800000000, ...before.map((c) => Number(c.id.slice(1)))) + 1;
const cities = [];
const skipped = [];
for (const m of all) {
  const skip = keyOf(m, review.skip);
  if (skip) { skipped.push(skip); continue; }
  const fix = review.fix[keyOf(m, review.fix)] || {};
  const w = wd[m.wikidata] || {};
  // Tidy Latin names: no "`", no lower-case first letter
  const ens = [...new Set([...m.en].map((n) => n.replace(/`/g, '‘').replace(/^'(.*)'$/, '$1')).map((n) => n[0].toUpperCase() + n.slice(1)))].filter((n) => !/^(camp|old|darin) /i.test(n) && n.length < 40 && !n.includes('/') && !isDistrict(n));
  const ars = [...new Set(m.ar)].filter((a) => !/^(ناحية|قضاء|قرية|مدينة) /.test(a) || m.ar.length === 1);
  const ar = fix.ar || ars[0]?.replace(/^(ناحية) /, '') || cleanArabic(w.ar) || null;
  const en = fix.en || ens[0] || w.en;
  const okName = (w.ar && m.ar.some((a) => normalize(a) === normalize(w.ar))) || (w.en && m.en.some((e) => latinScore(e, w.en) > 0.75));
  // Wikidata's figure has a date, so it is used when the two roughly agree
  const noPop = keyOf(m, review.noPopulation);
  const usesWd = !noPop && okName && w.pop && w.pop.value >= 500 && (!m.population || (w.pop.value / m.population < 3 && m.population / w.pop.value < 3));
  const population = usesWd ? w.pop.value : noPop ? null : m.population ?? fix.population ?? null;
  const hit = subsOf(m.country)(m.lon, m.lat) || findSub(m.lon, m.lat);
  const old = before.find((c) => c.osm === m.osm);
  cities.push({
    id: old?.id || `c${nextId++}`, osm: m.osm, country: m.country, sub: hit?.feature.properties.country === m.country ? hit.feature.properties.id : null,
    lon: Math.round(m.lon * 1e4) / 1e4, lat: Math.round(m.lat * 1e4) / 1e4, ar, en,
    aliasesAr: [...new Set([...m.ar, okName ? cleanArabic(w.ar) : null])].filter((n) => n && n !== ar && !isDistrict(n)),
    aliasesEn: [...new Set([...ens, fix.alias, okName ? w.en : null])].filter((n) => n && n !== en && n.length < 40 && !isDistrict(n)),
    population, populationYear: usesWd ? w.pop.year : null, populationApprox: !usesWd && population != null,
    wikidata: okName ? m.wikidata : null,
    ...(usesWd || !w.pop || noPop || !okName ? {} : { differs: `${m.population} / Wikidata ${w.pop.value} (${w.pop.year})` }),
    ...(m.wikidata && !okName ? { wdName: `${w.ar} / ${w.en}` } : {}),
  });
}
const gone = before.filter((c) => !cities.some((x) => x.id === c.id));
cities.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
for (const c of cities) { if (c.differs) console.log('population', c.id, c.country, c.ar, c.en, c.differs); if (c.wdName) console.log('name', c.id, c.country, c.ar, c.en, '| Wikidata:', c.wdName); delete c.differs; delete c.wdName; }
const lines = cities.map((c) => '  ' + JSON.stringify(c)).join(',\n');
fs.writeFileSync(FILE, `{\n "_comment": "Cities that GeoNames doesn't have, from OpenStreetMap (ODbL), with populations from Wikidata (CC0) or OpenStreetMap. Made by scripts/tools/osm-towns-pick.js and added by scripts/06-cities.js. Never change or reuse an id.",\n "cities": [\n${lines}\n ]\n}\n`);
console.log(`${cities.length} cities, with a dated population: ${cities.filter((c) => c.populationYear).length}, none: ${cities.filter((c) => !c.population).length}; no subdivision: ${cities.filter((c) => !c.sub).map((c) => c.en)}; skipped: ${skipped.join(', ')}; gone: ${gone.map((c) => c.id)}`);
