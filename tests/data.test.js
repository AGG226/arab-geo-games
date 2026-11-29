// Checks on the generated files in public/data/ (run `npm run data` first).
//   npm test

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const DATA = path.resolve('public/data');
const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk(DATA);

describe('generated data', () => {
  it('never contains the name "Israel" in any language (rule 2)', () => {
    // (not the Canadian town Disraeli, in the world cities game)
    const banned = /(?<!d)israel|إسرائيل|اسرائيل|ישראל/i;
    const offenders = files.filter((f) => banned.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('has the 22 countries, each with a population and capital', () => {
    const countries = JSON.parse(fs.readFileSync(path.join(DATA, 'countries.json'), 'utf8'));
    expect(countries).toHaveLength(22);
    for (const c of countries) {
      expect(c.ar, c.id).toBeTruthy();
      expect(c.en, c.id).toBeTruthy();
      expect(c.population, c.id).toBeGreaterThan(0);
      expect(c.populationYear, c.id).toBeGreaterThan(1990);
      expect(c.capital.ar, c.id).toBeTruthy();
      expect(c.capital.lon, c.id).toBeTypeOf('number');
    }
  });

  it('has the sources file the Credits page needs', () => {
    const sources = JSON.parse(fs.readFileSync(path.join(DATA, 'sources.json'), 'utf8'));
    expect(sources.map((s) => s.name)).toEqual(expect.arrayContaining(['GeoNames', 'Wikidata', 'geoBoundaries', 'OpenStreetMap contributors']));
  });

  it('has a subdivision file and a city file for every country', () => {
    const countries = JSON.parse(fs.readFileSync(path.join(DATA, 'countries.json'), 'utf8'));
    for (const c of countries) {
      expect(fs.existsSync(path.join(DATA, 'admin1', `${c.id}.topo.json`)), c.id).toBe(true);
      expect(fs.existsSync(path.join(DATA, 'cities', `${c.id}.json`)), c.id).toBe(true);
    }
  });
});
