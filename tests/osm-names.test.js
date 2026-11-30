// Arabic names taken from OpenStreetMap (scripts/tools/osm-names-match.js)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { cleanArabic, latinScore, bonesScore, pick } from '../scripts/tools/osm-names-match.js';

const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { names, suggestions } = json('data/osm-arabic-names.json');
const review = json('data/osm-names-review.json');
const rows = new Map(fs.readdirSync('public/data/cities').flatMap((f) => json(`public/data/cities/${f}`).rows).map((r) => [r[0], r]));

describe('comparing names', () => {
  it('knows the same name in different romanizations', () => {
    expect(latinScore('Ţurayf', 'Turaif')).toBeGreaterThan(0.85);
    expect(latinScore('Berrechid', 'Midelt')).toBeLessThan(0.5);
  });
  it('checks that the Arabic consonants fit', () => {
    expect(bonesScore('طريف', 'Ţurayf')).toBe(1);
    expect(bonesScore('المدينة المنورة', 'Al Munayzilah')).toBeLessThan(0.7);
  });
  it('cleans Arabic names', () => {
    expect(cleanArabic('الشلّال')).toBe('الشلال');
    expect(cleanArabic('رأس العین')).toBe('رأس العين');
    expect(cleanArabic('اولاد برحيل')).toBe('أولاد برحيل');
    expect(cleanArabic('Rabat')).toBe(null);
    expect(cleanArabic('إسرائيل')).toBe(null);
  });
  it('is sure only when the English names match too', () => {
    const city = { en: 'Ţurayf', aliasesEn: [], lat: 31.67, lon: 38.66 };
    const place = { lat: 31.67, lon: 38.66, place: 'town', name: 'طريف' };
    expect(pick(city, [{ ...place, 'name:en': 'Turaif' }]).kind).toBe('sure');
    expect(pick(city, [place]).kind).toBe('maybe');
    expect(pick(city, [{ ...place, name: 'عرعر', 'name:en': 'Arar' }]).kind).toBe('none');
  });
});

describe('the names that were filled in', () => {
  it('are Arabic, without vowel marks or letters from other keyboards', () => {
    for (const [id, n] of [...Object.entries(names), ...Object.entries(suggestions)]) expect(n, id).toMatch(/^[ء-غف-ي -]+$/);
  });
  it('are on cities of the game', () => {
    for (const [id, n] of Object.entries(names)) expect([id, rows.get(id)?.[1]]).toEqual([id, n]);
  });
  it('are not suggested as well, and suggestions are only for cities without an Arabic name', () => {
    for (const id of Object.keys(suggestions)) {
      expect(names[id], id).toBe(undefined);
      expect(rows.get(id)[1], id).not.toMatch(/\p{Script=Arabic}/u);
    }
    expect(json('public/data/arabic-suggestions.json')).toEqual(suggestions);
  });
  it('follow the hand corrections', () => {
    for (const [id, n] of Object.entries(review.fill)) expect([id, names[id]]).toEqual([id, n]);
    for (const [id, n] of Object.entries(review.suggest)) expect([id, suggestions[id]]).toEqual([id, n]);
    for (const id of review.reject) expect(names[id] ?? suggestions[id], id).toBe(undefined);
  });
});

it('no English display name contains Arabic letters', () => {
  for (const r of rows.values()) expect(r[2], r[0]).not.toMatch(/[؀-ۿ]/);
});

it('settlements listed by hand are not in the game', () => {
  const left = Object.keys(json('data/city-rules.json').excludeCities).filter((id) => id.startsWith('c'));
  expect(left.length).toBe(52);
  for (const id of left) expect(rows.has(id), id).toBe(false);
  expect(rows.get('c167444')[2]).toBe('Majdal Shams'); // Arab towns of the Golan stay
  expect(rows.get('c284376')[2]).toBe('Battīr'); // the Arab village stays
});
