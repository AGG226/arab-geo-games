// The master account's changes to cities (what they look like: src/game/city-edits.js).

import { ARAB_COUNTRIES, FIRST_ADDED, isAddedId } from '../src/game/city-edits.js';

const toEdit = (row) => ({ id: row.id, country: row.country, added: Boolean(row.added), change: JSON.parse(row.change), updated: row.updated });

/** scope: 'all' (the Arab world), 'world' or a country id. */
export async function listEdits(db, scope) {
  const countries = scope === 'world' ? null : scope === 'all' ? ARAB_COUNTRIES : [scope];
  const where = countries ? `WHERE country IN (${countries.map(() => '?').join(',')})` : '';
  const { results } = await db.prepare(`SELECT * FROM city_edits ${where} ORDER BY id`).bind(...(countries || [])).all();
  return results.map(toEdit);
}

const text = (v, max) => typeof v === 'string' && v.length <= max;
const pair = (v, max) => Array.isArray(v) && v.length === 2 && v.every((s) => text(s, max)) && v.some(Boolean);
const list = (v) => Array.isArray(v) && v.length <= 300 && v.every((s) => text(s, 120) && s.trim());
const number = (v, min, max) => typeof v === 'number' && v >= min && v <= max;

const FIELDS = {
  ar: (v) => text(v, 120),
  en: (v) => text(v, 120),
  addNames: list,
  dropNames: list,
  population: (v) => v === null || (Number.isInteger(v) && number(v, 0, 100_000_000)),
  populationYear: (v) => v === null || (Number.isInteger(v) && number(v, 1500, 2200)),
  lon: (v) => number(v, -180, 180),
  lat: (v) => number(v, -90, 90),
  sub: (v) => v === null || pair(v, 200),
  group: (v) => /^[A-Z]{2}$/.test(v),
  blurb: (v) => Boolean(v) && Object.keys(v).sort().join() === 'ar,en' && text(v.ar, 2000) && text(v.en, 2000),
  hidden: (v) => v === true,
};

/** The change, if every part of it is well formed; otherwise null. */
export function checkChange(change, { added }) {
  if (!change || typeof change !== 'object' || Array.isArray(change)) return null;
  for (const [key, value] of Object.entries(change)) if (!Object.hasOwn(FIELDS, key) || !FIELDS[key](value)) return null;
  if (('lon' in change) !== ('lat' in change)) return null;
  if (added && (!(change.ar?.trim() || change.en?.trim()) || !('lon' in change))) return null;
  return change;
}

/** Save a change (id = null: a new city). Returns the stored edit, or null if there is no such added city. */
export async function saveEdit(db, { id, country, change }) {
  const values = [country, JSON.stringify(change), Date.now()];
  if (id === null) {
    // A number is never used twice, so old saved progress can't point to a different city
    const { value } = await db.prepare(`INSERT INTO settings (key, value) VALUES ('next-city', ?1)
        ON CONFLICT (key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value`).bind(String(FIRST_ADDED)).first();
    return toEdit(await db.prepare('INSERT INTO city_edits (id, added, country, change, updated) VALUES (?, 1, ?, ?, ?) RETURNING *').bind(`c${value}`, ...values).first());
  }
  const row = isAddedId(id)
    ? await db.prepare('UPDATE city_edits SET country = ?, change = ?, updated = ? WHERE id = ? RETURNING *').bind(...values, id).first()
    : await db.prepare(`INSERT INTO city_edits (id, added, country, change, updated) VALUES (?1, 0, ?2, ?3, ?4)
        ON CONFLICT (id) DO UPDATE SET country = ?2, change = ?3, updated = ?4 RETURNING *`).bind(id, ...values).first();
  return row && toEdit(row);
}

/** Forget a change: the city is as in the city files again; an added city is deleted. */
export const removeEdit = (db, id) => db.prepare('DELETE FROM city_edits WHERE id = ?').bind(id).run();
