// Draws the map-edit preview page (preview.html). Developer tool only.

import { geoMercator, geoPath, geoContains } from 'd3-geo';
import edits from '../data/map-edits.json';
import subdivisionConfig from '../data/subdivision-sources.json';
import { feature, mesh } from 'topojson-client';

const COLORS = {
  edited: '#f5b942', arab: '#6e6e6e', other: '#3c3c3c', neutral: '#2a4a3a',
  border: '#9a9a9a', sub: 'rgba(0,0,0,0.55)', point: '#ff5c5c', label: '#fff',
};

// Each inset: what it shows, which country to highlight, and the area [W, S, E, N].
const INSETS = [
  { title: 'Rule 1 · Western Sahara is part of Morocco', country: 'MA', box: [-18.5, 20.3, -5, 31], note: "One Morocco, no internal border; Laâyoune-Sakia El Hamra and Dakhla-Oued Ed-Dahab regions." },
  { title: 'Rule 2 · Palestine: north and centre (14 of the 16 sub-districts of 1945)', country: 'PS', box: [34.55, 31.15, 35.75, 33.4], wide: true, tall: 1000, subLabels: true, hidePoints: true, note: 'Lines inside = the sub-districts of 1945, traced from the Wikimedia Commons map. Mount Scopus is merged in.' },
  { title: 'Rule 2 · Palestine, whole country', country: 'PS', box: [33.9, 29.4, 36.2, 33.4], tall: 700, subLabels: true, hidePoints: true, note: 'Gaza runs down the coast to Rafah; Bir al-Sabi\' (Beersheba) covers the south.' },
  { title: 'Rule 3 · Golan Heights in Syria', country: 'SY', box: [35.3, 32.5, 36.3, 33.6], note: 'Part of Quneitra governorate. Shebaa Farms left as the source draws them.' },
  { title: 'Rule 4 · Somaliland in Somalia', country: 'SO', box: [41.5, 7, 51.8, 12.3], note: 'No internal border; Awdal, Woqooyi Galbeed, Togdheer, Sool and Sanaag regions.' },
  { title: "Rule 5 · Hala'ib Triangle in Egypt; Bir Tawil in Sudan", country: 'EG', also: ['SD'], box: [32.5, 20.8, 38, 24.2], note: "Hala'ib is in Red Sea governorate; Bir Tawil (approved default) is in Sudan." },
  { title: 'Rule 6 · Abu Musa and the Tunbs in the UAE', country: 'AE', box: [54.5, 25.4, 56.6, 26.6], note: 'Abu Musa -> Sharjah; Greater and Lesser Tunb -> Ras Al Khaimah.' },
  { title: 'Rule 7 · Comoros = 3 islands; Mayotte is French', country: 'KM', box: [42.9, -13.3, 45.6, -11.1], note: 'Grande Comore, Mohéli, Anjouan. Mayotte (bottom right) is grey.' },
  { title: 'Rule 8 · Tiran and Sanafir in Saudi Arabia', country: 'SA', box: [34.0, 27.4, 35.3, 28.5], note: 'Both islands are in Tabuk region.' },
  { title: 'Abyei is part of Sudan', country: 'SD', box: [26.5, 8.3, 30.5, 11.2], note: "Its own unit in Sudan's subdivision game: the Abyei Area (منطقة أبيي)." },
  { title: 'Rule 8 · Ceuta and Melilla (Spain)', country: 'MA', box: [-6.2, 34.6, -1.8, 36.2], note: 'Approved default: left as Spanish.' },
  { title: 'Overview · the 22 countries with their subdivisions', country: null, box: [-18, -13, 60.5, 38], wide: true, note: '' },
];

const [world, countries] = await Promise.all([
  fetch('/data/world.topo.json').then((r) => r.json()),
  fetch('/data/countries.json').then((r) => r.json()),
]);
const land = feature(world, world.objects.countries).features;
const admin1 = {};
await Promise.all(countries.map(async (c) => {
  const topo = await fetch(`/data/admin1/${c.id}.topo.json`).then((r) => r.json());
  admin1[c.id] = { topo, features: feature(topo, topo.objects.subdivisions).features };
}));

// Test points: work out (in the browser, from the published files) where each one lands.
const allSubs = Object.values(admin1).flatMap((a) => a.features);
const checks = [...edits.checks, ...subdivisionConfig.checks].map((chk) => {
  const country = land.find((f) => geoContains(f, chk.point))?.properties.id || 'sea';
  const sub = allSubs.find((f) => geoContains(f, chk.point))?.properties;
  const subName = sub ? (sub.playable === 0 ? 'rest of Palestine' : sub.en || sub.id) : '';
  return { ...chk, got: [country, subName].filter(Boolean).join(' / ') };
});
// Remove duplicates (some points are checked by both files)
const seenNames = new Set();
const uniqueChecks = checks.filter((c) => !seenNames.has(c.name) && seenNames.add(c.name));

const grid = document.getElementById('grid');
for (const inset of INSETS) {
  const fig = document.createElement('figure');
  if (inset.wide) fig.className = 'wide';
  const canvas = document.createElement('canvas');
  const cap = document.createElement('figcaption');
  cap.innerHTML = `<b>${inset.title}</b><small>${inset.note}</small>`;
  fig.append(canvas, cap);
  grid.append(fig);
  draw(canvas, inset);
}

function draw(canvas, inset) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.parentElement.clientWidth;
  const [w, s, e, n] = inset.box;
  const projection = geoMercator();
  // Clockwise ring (d3 reads an anticlockwise one as "everything except this box")
  const outline = { type: 'Polygon', coordinates: [[[w, s], [w, n], [e, n], [e, s], [w, s]]] };
  // Height follows the box's shape (Mercator), capped so tall boxes stay readable.
  projection.fitWidth(width, outline);
  const [[, y0], [, y1]] = geoPath(projection).bounds(outline);
  const height = Math.min(Math.round(y1 - y0), inset.tall || (inset.wide ? 560 : 420));
  projection.fitExtent([[4, 4], [width - 4, height - 4]], outline);
  // Clip drawing to the panel, and leave out Antarctica: it contains the South Pole,
  // which Mercator places at infinity, so its fill would cover the whole panel.
  projection.clipExtent([[0, 0], [width, height]]);

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const path = geoPath(projection, ctx);
  const highlight = new Set([inset.country, ...(inset.also || [])]);

  // Countries
  for (const f of land) {
    const id = f.properties.id;
    if (id === 'ATA') continue;
    ctx.beginPath(); path(f);
    ctx.fillStyle = id === 'XAB' ? COLORS.neutral : highlight.has(id) ? COLORS.edited : f.properties.arab ? COLORS.arab : COLORS.other;
    ctx.fill();
  }
  // Non-playable "rest" areas (Palestine outside the governorates) in a darker tone
  for (const c of countries) {
    for (const f of admin1[c.id].features) {
      if (f.properties.playable === 0) {
        ctx.beginPath(); path(f);
        ctx.fillStyle = highlight.has(c.id) ? '#9c7426' : '#555';
        ctx.fill();
      }
    }
  }
  // Subdivision lines (only between subdivisions, not along the coast)
  ctx.lineWidth = inset.country ? 1.2 : 0.4;
  ctx.strokeStyle = COLORS.sub;
  for (const c of countries) {
    if (inset.country && !highlight.has(c.id)) continue;
    const { topo } = admin1[c.id];
    ctx.beginPath(); path(mesh(topo, topo.objects.subdivisions, (a, b) => a !== b)); ctx.stroke();
  }
  // Country borders
  ctx.lineWidth = inset.wide ? 0.5 : 1;
  ctx.strokeStyle = COLORS.border;
  ctx.beginPath(); path(mesh(world, world.objects.countries, (a, b) => a !== b)); ctx.stroke();

  // Sub-district names (Arabic over English) at each unit's centre
  if (inset.subLabels) {
    ctx.textAlign = 'center';
    for (const f of admin1[inset.country].features) {
      const [cx, cy] = path.centroid(f);
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = '#111';
      ctx.fillText(f.properties.ar || '', cx, cy - 2);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(f.properties.en || '', cx, cy + 12);
    }
    ctx.textAlign = 'start';
  }

  // Test points inside this inset
  ctx.font = '11px system-ui, sans-serif';
  for (const chk of uniqueChecks) {
    const [x, y] = chk.point;
    if (inset.hidePoints || (inset.wide && !inset.country) || x < w || x > e || y < s || y > n) continue;
    const [px, py] = projection(chk.point);
    ctx.fillStyle = COLORS.point;
    ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS.label;
    ctx.fillText(`${chk.name} → ${chk.got}`, px + 5, py - 4);
  }
}
