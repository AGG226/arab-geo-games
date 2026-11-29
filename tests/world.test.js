// The world cities game (public/data/world/, made by scripts/09-world.js).
//   npm test

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';
import { geoArea, geoContains } from 'd3-geo';
import { Matcher } from '../src/game/matcher.js';
import { capitalEntries, cityEntries, countryEntries, countryQualifiers, stateQualifiers, subdivisionEntries, worldCityEntries } from '../src/game/entries.js';

const read = (p) => JSON.parse(fs.readFileSync(path.join('public/data', p), 'utf8'));
const states = read('world/states.json');
const topo = read('world/map.topo.json');
const map = feature(topo, topo.objects.countries).features;
const arab = read('countries.json');
const isArab = new Set(arab.map((c) => c.id));
const subNames = read('subdivision-names.json');
const worldSubNames = read('world/subdivision-names.json');
const entriesOf = (id) => {
  if (!isArab.has(id)) return worldCityEntries(id, read(`world/cities/${id}.json`), worldSubNames);
  const { fields, rows } = read(`cities/${id}.json`);
  return cityEntries(id, rows.map((r) => Object.fromEntries(fields.map((f, i) => [f, r[i]]))), subNames);
};
const all = states.flatMap((s) => entriesOf(s.id));
const matcher = new Matcher(all, { qualifiers: stateQualifiers(states) });
const find = (text) => { const e = matcher.match(text).entry; return e && `${e.en} ${e.country}`; };

describe('world map', () => {
  it('has a drawable outline and a flag for every state', () => {
    for (const s of states) {
      const f = map.find((x) => x.properties.id === s.id);
      expect(f, s.id).toBeTruthy();
      expect(geoArea(f), s.id).toBeLessThan(2 * Math.PI);
      expect(fs.existsSync(`public/flags/${s.id.toLowerCase()}.svg`), s.id).toBe(true);
    }
  });
  it.each([
    // the UN position outside the Arab world
    ['Simferopol', 34.1, 44.95, 'UA'], ['Sukhumi', 41.01, 43.0, 'GE'], ['Khankendi', 46.75, 39.82, 'AZ'],
    ['Famagusta', 33.9, 35.15, 'CY'], ['Taipei', 121.5, 25.04, 'CN'],
    // Kosovo is its own country here (the one exception)
    ['Pristina', 21.16, 42.66, 'XK'], ['Belgrade', 20.46, 44.81, 'RS'],
    // territories are part of their state
    ['San Juan', -66.1, 18.4, 'US'], ['central Greenland', -42, 72, 'DK'], ['Cayenne', -52.3, 4.9, 'FR'],
    // the Arab world as in the Arab games
    ['Laayoune', -13.2, 27.15, 'MA'], ['Haifa', 34.99, 32.8, 'PS'], ['Majdal Shams', 35.77, 33.27, 'SY'],
    ['Hargeisa', 44.06, 9.56, 'SO'], ['Shalateen', 35.58, 23.13, 'EG'],
  ])('%s is in the right state', (name, lon, lat, id) => {
    expect(map.filter((f) => geoContains(f, [lon, lat])).map((f) => f.properties.id)).toEqual([id]);
  });
});

describe('world subdivision lines', () => {
  const t = read('world/subdivisions.topo.json');
  const lines = feature(t, t.objects.lines).features;
  it('covers the states outside the Arab world, and none inside it', () => {
    const ids = lines.map((f) => f.properties.id);
    expect(ids.filter((id) => isArab.has(id))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(['US', 'BR', 'CN', 'IN', 'RU', 'FR', 'GB', 'DE', 'TR', 'XK', 'UA', 'ZA', 'AU']));
    expect(ids.every((id) => states.some((s) => s.id === id))).toBe(true);
    expect(ids.length).toBeGreaterThan(155);
  });
  it('is a reasonable size', () => {
    expect(fs.statSync('public/data/world/subdivisions.topo.json').size).toBeLessThan(1.5 * 1024 * 1024);
  });
});

describe('world cities', () => {
  it('covers the 193 UN members and 2 observers, apart from the one the map rules leave out, plus Kosovo', () => {
    expect(states).toHaveLength(195);
    for (const s of states) expect(entriesOf(s.id).length, s.id).toBeGreaterThan(0);
  });
  it('has exactly the same Arab cities as the Arab games', () => {
    expect(all.filter((e) => isArab.has(e.country))).toHaveLength(arab.reduce((n, c) => n + c.cities, 0));
  });
  it('every city has a unique id, a name and a position, and can be guessed', () => {
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    const bad = all.filter((e) => !e.ar || !e.en || /[,،]/.test(e.en + e.ar) || !(Math.abs(e.lat) <= 90 && Math.abs(e.lon) <= 180)
      || matcher.match(e.en).status !== 'new');
    expect(bad.map((e) => `${e.id} ${e.en}`)).toEqual([]);
  });
  it('finds well-known cities in both languages', () => {
    expect(find('London')).toBe('London GB');
    expect(find('لندن')).toBe('London GB');
    expect(find('طوكيو')).toBe('Tokyo JP');
    expect(find('New York')).toMatch(/US$/);
    expect(find('نيويورك')).toMatch(/US$/);
    expect(find('القاهرة')).toBe('Cairo EG');
    expect(find('Munich')).toBe('Munich DE');
    expect(find('São Paulo')).toBe(find('sao paulo'));
  });
  it('knows which subdivision each city is in', () => {
    const of = (text) => { const e = matcher.match(text).entry; return `${e.subdivision?.ar} / ${e.subdivision?.en}`; };
    expect(of('Los Angeles')).toBe('كاليفورنيا / California');
    expect(of('Munich')).toBe('بافاريا / Bavaria');
    expect(of('London')).toBe('إنجلترا / England');
    expect(of('Lyon')).toBe('أوفيرن رون ألب / Auvergne-Rhône-Alpes');
    expect(of('Toronto')).toBe('أونتاريو / Ontario');
    expect(of('San Juan, Puerto Rico')).toBe('بورتوريكو / Puerto Rico');
    // countries whose subdivisions were brought up to date
    expect(of('Mombasa')).toBe('مومباسا / Mombasa');
    expect(of('Kumasi')).toBe('أشانتي / Ashanti');
    expect(of('Pokhara, Nepal')).toBe('غانداكي / Gandaki');
    expect(of('Merauke')).toBe('بابوا الجنوبية / South Papua');
    expect(of('Semey')).toBe('أباي / Abai');
    expect(of('Bonga, Ethiopia')).toBe('جنوب غرب إثيوبيا / Southwest Ethiopia');
    expect(of('Vung Tau')).toMatch(/Hồ Chí Minh City/);
    expect(of('Djibo')).toBe('سوم / Soum');
    const counts = { KE: 47, NP: 7, GH: 16, CD: 26, CI: 14, PG: 22, BD: 8, KH: 25, LA: 18, TD: 23, PA: 13, TZ: 31, LU: 12, ID: 38, ET: 14, KZ: 20, VN: 34, BI: 5, BF: 17, HU: 20, IE: 26, PH: 18, LK: 9 };
    for (const [id, n] of Object.entries(counts)) expect(worldSubNames[id].length, id).toBe(n);
    expect(of('Bergen')).toBe('فستلاند / Vestland');
    expect(of('Astana')).toBe('أستانا / Astana');
    expect(of('Taipei')).toBe('تايوان / Taiwan');
    expect(of('Jeddah')).toBe(`${subNames['SA-02'].join(' / ')}`);
    expect(of('Haifa')).toMatch(/حيفا/);
    const without = all.filter((e) => !e.subdivision);
    expect(without.filter((e) => isArab.has(e.country)).map((e) => e.en)).toEqual([]);
    expect(without.length).toBeLessThan(100);
    const bad = all.filter((e) => e.subdivision && !isArab.has(e.country) && (!e.subdivision.ar || !e.subdivision.en || /[,،()]/.test(e.subdivision.ar + e.subdivision.en)));
    expect([...new Set(bad.map((e) => `${e.country} ${e.subdivision.ar} / ${e.subdivision.en}`))]).toEqual([]);
  });
  it('narrows by country, and by territory', () => {
    expect(find('London, Canada')).toBe('London CA');
    expect(find('Paris, USA')).toBe('Paris US');
    expect(find('طرابلس، لبنان')).toMatch(/LB$/);
    expect(find('San Juan, Puerto Rico')).toMatch(/US$/);
    expect(find('Taipei, China')).toMatch(/CN$/);
    expect(find('Pristina, Kosovo')).toBe('Pristina XK');
    expect(find('بريشتينا، كوسوفو')).toBe('Pristina XK');
    expect(find('Belgrade, Serbia')).toBe('Belgrade RS');
    expect(matcher.match('San Juan, Puerto Rico').entry.group).toBe('PR');
  });
  it('files stay within the size limits (a host file may be 25 MB at most)', () => {
    const dir = 'public/data/world/cities';
    const sizes = fs.readdirSync(dir).map((f) => fs.statSync(path.join(dir, f)).size);
    expect(Math.max(...sizes)).toBeLessThan(3 * 1024 * 1024);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(25 * 1024 * 1024);
    expect(fs.statSync('public/data/world/map.topo.json').size).toBeLessThan(4 * 1024 * 1024);
  });
});

describe('the other world games', () => {
  const countries = read('world/countries.json');
  const totals = read('world-totals.json');
  const world = new Matcher(countryEntries(countries, map));
  const capitals = new Matcher(capitalEntries(countries));
  it('countries: each can be drawn and guessed in both languages, and has a flag and a population', () => {
    expect(countries).toHaveLength(195);
    const bad = countries.filter((c) => world.match(c.ar).entry?.id !== c.id || world.match(c.en).entry?.id !== c.id || !c.population
      || !map.some((f) => f.properties.id === c.id) || !fs.existsSync(`public/flags/${c.id.toLowerCase()}.svg`));
    expect(bad.map((c) => c.en)).toEqual([]);
    expect(world.match('USA').entry?.id).toBe('US');
    expect(world.match('Congo').entry?.id).toBe('CG');
    expect(world.match('England').status).toBe('none');
  });
  it('capitals: each can be guessed in both languages', () => {
    const bad = countries.filter((c) => capitals.match(c.capital.ar).status !== 'new' || capitals.match(c.capital.en).status !== 'new' || typeof c.capital.lon !== 'number');
    expect(bad.map((c) => `${c.en}: ${c.capital.ar} / ${c.capital.en}`)).toEqual([]);
    expect(capitals.match('La Paz').entry?.country).toBe('BO');
    expect(capitals.match('Washington').entry?.country).toBe('US');
  });
  it('subdivisions: each can be drawn and guessed with its country', () => {
    const entries = countries.flatMap((c) => {
      if (!c.subdivisions) return [];
      const t = read(`${isArab.has(c.id) ? '' : 'world/'}admin1/${c.id}.topo.json`);
      const list = subdivisionEntries(c.id, feature(t, t.objects.subdivisions).features);
      expect(list.length, c.id).toBe(c.subdivisions);
      return list;
    });
    expect(entries.length).toBe(totals.subdivisions);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
    const m = new Matcher(entries, { qualifiers: countryQualifiers(countries) });
    const bad = entries.filter((e) => {
      const c = countries.find((x) => x.id === e.country);
      const a = geoArea(e.feature);
      // a shared name may lead to a namesake in the same country first
      return !(a > 0 && a < 2 * Math.PI) || m.match(`${e.ar}، ${c.ar}`).entry?.country !== c.id || m.match(`${e.en}, ${c.en}`).entry?.country !== c.id;
    });
    expect(bad.map((e) => `${e.country} ${e.ar} / ${e.en}`)).toEqual([]);
  });
  it('the menu totals match', () => {
    expect(totals).toMatchObject({ countries: 195, capitals: 195, cities: all.length });
  });
});
