// Small Saudi towns and villages (data/saudi-villages.json, made by scripts/tools/village-pick.js)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { lzw } from '../scripts/lib/tiff.js';

const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { cities } = json('data/saudi-villages.json');
const review = json('data/saudi-villages-review.json');
const rows = new Map(json('public/data/cities/SA.json').rows.map((r) => [r[0], r]));

describe('small Saudi places', () => {
  it('have their own permanent ids', () => {
    expect(new Set(cities.map((c) => c.id)).size).toBe(cities.length);
    const others = new Set(json('data/extra-cities.json').cities.map((c) => c.id));
    for (const c of cities) { expect(c.id).toMatch(/^c820\d{6}$/); expect(others.has(c.id)).toBe(false); }
  });
  it('are in the game with both names and a region', () => {
    for (const c of cities) {
      expect([c.id, rows.get(c.id)?.[1], rows.get(c.id)?.[2]]).toEqual([c.id, c.ar, c.en]);
      expect(c.ar, c.id).toMatch(/^[ء-غف-ي 0-9-]+$/);
      expect(c.en, c.id).toMatch(/^[\p{Script=Latin}\p{M}\s'’‘ʼ.-]+$/u);
      expect(c.sub, c.id).toMatch(/^SA-/);
    }
  });
  it('show no estimated population', () => {
    expect(cities.filter((c) => c.population).length).toBeLessThan(30);
    for (const c of cities) if (c.population !== null) expect(c.population).toBeLessThan(10000);
  });
  it('leave out what was rejected by hand', () => {
    for (const c of cities) expect(review.skip[c.osm], c.ar).toBe(undefined);
  });
});

it('the TIFF reader undoes LZW compression', () => {
  // The example in the TIFF 6.0 specification: these 9-bit codes stand for 7 7 7 8 8 7 7 6 6
  const bits = [256, 7, 258, 8, 8, 258, 6, 6, 257].map((c) => c.toString(2).padStart(9, '0')).join('');
  const bytes = bits.match(/.{1,8}/g).map((b) => parseInt(b.padEnd(8, '0'), 2));
  expect([...lzw(Buffer.from(bytes), 9)]).toEqual([7, 7, 7, 8, 8, 7, 7, 6, 6]);
});
