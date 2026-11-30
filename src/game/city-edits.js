// The master account's changes to cities (made on admin-cities.html, kept in the database).
//
// The city files are never changed. Each change is stored on its own and put on top of them
// when a game is opened. One stored change ("edit") looks like this:
//
//   { id: 'c108410', country: 'SA', added: false, change: { population: 7500000, addNames: ['Riyad'] } }
//   { id: 'c900000001', country: 'SA', added: true, change: { en: 'New Town', lon: 45, lat: 24, ... } }
//
// What a change can hold (only what differs from the city file; an added city has everything):
//   ar, en            the displayed names
//   addNames          more accepted spellings;  dropNames = spellings no longer accepted
//   population, populationYear      (null = no figure)
//   lon, lat          the position
//   sub               the state, [Arabic, English] or null
//   group             added cities in a territory: its id ("San Juan, Puerto Rico")
//   blurb             the description, { ar, en }
//   hidden            true = not in the games

import { api } from '../account/account.js';

/** The Arab League countries: their cities are in the public games, the others only in the world games. */
export const ARAB_COUNTRIES = ['AE', 'BH', 'DJ', 'DZ', 'EG', 'IQ', 'JO', 'KM', 'KW', 'LB', 'LY', 'MA', 'MR', 'OM', 'PS', 'QA', 'SA', 'SD', 'SO', 'SY', 'TN', 'YE'];

/** Added cities get ids from here on (the city files' ids are all smaller). */
export const FIRST_ADDED = 900000001;
export const isAddedId = (id) => Number(id.slice(1)) >= FIRST_ADDED;

/** The changes for one game: scope = 'all', 'world' or a country id. */
export const fetchCityEdits = async (scope) => (await api(`city-edits?scope=${scope}`, { timeout: 6000 })).edits;

/** The same, but never fails: without the server the games use the city files as they are. */
export const loadCityEdits = (scope) => fetchCityEdits(scope).catch((err) => {
  console.warn('City changes could not be loaded:', err.code);
  return [];
});

const asPair = (pair) => (pair ? { ar: pair[0] || pair[1], en: pair[1] || pair[0] } : null);

/** A game answer (see entries.js) with a change put on top. */
export function applyChange(entry, change) {
  const next = { ...entry };
  for (const key of ['lon', 'lat', 'population']) if (key in change) next[key] = change[key];
  if (change.ar) next.ar = change.ar;
  if (change.en) next.en = change.en;
  if ('populationYear' in change) next.populationYear = change.populationYear;
  if ('population' in change || 'populationYear' in change) next.populationApprox = !next.populationYear;
  if ('sub' in change && entry.kind === 'city') next.subdivision = asPair(change.sub);
  if (change.blurb) next.blurb = change.blurb;
  const dropped = new Set(change.dropNames || []);
  const kept = entry.names.filter((name) => name && !dropped.has(name));
  next.names = [...new Set([...kept, next.ar, next.en, ...(change.addNames || [])])].filter(Boolean);
  return next;
}

/** The game answer for an added city. */
export function addedEntry({ id, country, change }) {
  const ar = change.ar || change.en;
  const en = change.en || change.ar;
  return applyChange({
    id,
    kind: 'city',
    ar,
    en,
    names: [],
    population: null,
    populationYear: null,
    populationApprox: true,
    group: change.group || country,
    country,
    subdivision: null,
    blurb: null,
  }, change);
}

/**
 * A game's answers with all changes put on top.
 * @param {Array} entries   city (or capital) answers
 * @param {Array} edits     from loadCityEdits()
 * @param {object} [o]
 * @param {Iterable} [o.countries]   add the new cities of these countries, and leave out hidden
 *                                   cities (not given: the capitals game, which only changes its 22 or 195)
 */
export function withEdits(entries, edits, { countries = null } = {}) {
  if (!edits.length) return entries;
  const byId = new Map(edits.map((e) => [e.id, e]));
  const result = [];
  for (const entry of entries) {
    const edit = byId.get(entry.id);
    if (!edit) result.push(entry);
    else if (!(countries && edit.change.hidden)) result.push(applyChange(entry, edit.change));
  }
  if (countries) {
    const inGame = new Set(countries);
    for (const edit of edits) {
      if (edit.added && !edit.change.hidden && inGame.has(edit.country)) result.push(addedEntry(edit));
    }
  }
  return result;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What was changed in the editor's form.
 * @param {object|null} entry   the city as it is in the city files (null = a new city)
 * @param {object} form  { ar, en, names, population, populationYear, lon, lat, sub, blurb, hidden, group }
 */
export function changeFromForm(entry, form) {
  const { ar, en, population, populationYear, lon, lat, sub, blurb, hidden } = form;
  const names = [...new Set(form.names.filter(Boolean))];
  if (!entry) {
    const change = { ar, en, population, populationYear, lon, lat, sub, blurb, addNames: names.filter((n) => n !== ar && n !== en) };
    if (form.group) change.group = form.group;
    if (hidden) change.hidden = true;
    return change;
  }
  const change = {};
  if (ar && ar !== entry.ar) change.ar = ar;
  if (en && en !== entry.en) change.en = en;
  const shown = [change.ar || entry.ar, change.en || entry.en]; // always accepted
  const addNames = names.filter((n) => !entry.names.includes(n) && !shown.includes(n));
  const dropNames = entry.names.filter((n) => n && !names.includes(n) && !shown.includes(n));
  if (addNames.length) change.addNames = addNames;
  if (dropNames.length) change.dropNames = dropNames;
  if (population !== (entry.population || null)) change.population = population;
  if (populationYear !== (entry.populationYear || null)) change.populationYear = populationYear;
  if (lon !== entry.lon || lat !== entry.lat) Object.assign(change, { lon, lat });
  const oldSub = entry.subdivision ? [entry.subdivision.ar, entry.subdivision.en] : null;
  if (!same(sub, oldSub)) change.sub = sub;
  if (!same(blurb, { ar: entry.blurb?.ar || '', en: entry.blurb?.en || '' })) change.blurb = blurb;
  if (hidden) change.hidden = true;
  return change;
}

/** Does this displayed Arabic name still have to be written in Arabic? (many small places only have a Latin one) */
export const needsArabicName = (name) => !/\p{Script=Arabic}/u.test(name || '') || /\p{Script=Latin}/u.test(name);

/** Is a [lon, lat] point inside a map feature? (flat test: the maps are cut at 180° already) */
export function pointInFeature([x, y], feature) {
  const { type, coordinates } = feature.geometry || {};
  const polygons = type === 'Polygon' ? [coordinates] : type === 'MultiPolygon' ? coordinates : [];
  return polygons.some((rings) => {
    let inside = false; // even-odd over all rings, so holes count as outside
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  });
}

/** Distance between two places in kilometres. */
export function kilometres(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
