// Loading the generated data files from public/data/.
//
// Every loader caches its result, so asking twice for the same file only downloads
// it once. Files are split per country, so a game only loads what it needs.

import { feature } from 'topojson-client';
import versions from 'virtual:data-versions';

const BASE = import.meta.env.BASE_URL + 'data/';
const cache = new Map();

/**
 * The address of a data file. It ends in a short code that changes whenever the file does
 * ("cities/SA.json?v=1a2b3c4d"), so browsers never use an old saved copy after an update.
 */
export const dataUrl = (path) => BASE + path + (versions[path] ? `?v=${versions[path]}` : '');

/** Fetch a JSON file once and remember the promise. */
function getJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(dataUrl(path)).then((res) => {
      if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
      return res.json();
    }).catch((err) => {
      cache.delete(path); // a failed download may be tried again
      throw err;
    }));
  }
  return cache.get(path);
}

/**
 * The world map: every country's outline.
 * Returns { topology, objectName, features } where
 *   topology, objectName = the raw TopoJSON (the globe draws it at the right detail level)
 *   features = one full-detail GeoJSON feature per country ({ id, arab } in properties),
 *              for game logic such as "fly to this country"
 *   lakes = the large lakes, { topology, objectName } (null if they could not be loaded)
 */
export async function loadWorld(file = 'world.topo.json') {
  const [topology, lakes] = await Promise.all([
    getJSON(file),
    getJSON('lakes.topo.json').catch(() => null), // only decoration: the game works without
  ]);
  return { lakes: lakes && { topology: lakes, objectName: 'lakes' }, topology, objectName: 'countries', features: feature(topology, topology.objects.countries).features };
}

/** The 22 Arab countries: names, aliases, population and capital. */
export function loadCountries() {
  return getJSON('countries.json');
}

/**
 * One country's first-level subdivisions, in the same form as loadWorld():
 * { topology, objectName, features }.
 */
export async function loadSubdivisions(countryId, { world = false } = {}) {
  const topology = await getJSON(`${world ? 'world/' : ''}admin1/${countryId}.topo.json`);
  return { topology, objectName: 'subdivisions', features: feature(topology, topology.objects.subdivisions).features };
}

/**
 * One country's cities, as an array of objects
 * { id, ar, en, lon, lat, population, populationYear, sub, aliasesAr, aliasesEn }.
 * (The file stores rows as arrays to stay small; this turns them back into objects.)
 */
export async function loadCities(countryId) {
  const { fields, rows } = await getJSON(`cities/${countryId}.json`);
  return rows.map((row) => Object.fromEntries(fields.map((name, i) => [name, row[i]])));
}

/** The world games: every country, in the same form as loadCountries(). */
export const loadWorldCountries = () => getJSON('world/countries.json');

/** How many countries, capitals, subdivisions and cities the world games have (for the menu cards). */
export const loadWorldTotals = () => getJSON('world-totals.json');

/** The world cities game: every UN state (names, territories, capital city id). */
export const loadStates = () => getJSON('world/states.json');

/** The world cities game: one state's cities as short rows (see worldCityEntries in game/entries.js). */
export const loadWorldCities = (stateId) => getJSON(`world/cities/${stateId}.json`);

/** Names of the Arab countries' subdivisions: { "SA-01": [Arabic, English], ... } */
export const loadSubdivisionNames = () => getJSON('subdivision-names.json');

/** City editor: likely Arabic names for cities that have none, { "<city id>": name } (from OpenStreetMap). */
export const loadArabicSuggestions = () => getJSON('arabic-suggestions.json');

/** The world cities game: names of the other countries' subdivisions (see worldCityEntries). */
export const loadWorldSubdivisionNames = () => getJSON('world/subdivision-names.json');

/** The world cities game: subdivision lines outside the Arab world, for globe.setLines(). */
export const loadWorldSubdivisionLines = async () => ({ topology: await getJSON('world/subdivisions.topo.json'), objectName: 'lines' });

/**
 * Info-box texts: { "<place id>": { ar, en } }.
 * file = 'countries' (the 22 countries and their capitals) or a country id (its
 * subdivisions and cities).
 */
export function loadBlurbs(file) {
  return getJSON(`blurbs/${file}.json`);
}
