// Step 11 (optional): data of the world countries, capitals and subdivisions games.
//
// Writes public/data/world/
//   countries.json          every state, in the same form as public/data/countries.json
//   admin1/<CC>.topo.json   one state's subdivisions (the Arab ones stay in public/data/admin1/)
//
// Run by 09-world.js at its end, or on its own:  node scripts/11-world-games.js

import fs from 'node:fs';
import path from 'node:path';
import { cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { ms } from './lib/ms.js';
import { fixWindingForD3 } from './lib/geo.js';
import { sparql, qid, chunks } from './lib/wikidata.js';
import { cleanAliasList } from './lib/aliases.js';
import { normalize } from '../src/game/normalize.js';

const OUT = path.resolve('public/data/world');
const rules = readJSON('data/world-rules.json');
const states = readJSON(path.join(OUT, 'states.json'));
const arabCountries = new Map(readJSON('public/data/countries.json').map((c) => [c.id, c]));
const { features, units } = cacheJSON('world_units.json');
const isArabic = (s) => /\p{Script=Arabic}/u.test(s);
const banned = /(?<!d)israel|إسرائيل|اسرائيل|ישראל/i;
const roundPop = (n) => (n ? Number(n.toPrecision(3)) : null);
const usable = (list, ...shown) => cleanAliasList(list, ...shown).filter((n) => !banned.test(n) && normalize(n).length > 2);

/** The best dated population of each item: { Q30: { value, year } } */
async function populations(pattern) {
  const best = {};
  for (const r of await sparql(`SELECT ?key ?pop ?date ?rank WHERE { ${pattern}
      ?item p:P1082 ?st. ?st ps:P1082 ?pop; wikibase:rank ?rank; pq:P585 ?date. FILTER(?rank != wikibase:DeprecatedRank) }`)) {
    const key = r.key.startsWith('http') ? qid(r.key) : r.key;
    const year = Number(r.date.slice(0, 4));
    const pref = r.rank.endsWith('PreferredRank');
    const cur = best[key];
    if (!cur || (pref && !cur.pref) || (pref === cur.pref && year > cur.year)) best[key] = { value: Math.round(Number(r.pop)), year, pref };
  }
  return best;
}

// ---------- countries.json ----------
const unitsOf = {};
for (const [unit, u] of Object.entries(units)) (unitsOf[u.state] ||= []).push([unit, u]);
const statePops = await populations('?item wdt:P297 ?key. FILTER NOT EXISTS { ?item wdt:P576 ?end }');
const only = new Set(rules.qualifierOnly.names);
const countries = states.map((s) => {
  const arab = arabCountries.get(s.id);
  if (arab) return arab;
  const rows = readJSON(path.join(OUT, 'cities', `${s.id}.json`));
  const [, capAr, capEn, lon, lat, capPop, others] = rows.find((r) => `c${r[0]}` === s.capital);
  const [ar, en] = rules.capitals.names[s.id] || [capAr || capEn, capEn];
  const capNames = [capAr, capEn, ...(others || []), ...(rules.capitals.alsoAccept[s.id] || [])].filter(Boolean);
  const names = s.names.filter((n) => !only.has(n) && !(rules.ambiguousNames[s.id] || []).includes(n));
  const keep = names.filter((n) => ['UK', 'USA', 'U.S.', 'US', 'U.K.', 'DRC'].includes(n));
  const aliases = [...new Set([...keep, ...usable(names, s.ar, s.en)])];
  const pop = statePops[s.id];
  return {
    id: s.id, ar: s.ar, en: s.en,
    aliasesAr: aliases.filter(isArabic), aliasesEn: aliases.filter((n) => !isArabic(n)),
    population: roundPop(pop?.value), populationYear: pop?.year || null,
    capital: {
      id: s.capital, ar, en,
      aliasesAr: usable(capNames.filter(isArabic), ar), aliasesEn: usable(capNames.filter((n) => !isArabic(n)), en),
      lon, lat, population: roundPop(capPop), populationYear: null,
    },
    subdivisions: (unitsOf[s.id] || []).length,
    cities: rows.length,
  };
});
// Two countries must not share a name
const owner = new Map();
for (const c of countries) for (const n of [c.ar, c.en, ...c.aliasesAr, ...c.aliasesEn]) {
  const key = normalize(n);
  if (owner.has(key) && owner.get(key) !== c.id) console.log(`  shared name: "${n}" (${owner.get(key)}, ${c.id})`);
  else owner.set(key, c.id);
}
writeJSON(path.join(OUT, 'countries.json'), countries);
console.log(`${countries.length} countries; without population: ${countries.filter((c) => !c.population).map((c) => c.id).join(' ')}`);

// ---------- admin1/<CC>.topo.json ----------
const unitPops = {};
for (const batch of chunks([...new Set(Object.values(units).map((u) => u.wikidata).filter((q) => /^Q\d+$/.test(q || '')))].sort(), 250)) {
  Object.assign(unitPops, await populations(`VALUES ?item { ${batch.map((q) => 'wd:' + q).join(' ')} } BIND(?item AS ?key)`));
}
fs.rmSync(path.join(OUT, 'admin1'), { recursive: true, force: true });
const known = { type: 'FeatureCollection', features: features.filter((f) => units[f.properties.unit]) };
const { 'out.json': joined } = await ms('-i in.json snap -dissolve2 unit copy-fields=state -simplify interval=1000 keep-shapes -o out.json format=geojson', { 'in.json': known });
let total = 0;
let withPop = 0;
for (const s of states) {
  if (arabCountries.has(s.id)) continue;
  const shapes = joined.features.filter((f) => f.properties.state === s.id && f.geometry).map((f) => {
    const u = units[f.properties.unit];
    const [ar, en] = u.name;
    const pop = unitPops[u.wikidata];
    total++;
    if (pop) withPop++;
    const aliases = usable([...u.aliases, ar, en], ar, en);
    return fixWindingForD3({ type: 'Feature', geometry: f.geometry, properties: {
      id: `${s.id}-u${u.number}`, ar, en, aliasesAr: aliases.filter(isArabic), aliasesEn: aliases.filter((n) => !isArabic(n)),
      ...(pop && { population: roundPop(pop.value), populationYear: pop.year }),
    } });
  });
  if (!shapes.length) continue;
  const topo = await ms('-i in.json -o out.json format=topojson quantization=50000', { 'in.json': { type: 'FeatureCollection', features: shapes } });
  const t = topo['out.json'];
  t.objects = { subdivisions: Object.values(t.objects)[0] };
  writeJSON(path.join(OUT, 'admin1', `${s.id}.topo.json`), t);
}
// the number shown on the menu cards
for (const c of countries) if (!arabCountries.has(c.id)) c.subdivisions = joined.features.filter((f) => f.properties.state === c.id && f.geometry).length;
writeJSON(path.join(OUT, 'countries.json'), countries);
console.log(`${total} subdivisions outside the Arab world (${withPop} with a population)`);

// Totals for the menu cards, which everyone may see (the rest of world/ is for accounts with access)
const sum = (key) => countries.reduce((n, c) => n + c[key], 0);
writeJSON(path.resolve('public/data/world-totals.json'), {
  countries: countries.length, capitals: countries.length, subdivisions: sum('subdivisions'), cities: sum('cities'),
});
