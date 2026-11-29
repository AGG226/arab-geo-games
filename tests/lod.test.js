// Simplified map shapes (src/globe/lod.js): at no size may a shape turn inside out.
//   npm test

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { geoArea } from 'd3-geo';
import { makeLOD, withoutFlippedParts } from '../src/globe/lod.js';

describe('level of detail', () => {
  it('leaves out parts that are the wrong way round', () => {
    const ring = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]];
    const good = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } };
    const bad = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...ring].reverse()] } };
    const [right, wrong] = geoArea(good) < 1 ? [good, bad] : [bad, good];
    expect(withoutFlippedParts(right)).toBe(right);
    expect(withoutFlippedParts(wrong).geometry.coordinates).toEqual([]);
  });
  it('no shape of any map covers more than half the globe, at any zoom', () => {
    const files = ['world.topo.json', 'lakes.topo.json', 'world/map.topo.json',
      ...['admin1', 'world/admin1'].flatMap((d) => fs.readdirSync(`public/data/${d}`).map((f) => `${d}/${f}`))];
    const bad = [];
    for (const file of files) {
      const t = JSON.parse(fs.readFileSync(path.join('public/data', file), 'utf8'));
      const lod = makeLOD(t, Object.keys(t.objects)[0]);
      for (const size of [130, 300, 600, 1500, 4000]) {
        for (const f of lod(size).features) if (geoArea(f) > 2 * Math.PI) bad.push(`${file} ${f.properties?.id} at ${size}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60000);
});
