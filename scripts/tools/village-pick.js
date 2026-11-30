// Makes data/saudi-villages.json: the Saudi towns and villages that likely have 500 people or more
// (scripts/tools/village-list.js), with the hand corrections in data/saudi-villages-review.json.
// 06-cities.js adds them to the GeoNames cities. WorldPop's estimates only decide which places are
// in: they are too rough to show, so a population is kept only if OpenStreetMap has a believable one.
//
// Each place keeps its id (c820000001 and up) forever, because players' saved cities use it.
//
// Run with:  node scripts/tools/village-pick.js

import fs from 'node:fs';
import { cacheJSON, readJSON } from '../lib/io.js';

const FILE = 'data/saudi-villages.json';
const review = readJSON('data/saudi-villages-review.json');
const before = fs.existsSync(FILE) ? readJSON(FILE).cities : [];
let nextId = Math.max(820000000, ...before.map((c) => Number(c.id.slice(1)))) + 1;
const tidy = (n) => n.replace(/`/g, '‘').replace(/\s*\(.*\)/, '').trim();
const cities = [];
for (const p of cacheJSON('villages_SA_list.json').filter((x) => x.group === 'likely')) {
  if (review.skip[p.osm]) continue;
  const ar = review.ar[p.osm] || p.ar[0];
  const en = review.en[p.osm] || review.written[p.osm] || tidy(p.latin[0]);
  const believable = p.known && p.known / p.estimate < 4 && p.estimate / p.known < 4;
  cities.push({
    id: before.find((c) => c.osm === p.osm)?.id || `c${nextId++}`, osm: p.osm, country: 'SA', sub: p.sub,
    lon: Math.round(p.lon * 1e4) / 1e4, lat: Math.round(p.lat * 1e4) / 1e4, ar, en,
    aliasesAr: p.ar.filter((n) => n !== ar), aliasesEn: [...new Set(p.latin.map(tidy))].filter((n) => n && n !== en && n.length < 40),
    population: believable ? p.known : null, populationYear: null, populationApprox: !!believable, wikidata: null,
  });
}
cities.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
fs.writeFileSync(FILE, `{\n "_comment": "Small Saudi towns and villages from OpenStreetMap (ODbL), chosen with WorldPop's population grid (CC BY 4.0). Made by scripts/tools/village-pick.js and added by scripts/06-cities.js. Never change or reuse an id.",\n "cities": [\n${cities.map((c) => '  ' + JSON.stringify(c)).join(',\n')}\n ]\n}\n`);
console.log(cities.length, 'places,', cities.filter((c) => c.population).length, 'with a population');
