// Lists the Saudi towns and villages of 500+ people that the game doesn't have, from the estimates
// of scripts/tools/village-estimate.js. Places already in the game and neighbourhoods are left out.
//
// Run with:  node scripts/tools/village-list.js
// Needs:     scripts/.cache/geonames_sa/SA.txt (GeoNames' full Saudi list, CC BY 4.0), for Latin names
// Output:    reports/saudi-villages.md and scripts/.cache/villages_SA_list.json

import fs from 'node:fs';
import path from 'node:path';
import { cacheJSON, readJSON, writeJSON, CACHE } from '../lib/io.js';
import { makeNearestLocator } from '../lib/geo.js';
import { normalize } from '../../src/game/normalize.js';
import { cleanArabic, latinScore, bonesScore } from './osm-names-match.js';

const km = (a, b) => Math.hypot((b.lon - a.lon) * 111.32 * Math.cos(a.lat * Math.PI / 180), (b.lat - a.lat) * 110.6);
function alike(a, b) { // 0–1
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}
const points = cacheJSON('villages_SA.json');
const game = points.filter((p) => p.type === 'game');
const geonames = fs.readFileSync(path.join(CACHE, 'geonames_sa/SA.txt'), 'utf8').split('\n').map((l) => l.split('\t')).filter((r) => r[6] === 'P')
  .map((r) => ({ name: r[1], ascii: r[2], lat: Number(r[4]), lon: Number(r[5]) }));
const findSub = makeNearestLocator(cacheJSON('subdivisions.json').features.filter((f) => f.properties.country === 'SA'), 0.3);

const list = [];
const left = { same: 0, part: 0, noArabic: 0 };
for (const p of points) {
  const people = p.known || p.estimate;
  if (p.type === 'game' || people < 500) continue;
  const ar = [...new Set(p.ar.map(cleanArabic).filter(Boolean))].map((a) => a.replace(/^قرية /, '')).filter((a) => !/ (و|\+) /.test(a) || a.length < 25);
  if (!ar.length) { left.noArabic++; continue; }
  const t = p.tags || {};
  const latin = ['name:en', 'int_name', 'name:fr', 'alt_name', 'name'].flatMap((k) => (t[k] || '').split(/[;,]/)).map((s) => s.trim()).filter((s) => s && /\p{Script=Latin}/u.test(s) && !/\p{Script=Arabic}/u.test(s));
  const near = game.map((g) => ({ g, d: km(p, g) })).filter((x) => x.d < 12).sort((a, b) => a.d - b.d);
  const same = near.some(({ g, d }) => g.ar.some((x) => ar.some((y) => alike(normalize(x), normalize(y)) >= (d < 3 ? 0.65 : d < 8 ? 0.8 : 0.95))) || (latin[0] && latinScore(latin[0], g.en) > (d < 5 ? 0.8 : 0.93)));
  if (same) { left.same++; continue; }
  if (near.some(({ g, d }) => d < Math.min(9, 0.6 + Math.sqrt((g.known || 0) / 1500) * 0.25))) { left.part++; continue; }
  if (!latin.length) { // GeoNames may have the Latin name
    const g = geonames.map((x) => ({ x, d: km(p, x) })).filter((x) => x.d < 4).map((x) => ({ ...x, s: Math.max(...ar.map((a) => bonesScore(a, x.x.ascii))) - x.d * 0.05 })).sort((a, b) => b.s - a.s)[0];
    if (g && g.s > 0.75) latin.push(g.x.name);
  }
  list.push({ osm: p.osm, kind: p.type, lat: p.lat, lon: p.lon, ar, latin, known: p.known || null, estimate: p.estimate, group: p.areaPeople > 100000 ? 'edge' : p.known >= 500 || p.estimate >= 1000 ? 'likely' : 'unsure', sub: findSub(p.lon, p.lat)?.feature.properties.id || null, nearest: near[0] ? `${near[0].g.ar[0]}, ${near[0].d.toFixed(1)} km` : '—' });
}
list.sort((a, b) => (b.known || b.estimate) - (a.known || a.estimate));
writeJSON(path.join(CACHE, 'villages_SA_list.json'), list);
const subNames = readJSON('public/data/admin1/SA.topo.json').objects.subdivisions.geometries.map((g) => [g.properties.id, g.properties.en]);
const groups = [['likely', 'Likely 500+ (estimate 1,000+, or a known population)'], ['unsure', 'Less sure (estimate 500–999)'], ['edge', 'At the edge of a big city (may be a neighbourhood)']];
const n = (g, s) => list.filter((p) => p.group === g && (!s || p.sub === s)).length;
fs.writeFileSync('reports/saudi-villages.md', [
  '# Saudi towns and villages of 500+ people that the game does not have', '',
  'Places and names: OpenStreetMap (ODbL), some Latin names GeoNames (CC BY 4.0). Populations: estimated from WorldPop 2024 R2025A (CC BY 4.0, doi 10.5258/SOTON/WP00839); = means a population recorded on OpenStreetMap. An estimate is often off by a factor of two. Nothing here has been added to the game.', '',
  '| Region | likely | less sure | edge of a big city |', '|---|---|---|---|', ...subNames.map(([id, en]) => `| ${en} | ${groups.map(([g]) => n(g, id)).join(' | ')} |`), `| **all** | ${groups.map(([g]) => n(g)).join(' | ')} |`, '',
  ...groups.flatMap(([g, title]) => [`## ${title}`, '', ...subNames.flatMap(([id, en]) => { const r = list.filter((p) => p.group === g && p.sub === id); return r.length ? [`### ${en} (${r.length})`, '', '| Arabic | Latin | people | nearest city in the game |', '|---|---|---|---|', ...r.map((p) => `| ${p.ar[0]} | ${p.latin[0] || '—'} | ${p.known ? '= ' + p.known.toLocaleString('en') : 'about ' + p.estimate.toLocaleString('en')} | ${p.nearest} |`), ''] : []; })]),
].join('\n'));
console.log(list.length, left, groups.map(([g]) => `${g} ${n(g)}`).join(', '), '| without a Latin name:', list.filter((p) => !p.latin.length).length, '| towns:', list.filter((p) => p.kind === 'town').length, '| no sub:', list.filter((p) => !p.sub).length);
