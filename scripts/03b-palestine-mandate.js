// Step 3b of the data pipeline: trace Palestine's 16 sub-districts of 1945 from a map image.
//
// No digital (vector) copy of the 1945 boundaries is published under a free licence,
// so this script digitises the Wikimedia Commons map named in data/palestine-mandate.json:
//
//   1. Flood-fill each sub-district on the image, starting from its seed pixel. The
//      thin border lines between sub-districts stop the fill.
//   2. Georeference the image automatically: find the pixel -> longitude/latitude
//      transform that best overlays the image's outline of Palestine on the edited
//      map's outline (from step 3), by maximising their overlap.
//   3. Turn each sub-district's pixels into polygons and convert them to lon/lat.
//
// The result is approximate (about 1 km); step 4 then clips it to Palestine's border
// and fills the gaps left by border lines, labels and lakes.
//
// Output: scripts/.cache/mandate_subdistricts.geojson
// Run with:  node scripts/03b-palestine-mandate.js

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { CACHE, cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { ms } from './lib/ms.js';

const cfg = readJSON('data/palestine-mandate.json');
const pngPath = path.join(CACHE, cfg.source.file);
if (!fs.existsSync(pngPath)) {
  // Download the map once (21 KB) if it is not in the cache yet.
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  const res = await fetch(cfg.source.url, { headers: { 'User-Agent': 'arab-geo-games-data-pipeline' } });
  if (!res.ok) throw new Error(`Could not download the 1945 map: HTTP ${res.status}`);
  fs.writeFileSync(pngPath, Buffer.from(await res.arrayBuffer()));
}
const png = PNG.sync.read(fs.readFileSync(pngPath));
const W = png.width;
const H = png.height;
const rgb = (x, y) => { const i = (y * W + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 24;

// ---------- 1. flood fill ----------
// The map uses a small fixed palette:
//   - each district's sub-districts share one fill colour (six colours),
//   - sub-district border lines are drawn in greys/white,
//   - label text is black / dark grey (and darker shades of the fill colour).
const FILL_COLOURS = [[204, 255, 204], [255, 204, 153], [255, 153, 204], [153, 204, 255], [255, 153, 153], [255, 255, 204]];
const LINE_COLOURS = [[153, 153, 153], [204, 204, 204], [255, 255, 255], [204, 255, 255]];
const fillIndex = (x, y) => FILL_COLOURS.findIndex((f) => same(rgb(x, y), f));
const isLine = (x, y) => LINE_COLOURS.some((c) => same(rgb(x, y), c));
const isText = (x, y) => fillIndex(x, y) === -1 && !isLine(x, y);

// Lines are anti-aliased and sometimes skip a pixel, leaving a 1-pixel gap a fill
// could leak through. So every pixel within 1 pixel of a line counts as a wall.
const wall = new Uint8Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (!isLine(x, y)) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) wall[ny * W + nx] = 1;
      }
    }
  }
}

/** If a seed sits on or next to a line/label, move it to the nearest clear pixel (max 12 px). */
function clearSeed([x0, y0], id) {
  for (let r = 0; r <= 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx;
        const y = y0 + dy;
        if (!wall[y * W + x] && fillIndex(x, y) !== -1) {
          if (r > 0) console.log(`  note: ${id} seed moved ${r}px to [${x}, ${y}] (was on a line or label)`);
          return [x, y];
        }
      }
    }
  }
  throw new Error(`${id}: no clear pixel near seed [${x0}, ${y0}]; move it in data/palestine-mandate.json`);
}

// Pass 1 (strict): from each seed, fill only pixels of exactly its fill colour.
// Label text blocks this pass, so a sub-district may end up as a "core" plus pieces.
const label = new Int16Array(W * H).fill(-1);
const colourOf = []; // fill-colour index of each sub-district
cfg.subdistricts.forEach((sd, k) => {
  const [sx, sy] = clearSeed(sd.seed, sd.id);
  if (label[sy * W + sx] !== -1) throw new Error(`${sd.id}: seed lies in the same region as ${cfg.subdistricts[label[sy * W + sx]].id}`);
  colourOf[k] = fillIndex(sx, sy);
  const stack = [[sx, sy], ...(sd.extraSeeds || []).map((p) => clearSeed(p, sd.id))];
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = y * W + x;
    if (label[i] !== -1 || wall[i] || fillIndex(x, y) !== colourOf[k]) continue;
    label[i] = k;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); // 4-neighbours: no leaks through diagonal gaps
  }
});

// Pass 2 (grow): all regions grow outwards together, one pixel per round, into label
// text and into unclaimed pixels of their own colour, never through a line. Where a
// label is printed across a line, the two neighbours meet in the middle of the text
// instead of one leaking into the other.
let frontier = [];
for (let i = 0; i < W * H; i++) if (label[i] !== -1) frontier.push(i);
while (frontier.length) {
  const next = [];
  for (const i of frontier) {
    const k = label[i];
    const x = i % W;
    const y = (i - x) / W;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (label[j] !== -1 || wall[j]) continue;
      if (isText(nx, ny) || fillIndex(nx, ny) === colourOf[k]) { label[j] = k; next.push(j); }
    }
  }
  frontier = next;
}

// Finally, grow into the wall zone too: same-coloured pixels next to a line, and thin
// strips (a narrow coast, the Hula finger) that the thickened walls swallowed. Real
// line pixels are grey, never a fill colour, so they still stop the growth.
frontier = [];
for (let i = 0; i < W * H; i++) if (label[i] !== -1) frontier.push(i);
while (frontier.length) {
  const next = [];
  for (const i of frontier) {
    const k = label[i];
    const x = i % W;
    const y = (i - x) / W;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (label[j] === -1 && fillIndex(nx, ny) === colourOf[k]) { label[j] = k; next.push(j); }
    }
  }
  frontier = next;
}

// Close the remaining line pixels: district borders are drawn thicker than sub-district
// borders, so after the fills neighbours are still a few pixels apart there. All
// regions grow together for a few more rounds through any pixel, so they meet in the
// middle of the line. (What spills into the sea or a neighbouring country is clipped
// off in step 4.)
frontier = [];
for (let i = 0; i < W * H; i++) if (label[i] !== -1) frontier.push(i);
for (let round = 0; round < 4 && frontier.length; round++) {
  const next = [];
  for (const i of frontier) {
    const x = i % W;
    const y = (i - x) / W;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (label[j] === -1 && fillIndex(nx, ny) === -1) { label[j] = label[i]; next.push(j); }
    }
  }
  frontier = next;
}

// Report any sizeable patch of fill colour that no sub-district reached (a missing seed).
{
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const x0 = i % W;
    const y0 = (i - x0) / W;
    if (seen[i] || label[i] !== -1 || fillIndex(x0, y0) === -1) continue;
    let n = 0;
    const st = [i];
    seen[i] = 1;
    while (st.length) {
      const j = st.pop();
      n++;
      const x = j % W;
      const y = (j - x) / W;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const q = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[q] || label[q] !== -1 || fillIndex(nx, ny) === -1) continue;
        seen[q] = 1;
        st.push(q);
      }
    }
    if (n >= 40) console.log(`  warning: ${n} px of fill colour near [${x0}, ${y0}] belong to no sub-district (add a seed?)`);
  }
}
cfg.subdistricts.forEach((sd, k) => { sd.pixels = label.reduce((n, v) => n + (v === k), 0); });
for (const sd of cfg.subdistricts) console.log(`  ${sd.id.padEnd(8)} ${String(sd.pixels).padStart(6)} px  ${sd.en}`);
// Optional debug picture of the fill: DEBUG_PNG=/path/out.png node scripts/03b-palestine-mandate.js
if (process.env.DEBUG_PNG) {
  const out = new PNG({ width: W, height: H });
  const palette = [[230,25,75],[60,180,75],[255,225,25],[0,130,200],[245,130,48],[145,30,180],[70,240,240],[240,50,230],
    [210,245,60],[250,190,212],[0,128,128],[220,190,255],[170,110,40],[255,250,200],[128,0,0],[170,255,195]];
  for (let i = 0; i < W * H; i++) {
    const c = label[i] === -1 ? [png.data[i * 4] * 0.4, png.data[i * 4 + 1] * 0.4, png.data[i * 4 + 2] * 0.4] : palette[label[i]];
    out.data.set([...c, 255], i * 4);
  }
  fs.writeFileSync(process.env.DEBUG_PNG, PNG.sync.write(out));
}
const tiny = cfg.subdistricts.filter((sd) => sd.pixels < 300);
if (tiny.length) throw new Error(`Flood fill too small (seed probably in a label): ${tiny.map((s) => s.id)}`);

// The image's outline of Palestine = all filled pixels, per row as [start, end) runs.
const rowRuns = [];
for (let y = 0; y < H; y++) {
  const runs = [];
  let start = -1;
  for (let x = 0; x <= W; x++) {
    const on = x < W && label[y * W + x] !== -1;
    if (on && start < 0) start = x;
    if (!on && start >= 0) { runs.push([start, x]); start = -1; }
  }
  rowRuns.push(runs);
}

// ---------- 2. georeference ----------
// Transform: lon = a + b*x ;  lat = c + d*y + e*y²  (the small y² term absorbs the
// map's projection, whichever it is).
const palestine = cacheJSON('edited_countries.json').features.find((f) => f.properties.id === 'PS');
const rings = (palestine.geometry.type === 'Polygon' ? [palestine.geometry.coordinates] : palestine.geometry.coordinates).flat();

/** Longitudes where the polygon's edges cross a given latitude (sorted). */
function crossings(lat) {
  const xs = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[j];
      const [x2, y2] = ring[i];
      if ((y1 > lat) !== (y2 > lat)) xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  return xs.sort((p, q) => p - q);
}
/** Overlap score (intersection over union) of the image outline and the map outline. */
function iou([a, b, c, d, e]) {
  let inter = 0;
  let union = 0;
  for (let y = 0; y < H; y += 2) {
    const lat = c + d * (y + 0.5) + e * (y + 0.5) ** 2;
    const xs = crossings(lat);
    const polyRuns = [];
    for (let i = 0; i + 1 < xs.length; i += 2) polyRuns.push([(xs[i] - a) / b, (xs[i + 1] - a) / b]);
    const imgLen = rowRuns[y].reduce((s, [p, q]) => s + q - p, 0);
    const polyLen = polyRuns.reduce((s, [p, q]) => s + q - p, 0);
    let ov = 0;
    for (const [p, q] of rowRuns[y]) for (const [r, s] of polyRuns) ov += Math.max(0, Math.min(q, s) - Math.max(p, r));
    inter += ov;
    union += imgLen + polyLen - ov;
  }
  return inter / union;
}

// Start from matching bounding boxes, then improve one parameter at a time.
let minX = W, maxX = 0, minY = H, maxY = 0;
rowRuns.forEach((runs, y) => runs.forEach(([p, q]) => {
  minX = Math.min(minX, p); maxX = Math.max(maxX, q); minY = Math.min(minY, y); maxY = Math.max(maxY, y + 1);
}));
let lon0 = Infinity, lon1 = -Infinity, lat0 = Infinity, lat1 = -Infinity;
for (const ring of rings) for (const [x, y] of ring) {
  lon0 = Math.min(lon0, x); lon1 = Math.max(lon1, x); lat0 = Math.min(lat0, y); lat1 = Math.max(lat1, y);
}
const b0 = (lon1 - lon0) / (maxX - minX);
const d0 = -(lat1 - lat0) / (maxY - minY);
let params = [lon0 - b0 * minX, b0, lat1 - d0 * minY, d0, 0];
let best = iou(params);
console.log(`  georeference: start overlap ${(best * 100).toFixed(1)}%`);
let steps = [0.02, b0 * 0.02, 0.02, Math.abs(d0) * 0.02, Math.abs(d0) * 0.0005];
for (let round = 0; round < 60; round++) {
  let improved = false;
  for (let k = 0; k < params.length; k++) {
    for (const dir of [1, -1]) {
      const trial = params.slice();
      trial[k] += dir * steps[k];
      const score = iou(trial);
      if (score > best) { best = score; params = trial; improved = true; }
    }
  }
  if (!improved) steps = steps.map((s) => s / 2);
}
console.log(`  georeference: final overlap ${(best * 100).toFixed(1)}%`);
if (best < 0.9) throw new Error('Georeferencing failed: the outlines overlap less than 90%');
const [a, b, c, d, e] = params;
const toLon = (x) => a + b * x;
const toLat = (y) => c + d * y + e * y * y;

// ---------- 3. pixels -> polygons ----------
// Each horizontal run of same-label pixels becomes a rectangle; mapshaper dissolves
// the rectangles of each sub-district into one polygon.
const rects = [];
for (let y = 0; y < H; y++) {
  let x = 0;
  while (x < W) {
    const k = label[y * W + x];
    if (k === -1) { x++; continue; }
    let x2 = x;
    while (x2 < W && label[y * W + x2] === k) x2++;
    const [L, R, T, B] = [toLon(x), toLon(x2), toLat(y), toLat(y + 1)];
    rects.push({
      type: 'Feature', properties: { id: cfg.subdistricts[k].id },
      geometry: { type: 'Polygon', coordinates: [[[L, B], [L, T], [R, T], [R, B], [L, B]]] },
    });
    x = x2;
  }
}
// Smoothing: each image pixel is ~400 m, so traced lines are stair-stepped. Douglas-Peucker
// simplification with a tolerance of ~1.5 pixels (600 m) straightens the steps into
// diagonal lines. It works on the shared borders (topology), so neighbours stay matched.
const { 'out.json': traced } = await ms(
  '-i in.json -dissolve2 id -simplify dp interval=600 keep-shapes -o out.json format=geojson',
  { 'in.json': { type: 'FeatureCollection', features: rects } });
for (const f of traced.features) {
  const sd = cfg.subdistricts.find((s) => s.id === f.properties.id);
  f.properties = { id: sd.id, sourceName: sd.en, wikidata: sd.wikidata };
}
writeJSON(path.join(CACHE, 'mandate_subdistricts.geojson'), traced);
console.log(`Wrote scripts/.cache/mandate_subdistricts.geojson (${traced.features.length} sub-districts)`);
