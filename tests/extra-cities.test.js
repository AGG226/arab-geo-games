// Cities that GeoNames doesn't have (data/extra-cities.json, made by scripts/tools/osm-towns-pick.js)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { FIRST_ADDED } from '../src/game/city-edits.js';

const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { cities } = json('data/extra-cities.json');
const rows = new Map(fs.readdirSync('public/data/cities').flatMap((f) => json(`public/data/cities/${f}`).rows.map((r) => [r[0], { country: f.slice(0, 2), row: r }])));

describe('cities from OpenStreetMap', () => {
  it('have their own ids, apart from GeoNames and the city editor', () => {
    expect(new Set(cities.map((c) => c.id)).size).toBe(cities.length);
    for (const c of cities) {
      expect(Number(c.id.slice(1))).toBeGreaterThan(800000000);
      expect(Number(c.id.slice(1))).toBeLessThan(FIRST_ADDED);
    }
  });
  it('are in the game, in their country, with both names and a subdivision', () => {
    for (const c of cities) {
      const found = rows.get(c.id);
      expect([c.id, found?.country, found?.row[1], found?.row[2]]).toEqual([c.id, c.country, c.ar, c.en]);
      expect(c.ar, c.id).toMatch(/^[ء-غف-ي 0-9-]+$/);
      expect(c.en, c.id).toMatch(/\p{Script=Latin}/u);
      expect(c.sub, c.id).toBeTruthy();
    }
  });
  it('have believable populations, or none', () => {
    for (const c of cities) if (c.population !== null) expect(c.population, `${c.id} ${c.en}`).toBeLessThan(300000);
  });
  it('include cities that were missed before', () => {
    const ar = new Set(cities.map((c) => c.ar));
    for (const name of ['رفحاء', 'شرورة', 'بركاء', 'صحم', 'كيهيدي', 'شرشال', 'عين العرب']) expect(ar.has(name), name).toBe(true);
  });
});
