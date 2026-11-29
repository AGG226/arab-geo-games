// Newer subdivisions from geoBoundaries for countries where Natural Earth is out of date
// (list and rules: data/world-subdivision-sources.json). Used by 10-world-subdivisions.js.

import { createRequire } from 'node:module';
import { cacheJSON } from './io.js';
import { ms } from './ms.js';
import { fixWindingForD3, makeNearestLocator } from './geo.js';

const { geoArea, geoCentroid } = createRequire(import.meta.url)('d3-geo');
const collection = (features) => ({ type: 'FeatureCollection', features });

/**
 * One country's units: [{ type: 'Feature', properties: { unit }, geometry }]
 * @param {object} source   its entry in world-subdivision-sources.json
 * @param {Array} ne        Natural Earth's subdivisions of that country
 * @param {object} outline  the country's outline on our map
 */
export async function unitsFromGeoBoundaries(source, ne, outline) {
  const raw = cacheJSON(`gbw_${source.iso3}_${source.level}.geojson`).features.map(fixWindingForD3);
  let shapes = raw.map((f) => ({ type: 'Feature', properties: { unit: f.properties.shapeName }, geometry: f.geometry }));

  if (source.split) shapes = await splitUnits(source.split, ne, raw);
  else if (source.level === 'ADM2') {
    // Each district belongs to the unit it lies in, unless "move" names a newer unit
    const locate = makeNearestLocator(ne, 1);
    const moves = new Map();
    for (const [to, lists] of Object.entries(source.move)) {
      for (const list of lists) {
        const [from, districts] = list.split(': ');
        for (const d of districts.split(', ')) moves.set(`${from}|${d}`, to);
      }
    }
    const used = new Set();
    for (const s of shapes) {
      const district = s.properties.unit;
      const base = locate(...geoCentroid(s))?.feature.properties.name;
      const key = [`${base}|${district}`, `*|${district}`].find((k) => moves.has(k));
      if (key) used.add(key);
      s.properties.unit = key ? moves.get(key) : base;
    }
    const unused = [...moves.keys()].filter((k) => !used.has(k) && k !== '*|Kepulauan Seribu');
    if (unused.length) throw new Error(`${source.iso3}: districts not found: ${unused.join('; ')}`);

    for (const name of source.keep || []) {
      const kept = ne.filter((f) => f.properties.name === name);
      if (!kept.length) throw new Error(`${source.iso3}: no unit called "${name}"`);
      const { 'out.json': rest } = await ms('-i a.json -erase b.json -o out.json format=geojson', { 'a.json': collection(shapes), 'b.json': collection(kept) });
      shapes = [...rest.features.filter((f) => f.geometry), ...kept.map((f) => ({ type: 'Feature', properties: { unit: name }, geometry: f.geometry }))];
    }

    // Areas the file leaves empty go to their Natural Earth unit (or as "gaps" says)
    const { 'out.json': empty } = await ms('-i a.json -erase b.json -explode -o out.json format=geojson',
      { 'a.json': collection(ne), 'b.json': collection(shapes) });
    for (const f of empty.features.filter((x) => x.geometry).map(fixWindingForD3)) {
      if (geoArea(f) * 6371 ** 2 < 150) continue; // slivers along the edges
      const [lon, lat] = geoCentroid(f);
      const rule = (source.gaps?.[f.properties.name] || []).find(({ box }) => lon >= box[0] && lat >= box[1] && lon <= box[2] && lat <= box[3]);
      shapes.push({ type: 'Feature', properties: { unit: rule ? rule.to : f.properties.name }, geometry: f.geometry });
    }
  }
  const { 'out.json': units } = await ms(
    '-i in.json snap -clean gap-fill-area=200km2 -dissolve2 unit -clip outline.json -o out.json format=geojson',
    { 'in.json': collection(shapes), 'outline.json': outline });
  return units.features.filter((f) => f.geometry).map(fixWindingForD3);
}

/** Natural Earth's units, with some of them cut into newer ones (see "split" in the sources file). */
async function splitUnits(split, ne, districts) {
  const shapes = ne.filter((f) => !split[f.properties.name])
    .map((f) => ({ type: 'Feature', properties: { unit: f.properties.name }, geometry: f.geometry }));
  for (const [name, rules] of Object.entries(split)) {
    let left = collection(ne.filter((f) => f.properties.name === name));
    for (const { district, box, to } of rules) {
      let area = left;
      if (district !== '*') {
        const found = districts.filter((f) => f.properties.shapeName === district);
        if (!found.length) throw new Error(`No district called "${district}"`);
        area = (await ms('-i a.json -clip b.json -o out.json format=geojson', { 'a.json': area, 'b.json': collection(found) }))['out.json'];
      }
      if (box) area = (await ms(`-i a.json -clip bbox=${box.join()} -o out.json format=geojson`, { 'a.json': area }))['out.json'];
      const taken = (area.features || []).filter((f) => f.geometry);
      if (!taken.length) continue;
      shapes.push(...taken.map((f) => ({ type: 'Feature', properties: { unit: to }, geometry: f.geometry })));
      left = (await ms('-i a.json -erase b.json -o out.json format=geojson', { 'a.json': left, 'b.json': collection(taken) }))['out.json'];
      left = collection((left.features || []).filter((f) => f.geometry));
      if (!left.features.length) break;
    }
  }
  // Slivers along the cuts: small bits are dropped here and filled in by -clean afterwards
  const { 'out.json': parts } = await ms('-i in.json -explode -o out.json format=geojson', { 'in.json': collection(shapes) });
  return parts.features.filter((f) => f.geometry && (!isCut(f, split) || geoArea(fixWindingForD3(f)) * 6371 ** 2 > 150));
}

const isCut = (f, split) => Object.values(split).some((rules) => rules.some((r) => r.to === f.properties.unit));
