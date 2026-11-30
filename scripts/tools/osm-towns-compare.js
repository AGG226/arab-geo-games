// Lists the cities and towns on OpenStreetMap (scripts/tools/osm-towns-download.js) that the game
// doesn't have. A place counts as "in the game" if a city of the game nearby has its Wikidata
// number, its Arabic name or its Latin name, also when it is spelled differently.
// Changes made in the live city editor can be given as a file (the answer of /api/city-edits?scope=all).
//
// Run with:  node scripts/tools/osm-towns-compare.js [city-edits.json]
// Output:    reports/osm-missing-cities.md and scripts/.cache/osm_missing.json

import fs from 'node:fs';
import path from 'node:path';
import { cacheJSON, readJSON, writeJSON, CACHE } from '../lib/io.js';
import { makeLocator, makeNearestLocator } from '../lib/geo.js';
import { normalize } from '../../src/game/normalize.js';
import { cleanArabic, latinScore, bonesScore } from './osm-names-match.js';

const rules = readJSON('data/city-rules.json');
const isArabic = (s) => /\p{Script=Arabic}/u.test(s || '');
const banned = /israel|إسرائيل|اسرائيل/i;
const km = (a, b) => {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
function alike(a, b) { // 0–1 for two Arabic keys
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

// ---------- the game's cities, with the editor's changes ----------
// (without the ones that came from this comparison before, so that running it again gives the same list)
const extra = new Set(['data/extra-cities.json', 'data/saudi-villages.json'].flatMap((f) => (fs.existsSync(f) ? readJSON(f).cities.map((c) => c.id) : [])));
const cities = new Map(cacheJSON('cities.json').filter((c) => !extra.has(c.id)).map((c) => [c.id, { ...c }]));
const editsFile = process.argv[2];
for (const e of editsFile ? JSON.parse(fs.readFileSync(editsFile, 'utf8')).edits : []) {
  const c = cities.get(e.id) || (e.added ? { id: e.id, country: e.country, aliasesAr: [], aliasesEn: [] } : null);
  if (!c) continue;
  Object.assign(c, e.change);
  const extra = e.change.addNames || [];
  c.aliasesAr = [...c.aliasesAr, ...extra.filter(isArabic)];
  c.aliasesEn = [...c.aliasesEn, ...extra.filter((n) => !isArabic(n))];
  if (c.lat != null) cities.set(e.id, c);
}
const grid = new Map(); // 0.25° squares
const square = (p, i = 0, j = 0) => `${Math.floor(p.lat * 4) + i} ${Math.floor(p.lon * 4) + j}`;
for (const c of cities.values()) {
  c.ars = [c.ar, ...c.aliasesAr].filter(isArabic).map(normalize);
  c.ens = [c.en, ...c.aliasesEn].filter(Boolean);
  const k = square(c);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(c);
}
const nearby = (p) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grid.get(square(p, i, j)) || []))
  .map((c) => ({ c, d: km(p, c) })).filter((x) => x.d <= 25).sort((a, b) => a.d - b.d);

// ---------- OpenStreetMap's places ----------
const world = cacheJSON('edited_countries.json').features;
const findAny = makeLocator(world);
const findArab = makeNearestLocator(world.filter((f) => f.properties.arab), 0.05);
const findSub = makeNearestLocator(cacheJSON('subdivisions.json').features, 0.1);
const count = (s) => { const n = Number(String(s || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[\s,.٬'](?=\d{3}(\D|$))/g, '').match(/^\d+/)?.[0]); return n || null; };
const excluded = new Set(Object.keys(rules.excludeCities));

const found = [];
const dropped = []; // lost because the map's simplified border leaves them outside every Arab country
// Settlements in the West Bank and the Golan (left out of the game): their main name is in Hebrew
const westBank = readJSON(path.join(CACHE, 'gb_PSE_ADM1.geojson')).features.filter((f) => /west/i.test(f.properties.shapeName));
const inWestBank = makeLocator(westBank);
const settlement = (p, country) => /\p{Script=Hebrew}/u.test(p.name) && !isArabic(p.name) && (inWestBank(p.lon, p.lat) || country === 'SY' || [...westBank].some(() => [0.02, -0.02].some((x) => inWestBank(p.lon + x, p.lat) || inWestBank(p.lon, p.lat + x))));
const nearArab = makeNearestLocator(world.filter((f) => f.properties.arab), 0.3);
/** The Arabic and the Latin names of an OpenStreetMap place. */
function namesOf(p) {
  const ar = [...new Set(['name:ar', 'name', 'alt_name:ar', 'alt_name', 'official_name:ar', 'old_name:ar', 'old_name'].flatMap((k) => (p[k] || '').split(';')).map(cleanArabic).filter(Boolean))];
  const en = [...new Set(['name:en', 'int_name', 'name:fr', 'name', 'alt_name:en', 'alt_name:fr', 'alt_name', 'official_name:en', 'old_name:en', 'old_name', 'loc_name'].flatMap((k) => (p[k] || '').split(/[;,]/)).map((s) => s.trim()).filter((s) => s && !isArabic(s) && /\p{Script=Latin}/u.test(s) && !/\p{Script=Hebrew}|\p{Script=Tifinagh}/u.test(s) && !banned.test(s)))];
  return { ar, en };
}
for (const [osm, p] of Object.entries(cacheJSON('osm_towns.json').places)) {
  if (p.lat == null || p.abandoned === 'yes' || p.disused === 'yes') continue;
  const inside = findAny(p.lon, p.lat);
  const hit = inside ? (inside.properties.arab ? inside : null) : findArab(p.lon, p.lat)?.feature;
  const population = count(p.population);
  const { ar, en } = namesOf(p);
  if (!hit) {
    const n = p.place !== 'village' && nearArab(p.lon, p.lat)?.feature.properties.id;
    const inGame = nearby(p).some((x) => fit({ ar, en, wikidata: p.wikidata }, x) > 0);
    if (n && !inGame && (!inside || ar.length)) dropped.push({ osm, ar, en, population, place: p.place, wikidata: p.wikidata || null, lat: p.lat, lon: p.lon, country: n, in: inside?.properties.id || 'sea' });
    continue;
  }
  if (settlement(p, hit.properties.id)) continue;
  if (population !== null && population < 500) continue;
  if (p.place === 'village' && population === null) continue;
  found.push({ osm, ar, en, population, place: p.place, wikidata: p.wikidata || null, lat: p.lat, lon: p.lon, country: hit.properties.id, sub: findSub(p.lon, p.lat)?.feature.properties.id || null });
}

/** How well a place fits one of the game's cities: 0 = not at all. */
function fit(p, { c, d }) {
  if (p.wikidata && p.wikidata === c.wikidata) return 2;
  let best = 0;
  for (const a of p.ar) { const k = normalize(a); for (const b of c.ars) best = Math.max(best, k === b ? 1 : alike(k, b) - 0.03); }
  for (const a of p.en) for (const b of c.ens) best = Math.max(best, latinScore(a, b));
  if (!c.ars.length) for (const a of p.ar) for (const b of c.ens) best = Math.max(best, bonesScore(a, b) - 0.05);
  // A long name that contains the other one ("Sebt Gzoula" / "Gzoula")
  for (const a of p.ar) { const k = normalize(a); for (const b of c.ars) if (Math.min(k.length, b.length) >= 4 && (k.includes(b) || b.includes(k)) && d < 8) best = Math.max(best, 0.82); }
  return best >= (d < 3 ? 0.65 : d < 8 ? 0.75 : d < 14 ? 0.88 : 0.97) ? best : 0;
}
const missing = [];
let same = 0;
for (const p of found) {
  const near = nearby(p);
  if (near.some((x) => fit(p, x) > 0)) { same++; continue; }
  const bigger = near.filter((x) => (x.c.population || 0) > (p.population || 0)).map((x) => ({ ...x, reach: Math.min(8, 0.6 + Math.sqrt((x.c.population || 0) / 1500) * 0.25) })).find((x) => x.d < x.reach);
  missing.push({ ...p, nearest: near[0] ? { id: near[0].c.id, ar: near[0].c.ar, en: near[0].c.en, d: near[0].d } : null, within: bigger ? { en: bigger.c.en, d: bigger.d } : null });
}
// The same place drawn twice (a point and an area) counts once
missing.sort((a, b) => (b.population || 0) - (a.population || 0) || (a.place < b.place ? -1 : 1));
const list = [];
for (const m of missing) {
  const twin = list.find((x) => Math.abs(x.lat - m.lat) < 0.06 && Math.abs(x.lon - m.lon) < 0.06 && ((m.wikidata && m.wikidata === x.wikidata) || m.ar.some((a) => x.ar.some((b) => normalize(a) === normalize(b))) || m.en.some((a) => x.en.some((b) => latinScore(a, b) > 0.9))));
  if (twin) { twin.ar = [...new Set([...twin.ar, ...m.ar])]; twin.en = [...new Set([...twin.en, ...m.en])]; twin.population ??= m.population; twin.wikidata ??= m.wikidata; } else list.push(m);
}
writeJSON(path.join(CACHE, 'osm_missing.json'), list);
writeJSON(path.join(CACHE, 'osm_dropped.json'), dropped);
// ---------- the report ----------
const name = new Map(world.map((f) => [f.properties.id, f.properties.en || f.properties.name || f.properties.id]));
const kind = (m) => (m.within || (m.nearest && m.nearest.d < 1.5) ? 'part' : 'new');
const row = (m) => `| ${m.ar[0] || '—'} | ${m.en[0] || '—'} | ${m.place} | ${m.population ? m.population.toLocaleString('en') : '—'} | ${m.nearest ? `${m.nearest.ar} (${m.nearest.en}), ${m.nearest.d.toFixed(1)} km` : 'none within 25 km'} |`;
const head = ['| Arabic | English | kind | population | nearest city in the game |', '|---|---|---|---|---|'];
const towns = list.filter((m) => m.place !== 'village');
const villages = list.filter((m) => m.place === 'village');
const codes = [...new Set(list.map((m) => m.country))].sort();
const n = (a, c, f = () => true) => a.filter((m) => m.country === c && f(m)).length;
const total = (c) => [n(towns, c, (m) => kind(m) === 'new'), n(towns, c, (m) => kind(m) === 'new' && m.population >= 5000), n(towns, c, (m) => kind(m) === 'part'), n(villages, c)];
const sum = codes.map(total).reduce((a, b) => a.map((x, i) => x + b[i]));
const line = (label, t) => `| ${label} | ${t.join(' | ')} |`;
const sections = (a) => codes.flatMap((c) => { const r = a.filter((m) => m.country === c); return r.length ? [`### ${name.get(c)} (${r.length})`, '', ...head, ...r.map(row), ''] : []; });
fs.writeFileSync('reports/osm-missing-cities.md', [
  '# Cities and towns on OpenStreetMap that the game does not have', '', 'Made by `scripts/tools/osm-towns-compare.js`. Names and populations are OpenStreetMap\'s (ODbL) and were not checked one by one. Nothing here has been added to the game.', '',
  '| Country | cities and towns missing | of them 5,000+ people | probably part of, or the same as, a city in the game | villages with 500+ people |', '|---|---|---|---|---|', ...codes.map((c) => line(name.get(c), total(c))), line('**all**', sum), '',
  '## 1. Lost by the map', '', 'The map\'s simplified borders put these outside the Arab world (in the sea or a neighbouring country).', '', '| Arabic | English | population | country | the map puts it in |', '|---|---|---|---|---|', ...dropped.map((m) => `| ${m.ar[0] || '—'} | ${m.en[0] || '—'} | ${m.population?.toLocaleString('en') || '—'} | ${name.get(m.country)} | ${m.in} |`), '',
  '## 2. Cities and towns missing', '', ...sections(towns.filter((m) => kind(m) === 'new')),
  '## 3. Probably part of, or the same as, a city in the game', '', ...sections(towns.filter((m) => kind(m) === 'part')),
].join('\n'));
fs.writeFileSync('reports/osm-missing-villages.md', ['# Villages with 500+ people on OpenStreetMap that the game does not have', '', 'Many of the populations are old censuses (Syria and Yemen: 2004), and a few are plainly wrong.', '', ...sections(villages)].join('\n'));
console.log(`${found.length} OpenStreetMap places, ${same} in the game; missing: ${towns.length} cities and towns, ${villages.length} villages; lost by the map: ${dropped.length}`);
console.log(sum);
