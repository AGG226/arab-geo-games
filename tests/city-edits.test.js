// The master account's changes to cities, put on top of the city files.
//   npm test

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ARAB_COUNTRIES, FIRST_ADDED, addedEntry, applyChange, changeFromForm, kilometres, needsArabicName, pointInFeature, withEdits } from '../src/game/city-edits.js';
import { cityEntries } from '../src/game/entries.js';
import { GameSession } from '../src/game/session.js';

const DATA = path.resolve(import.meta.dirname, '../public/data');
const read = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
const riyadh = () => ({ ...cityEntries('SA', [{ id: 'c1', ar: 'الرياض', en: 'Riyadh', lon: 46.7, lat: 24.7, population: 7000000, populationYear: 2022, sub: 'SA-01', aliasesAr: ['اليمامة'], aliasesEn: ['Riad'] }], { 'SA-01': ['منطقة الرياض', 'Riyadh Region'] })[0], blurb: { ar: 'عاصمة', en: 'Capital' } });
const formOf = (e, more = {}) => ({ ar: e.ar, en: e.en, names: e.names, population: e.population, populationYear: e.populationYear, lon: e.lon, lat: e.lat, sub: [e.subdivision.ar, e.subdivision.en], blurb: e.blurb, hidden: false, ...more });
const town = { id: 'c900000001', country: 'SA', added: true, change: { ar: 'بلدة', en: 'Town', population: 900, populationYear: null, lon: 45, lat: 24, sub: ['منطقة الرياض', 'Riyadh Region'], addNames: ['Tawn'], blurb: { ar: '', en: 'A town.' } } };

describe('changes to cities', () => {
  it('uses the same Arab countries as the site, and ids no city file uses', () => {
    expect(ARAB_COUNTRIES).toEqual(read('countries.json').map((c) => c.id).sort());
    let highest = 0;
    for (const f of fs.readdirSync(path.join(DATA, 'cities'))) for (const r of read(`cities/${f}`).rows) highest = Math.max(highest, Number(r[0].slice(1)));
    for (const f of fs.readdirSync(path.join(DATA, 'world/cities'))) for (const r of read(`world/cities/${f}`)) highest = Math.max(highest, Number(r[0]));
    expect(highest).toBeLessThan(FIRST_ADDED);
  });

  it('keeps only what was changed in the form', () => {
    const e = riyadh();
    expect(changeFromForm(e, formOf(e))).toEqual({});
    const change = changeFromForm(e, formOf(e, { names: [...e.names.filter((n) => n !== 'Riad'), 'Riyadhh'], population: 8000000, blurb: { ar: 'عاصمة', en: 'New' } }));
    expect(change).toEqual({ addNames: ['Riyadhh'], dropNames: ['Riad'], population: 8000000, blurb: { ar: 'عاصمة', en: 'New' } });
    const after = applyChange(e, change);
    expect(after.names).toEqual(['الرياض', 'Riyadh', 'اليمامة', 'Riyadhh']);
    expect(after).toMatchObject({ id: 'c1', population: 8000000, populationYear: 2022, populationApprox: false, blurb: { en: 'New' } });
    expect(e.names).toContain('Riad'); // the original is untouched
    expect(changeFromForm(e, formOf(after))).toEqual(change); // opening and saving again changes nothing
    expect(changeFromForm(e, formOf(e, { population: null, populationYear: null, sub: null }))).toEqual({ population: null, populationYear: null, sub: null });
  });

  it('always accepts the displayed names', () => {
    const e = riyadh();
    expect(applyChange(e, changeFromForm(e, formOf(e, { names: [] }))).names).toEqual(['الرياض', 'Riyadh']);
    const renamed = applyChange(e, changeFromForm(e, formOf(e, { en: 'Ar Riyad' })));
    expect(renamed.en).toBe('Ar Riyad');
    expect(renamed.names).toEqual(expect.arrayContaining(['Ar Riyad', 'Riyadh'])); // the old one stays unless it is removed
  });

  it('changes, adds and hides cities in the game', () => {
    const edits = [{ id: 'c1', country: 'SA', added: false, change: { addNames: ['Capital City Of Najd'] } }, town, { ...town, id: 'c900000002', country: 'EG' }];
    const entries = withEdits([riyadh()], edits, { countries: ['SA'] });
    expect(entries.map((e) => e.id)).toEqual(['c1', 'c900000001']);
    const session = new GameSession({ entries, endless: true });
    expect(session.submit('capital city of najd', { final: true }).entry.id).toBe('c1');
    expect(session.submit('tawn', { final: true }).entry).toMatchObject({ id: 'c900000001', country: 'SA', group: 'SA', kind: 'city', populationApprox: true, subdivision: { en: 'Riyadh Region' } });
    expect(session.submit('بلدة', { final: true }).status).toBe('already');
    const hide = (e) => ({ ...e, change: { ...e.change, hidden: true } });
    expect(withEdits([riyadh()], edits.map(hide), { countries: ['SA'] })).toEqual([]);
    expect(withEdits([riyadh()], [], { countries: ['SA'] }).length).toBe(1);
  });

  it('changes a capital in the capitals game, but never adds or hides one there', () => {
    const capital = { ...riyadh(), kind: 'capital' };
    const result = withEdits([capital], [{ id: 'c1', country: 'SA', added: false, change: { hidden: true, addNames: ['X1'] } }, town]);
    expect(result.length).toBe(1);
    expect(result[0].names).toContain('X1');
  });

  it('shows one language when an added city has only one name', () => {
    expect(addedEntry({ ...town, change: { ...town.change, ar: '' } })).toMatchObject({ ar: 'Town', en: 'Town' });
  });

  it('knows which names still have to be written in Arabic', () => {
    for (const name of ['Masdar City', 'Sidi Senoussi سيدي سنوسي', '', null]) expect(needsArabicName(name), name).toBe(true);
    for (const name of ['الرياض', 'حي ٧', 'تجمع 5']) expect(needsArabicName(name), name).toBe(false);
  });

  it('has no "null" among the accepted spellings', () => {
    for (const f of fs.readdirSync(path.join(DATA, 'cities'))) for (const r of read(`cities/${f}`).rows) expect(r.flat(), r[0]).not.toContain('null');
  });

  it('finds the place under a point', () => {
    const square = { geometry: { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] } };
    expect(pointInFeature([1, 1], square)).toBe(true);
    expect(pointInFeature([5, 5], square)).toBe(false); // a hole
    expect(pointInFeature([11, 1], square)).toBe(false);
    expect(kilometres({ lat: 24.69, lon: 46.72 }, { lat: 21.49, lon: 39.19 })).toBeCloseTo(850, -1.5);
  });
});
