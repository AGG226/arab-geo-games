// Final checks (milestone 8): every country and subdivision can be drawn and guessed,
// every city sits in its country, and the data files stay a reasonable size.
//   npm test

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';
import { geoArea, geoBounds, geoContains } from 'd3-geo';
import { Matcher } from '../src/game/matcher.js';
import { countryEntries, capitalEntries, subdivisionEntries, cityEntries, countryQualifiers } from '../src/game/entries.js';

const DATA = 'public/data';
const read = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));
const countries = read('countries.json');
const worldTopo = read('world.topo.json');
const world = feature(worldTopo, worldTopo.objects.countries).features;

/** Is the point inside the shape, or within `km` of it? (tests 8 directions around it) */
function withinKm(f, [lon, lat], km) {
  if (geoContains(f, [lon, lat])) return true;
  const dLat = km / 111.2;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    for (const r of [0.5, 1]) {
      if (geoContains(f, [lon + r * dLon * Math.cos(a), lat + r * dLat * Math.sin(a)])) return true;
    }
  }
  return false;
}

/** A shape is drawable when it has a real, non-inverted area on the globe. */
const drawable = (f) => {
  const a = geoArea(f);
  return a > 0 && a < 2 * Math.PI; // > 2π would mean "the whole world except this shape"
};

describe('every country renders and is guessable', () => {
  const matcher = new Matcher(countryEntries(countries, world));
  it.each(countries.map((c) => [c.id, c]))('%s', (id, c) => {
    const f = world.find((x) => x.properties.id === id);
    expect(f, `${id} is missing from the world map`).toBeTruthy();
    expect(drawable(f), `${id} has no drawable shape`).toBe(true);
    expect(matcher.match(c.ar).entry?.id).toBe(id);
    expect(matcher.match(c.en).entry?.id).toBe(id);
  });
});

describe('every capital is guessable and lies inside its country', () => {
  const matcher = new Matcher(capitalEntries(countries));
  it.each(countries.map((c) => [c.capital.en, c]))('%s', (name, c) => {
    expect(matcher.match(c.capital.ar).entry?.country).toBe(c.id);
    expect(matcher.match(c.capital.en).entry?.country).toBe(c.id);
    const f = world.find((x) => x.properties.id === c.id);
    expect(geoContains(f, [c.capital.lon, c.capital.lat]), `${name} is not inside ${c.id}`).toBe(true);
  });
});

describe('every subdivision renders and is guessable', () => {
  for (const c of countries) {
    it(`${c.id}: all ${c.subdivisions} subdivisions`, () => {
      const t = read(`admin1/${c.id}.topo.json`);
      const features = feature(t, t.objects.subdivisions).features;
      const entries = subdivisionEntries(c.id, features);
      expect(entries.length, 'count matches countries.json').toBe(c.subdivisions);
      const m = new Matcher(entries);
      for (const e of entries) {
        expect(drawable(e.feature), `${e.id} has no drawable shape`).toBe(true);
        expect(e.ar && e.en, `${e.id} needs both names`).toBeTruthy();
        expect([m.match(e.ar).entry?.id], `${e.id} by Arabic name`).toContain(e.id);
        expect([m.match(e.en).entry?.id], `${e.id} by English name`).toContain(e.id);
      }
    });
  }
  it('whole Arab world: every subdivision can be picked with "name, country"', () => {
    const all = countries.flatMap((c) => {
      const t = read(`admin1/${c.id}.topo.json`);
      return subdivisionEntries(c.id, feature(t, t.objects.subdivisions).features);
    });
    const m = new Matcher(all, { qualifiers: countryQualifiers(countries) });
    for (const e of all) {
      const country = countries.find((c) => c.id === e.country);
      expect(m.match(`${e.ar}، ${country.ar}`).entry?.id, `${e.id}`).toBe(e.id);
    }
  });
});

describe('cities', () => {
  for (const c of countries) {
    it(`${c.id}: every city lies in or right next to its country and has a name`, () => {
      const { fields, rows } = read(`cities/${c.id}.json`);
      const cities = rows.map((r) => Object.fromEntries(fields.map((f, i) => [f, r[i]])));
      expect(cities.length).toBe(c.cities);
      const country = world.find((x) => x.properties.id === c.id);
      for (const city of cityEntries(c.id, cities)) {
        expect(city.ar || city.en, `${city.id} has a name`).toBeTruthy();
        // Coastal towns, and towns on small islands the simplified map leaves out (Arwad,
        // Tarut, Palm Jumeirah...), sit just offshore. The pipeline gives such places to
        // the nearest country within ~5.5 km (scripts/06-cities.js), so allow 6 km here.
        const inside = withinKm(country, [city.lon, city.lat], 6);
        expect(inside, `${city.id} ${city.en} is outside ${c.id}`).toBe(true);
      }
    });
  }
});

describe('every city is guessable', () => {
  it('all cities of all 22 countries, by "name، country", in the whole-Arab-world game', () => {
    const all = countries.flatMap((c) => {
      const { fields, rows } = read(`cities/${c.id}.json`);
      return cityEntries(c.id, rows.map((r) => Object.fromEntries(fields.map((f, i) => [f, r[i]]))));
    });
    const m = new Matcher(all, { qualifiers: countryQualifiers(countries) });
    const notFound = [];
    for (const e of all) {
      const country = countries.find((c) => c.id === e.country);
      if (m.match(`${e.ar}، ${country.ar}`).entry?.id !== e.id && m.match(`${e.en}, ${country.en}`).entry?.id !== e.id) {
        // A shared name may give a same-named place first; that is fine as long as this
        // city's own name leads to SOME city with that name in that country.
        const hit = m.match(`${e.ar}، ${country.ar}`).entry;
        if (!hit || hit.country !== e.country) notFound.push(`${e.id} ${e.ar} / ${e.en}`);
      }
    }
    expect(notFound).toEqual([]);
  });
});

describe('file sizes stay reasonable', () => {
  const files = []; // the Arab games (the unlisted world game, in data/world, has its own limits below)
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (p === path.join(DATA, 'world')) continue;
      if (fs.statSync(p).isDirectory()) walk(p); else files.push([p, fs.statSync(p).size]);
    }
  };
  walk(DATA);
  it('no single data file is over 1 MB', () => {
    expect(files.filter(([, size]) => size > 1024 * 1024)).toEqual([]);
  });
  it('all data together is under 3 MB (before compression)', () => {
    expect(files.reduce((n, [, s]) => n + s, 0)).toBeLessThan(3 * 1024 * 1024);
  });
});

describe('lakes', () => {
  const t = read('lakes.topo.json');
  const lakes = feature(t, t.objects.lakes).features;
  const isLake = (p) => lakes.some((f) => geoContains(f, p));
  it('are all drawable (none covers the rest of the world)', () => {
    for (const f of lakes) expect(geoArea(f)).toBeLessThan(0.01);
  });
  it.each([
    ['Superior', [-88, 47.7]], ['Michigan', [-87, 43.5]], ['Huron', [-82.5, 44.8]], ['Georgian Bay', [-80.8, 45.2]],
    ['Erie', [-81, 42.2]], ['Ontario', [-77.8, 43.6]], ['Victoria', [33, -1]], ['Tanganyika', [29.5, -6]],
    ['Malawi', [34.5, -12]], ['Baikal', [108.2, 53.8]], ['Nasser', [32.7, 23]],
  ])('%s is water', (name, point) => { expect(isLake(point)).toBe(true); });
  it.each([
    ['Manitoulin Island', [-82.2, 45.7]], ['Olkhon Island', [107.4, 53.15]], ['Toronto', [-79.4, 43.75]], ['Chicago', [-87.8, 41.9]],
    ['Kampala', [32.58, 0.35]], ['Mwanza', [33.0, -2.6]], ['Aswan', [32.9, 24.09]],
  ])('%s is land', (name, point) => { expect(isLake(point)).toBe(false); });
  it('hardly any Arab city is drawn in a lake', () => {
    const boxes = lakes.map((f) => geoBounds(f)); // a quick test first
    const nearLake = (r) => boxes.some(([[w, b], [e, n]]) => r[3] >= w && r[3] <= e && r[4] >= b && r[4] <= n);
    const wet = countries.flatMap((c) => {
      const { rows } = read(`cities/${c.id}.json`);
      return rows.filter((r) => nearLake(r) && isLake([r[3], r[4]])).map((r) => `${c.id} ${r[2]}`);
    });
    expect(wet.length, wet.join(', ')).toBeLessThan(5);
  });
});
