// Estimates how many people live in the villages of a country, from WorldPop's population grid
// (CC BY 4.0), and lists the villages with 500 or more that the game doesn't have.
//
// Every grid cell (about 100 m) counts for the nearest settlement, if that is within RADIUS km.
// The estimates are first compared with places whose population is known.
//
// Run with:  node scripts/tools/village-estimate.js SA scripts/.cache/worldpop/sau_pop_2024.tif [city-edits.json]
// Output:    scripts/.cache/villages_<CC>.json

import fs from 'node:fs';
import path from 'node:path';
import { cacheJSON, writeJSON, CACHE } from '../lib/io.js';
import { openTiff } from '../lib/tiff.js';
import { makeLocator, makeNearestLocator } from '../lib/geo.js';

const [cc, tif, editsFile] = process.argv.slice(2);
const RADIUS = Number(process.env.RADIUS || 1);
const LIMIT = Number(process.env.LIMIT || 1.5); // a village reaches at most this far (km), so that it doesn't swallow the edge of a city
const t = openTiff(tif);
console.log(t.width, t.height, JSON.stringify(t.info));
const km = (a, b) => { const x = (b.lon - a.lon) * 111.32 * Math.cos(a.lat * Math.PI / 180), y = (b.lat - a.lat) * 110.6; return Math.hypot(x, y); };
const count = (s) => Number(String(s || '').replace(/[\s,٬]/g, '').match(/^\d+/)?.[0]) || null;

// ---------- settlements ----------
const isCountry = makeLocator(cacheJSON('edited_countries.json').features.filter((f) => f.properties.id === cc));
const points = [];
const add = (p) => { // the same place twice (a point and an area, or OpenStreetMap and the game) counts once
  const twin = points.find((x) => Math.abs(x.lat - p.lat) < 0.03 && Math.abs(x.lon - p.lon) < 0.03 && km(x, p) < (x.ar.some((a) => p.ar.includes(a)) ? 2.5 : 0.15));
  if (twin) { twin.ar = [...new Set([...twin.ar, ...p.ar])]; twin.known ??= p.known; } else points.push(p);
};
const edits = editsFile ? JSON.parse(fs.readFileSync(editsFile, 'utf8')).edits : [];
for (const c of cacheJSON('cities.json').filter((x) => x.country === cc && !/^c820\d{6}$/.test(x.id))) { // (c820……: the villages themselves, from an earlier run)
  const e = edits.find((x) => x.id === c.id)?.change || {};
  add({ type: 'game', id: c.id, lat: c.lat, lon: c.lon, ar: [e.ar, c.ar, ...c.aliasesAr].filter(Boolean), en: c.en, known: c.population, year: c.populationYear });
}
for (const e of edits.filter((x) => x.added && x.country === cc && x.change.lat)) add({ type: 'game', id: e.id, lat: e.change.lat, lon: e.change.lon, ar: [e.change.ar].filter(Boolean), en: e.change.en, known: e.change.population });
for (const [file, type] of [['osm_towns.json', 'town'], [`osm_villages_${cc}.json`, 'village']]) {
  const all = cacheJSON(file);
  for (const [osm, p] of Object.entries(all.places || all)) {
    if (p.lat == null || p.abandoned === 'yes' || p.disused === 'yes' || !isCountry(p.lon, p.lat)) continue;
    if (type === 'town' && p.place === 'village') continue;
    add({ type, osm, lat: p.lat, lon: p.lon, ar: [p['name:ar'], p.name].filter(Boolean), en: p['name:en'] || null, known: count(p.population), tags: p });
  }
}
console.log(points.length, 'settlements:', ['game', 'town', 'village'].map((k) => `${k} ${points.filter((p) => p.type === k).length}`).join(', '));

// ---------- share out the grid ----------
// Inhabited cells that touch, or almost touch, form one built-up area. A cell counts for the nearest
// settlement whose own built-up area it belongs to, or else for one within RADIUS km.
const people = new Map(); // cell -> people
const index = (col, row) => row * t.width + col;
let total = 0;
for (let row = 0; row < t.height; row += 512) for (let col = 0; col < t.width; col += 512) {
  for (let r = row; r < Math.min(row + 512, t.height); r++) for (let c = col; c < Math.min(col + 512, t.width); c++) { const v = t.value(c, r); if (v > 0) { people.set(index(c, r), v); total += v; } }
}
console.log('people on the whole grid:', Math.round(total), 'in', people.size, 'cells');
const GAP = Number(process.env.GAP || 2);
const area = new Map(); // cell -> number of its built-up area
const areas = []; // { people, points }
for (const start of people.keys()) {
  if (area.has(start)) continue;
  const n = areas.length;
  const a = { people: 0, points: [] };
  areas.push(a);
  const todo = [start];
  area.set(start, n);
  while (todo.length) {
    const cell = todo.pop();
    a.people += people.get(cell);
    for (let i = -GAP; i <= GAP; i++) for (let j = -GAP; j <= GAP; j++) {
      const next = cell + i * t.width + j;
      if (people.has(next) && !area.has(next)) { area.set(next, n); todo.push(next); }
    }
  }
}
// The built-up area of a settlement: the one at its point, or the nearest within 800 m
for (const p of points) {
  p.estimate = 0;
  const [c, r] = t.colRow(p.lon, p.lat);
  let best = null, d = 9;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const n = area.get(index(c + j, r + i)); const k = Math.hypot(i, j); if (n !== undefined && k < d && areas[n].people > 5) { d = k; best = n; } }
  p.area = best;
  if (best !== null) areas[best].points.push(p);
}
const grid = new Map(); // 0.05° squares
for (const p of points) { const k = `${Math.floor(p.lat / 0.05)} ${Math.floor(p.lon / 0.05)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
let shared = 0;
for (const [cell, v] of people) {
  const [lon, lat] = t.lonLat(cell % t.width, Math.floor(cell / t.width));
  let best = null, d = Infinity;
  for (const p of areas[area.get(cell)].points) { const k = km({ lat, lon }, p); if (k < d) { d = k; best = p; } }
  const gy = Math.floor(lat / 0.05), gx = Math.floor(lon / 0.05);
  if (!best) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(`${gy + i} ${gx + j}`) || []) { const k = km({ lat, lon }, q); if (k < RADIUS && k < d) { d = k; best = q; } }
  if (best) { shared += v; if (d < LIMIT || best.type === 'game') best.estimate += v; }
}
for (const p of points) { // the biggest place in the same built-up area
  const big = p.area === null ? [] : areas[p.area].points.filter((x) => x !== p).sort((x, y) => (y.known || y.estimate) - (x.known || x.estimate));
  p.areaPeople = p.area === null ? 0 : Math.round(areas[p.area].people);
  p.big = big[0] ? { ar: big[0].ar[0], en: big[0].en, known: big[0].known || null, type: big[0].type, km: km(p, big[0]) } : null;
  p.estimate = Math.round(p.estimate);
}
console.log('people shared out:', Math.round(shared));
const ratio = (list) => { const r = list.map((p) => p.estimate / p.known).sort((a, b) => a - b); return list.length ? `${list.length} places, estimate/known: quarter ${r[Math.floor(r.length / 4)].toFixed(2)}, middle ${r[Math.floor(r.length / 2)].toFixed(2)}, three quarters ${r[Math.floor(r.length * 3 / 4)].toFixed(2)}; within a factor 2: ${Math.round(100 * r.filter((x) => x > 0.5 && x < 2).length / r.length)}%` : 'none'; };
for (const [label, lo, hi] of [['under 2,000', 100, 2000], ['2,000–10,000', 2000, 10000], ['10,000–50,000', 10000, 50000]]) console.log(label, ratio(points.filter((p) => p.known >= lo && p.known < hi)));
console.log('villages with a known population', ratio(points.filter((p) => p.type === 'village' && p.known >= 100)));
const over = points.filter((p) => p.type !== 'game' && p.estimate >= 500);
console.log('not in the game with 500+:', over.length, '| known 500+ but estimate below:', points.filter((p) => p.type !== 'game' && p.known >= 500 && p.estimate < 500).length, '| known under 500 but estimate 500+:', points.filter((p) => p.known && p.known < 500 && p.estimate >= 500).length);
writeJSON(path.join(CACHE, `villages_${cc}.json`), points);
