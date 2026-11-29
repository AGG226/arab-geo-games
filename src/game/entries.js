// Turning the data files into "entries": the list of answers a game accepts.
//
// Every entry has the same shape, whatever the game:
//   { id, kind, ar, en, names, population, populationYear, populationApprox,
//     group, country, capital, lon, lat, feature }
//   names = every accepted spelling (display names + aliases, both languages)
//   group = the country id ("city, country" input narrows by this)

/** The 22 countries (countries game). `features` = world features, to find each outline. */
export function countryEntries(countries, features = []) {
  return countries.map((c) => ({
    id: c.id,
    kind: 'country',
    ar: c.ar,
    en: c.en,
    names: [c.ar, c.en, ...c.aliasesAr, ...c.aliasesEn],
    population: c.population,
    populationYear: c.populationYear,
    populationApprox: Boolean(c.populationApprox),
    group: c.id,
    country: c.id,
    capital: { ar: c.capital.ar, en: c.capital.en },
    feature: features.find((f) => f.properties.id === c.id) || null,
  }));
}

/** The 22 national capitals (capitals game). */
export function capitalEntries(countries) {
  return countries.map((c) => ({
    id: c.capital.id || `cap-${c.id}`,
    kind: 'capital',
    ar: c.capital.ar,
    en: c.capital.en,
    names: [c.capital.ar, c.capital.en, ...c.capital.aliasesAr, ...c.capital.aliasesEn],
    population: c.capital.population,
    populationYear: c.capital.populationYear,
    group: c.id,
    country: c.id,
    lon: c.capital.lon,
    lat: c.capital.lat,
  }));
}

/** One country's subdivisions (subdivisions game). Non-playable areas are left out. */
export function subdivisionEntries(countryId, features) {
  return features
    .filter((f) => f.properties.playable !== 0 && f.properties.ar)
    .map((f) => {
      const p = f.properties;
      return {
        id: p.id,
        kind: 'subdivision',
        ar: p.ar,
        en: p.en,
        names: [p.ar, p.en, ...(p.aliasesAr || []), ...(p.aliasesEn || [])],
        population: p.population,
        populationYear: p.populationYear,
        populationApprox: Boolean(p.populationApprox),
        group: countryId,
        country: countryId,
        capital: p.capital ? { ar: p.capital.ar, en: p.capital.en } : null,
        feature: f,
      };
    });
}

/**
 * One country's cities (cities game), from loadCities().
 * subNames = loadSubdivisionNames(), for the "state, country" line.
 */
export function cityEntries(countryId, cities, subNames = {}) {
  return cities.map((c) => ({
    id: c.id,
    kind: 'city',
    ar: c.ar || c.en, // a few small places have no Arabic name: show the Latin one
    en: c.en,
    names: [c.ar, c.en, ...(c.aliasesAr || []), ...(c.aliasesEn || [])].filter(Boolean),
    population: c.population,
    populationYear: c.populationYear || null,
    populationApprox: !c.populationYear,
    group: countryId,
    country: countryId,
    subdivision: asName(subNames[c.sub]),
    lon: c.lon,
    lat: c.lat,
  }));
}

/** The 22 countries as qualifiers for "city, country" input. */
export function countryQualifiers(countries) {
  return countries.map((c) => ({ id: c.id, names: [c.ar, c.en, ...c.aliasesAr, ...c.aliasesEn] }));
}

const asName = (pair) => (pair ? { ar: pair[0], en: pair[1] } : null);

/**
 * World cities game: one state's cities, from loadWorldCities().
 * subNames = loadWorldSubdivisionNames(), for the "state, country" line.
 */
export function worldCityEntries(stateId, rows, subNames = {}) {
  const subdivisions = (subNames[stateId] || []).map(asName);
  const territories = Object.fromEntries(Object.entries(subNames.territories || {}).map(([id, pair]) => [id, asName(pair)]));
  return rows.map(([number, ar, en, lon, lat, population, others, territory, sub]) => ({
    id: `c${number}`,
    kind: 'city',
    ar: ar || en, // many small places have no Arabic name: show the Latin one
    en,
    names: ar ? [ar, en, ...(others || [])] : [en, ...(others || [])],
    population: population || null,
    populationYear: null,
    populationApprox: true,
    group: territory || stateId, // "San Juan, Puerto Rico" narrows by the territory
    country: stateId,            // but it counts for its state
    subdivision: (territory ? territories[territory] : subdivisions[sub]) || null,
    lon,
    lat,
  }));
}

/** World cities game: states and their territories as qualifiers for "city, country" input. */
export function stateQualifiers(states) {
  return states.flatMap((s) => {
    const names = [s.ar, s.en, ...s.names];
    const territories = s.territories || [];
    return [
      { id: s.id, names },
      // "San Juan, USA" finds the one in Puerto Rico too
      ...territories.map((t) => ({ id: t.id, names: [...names, ...t.names] })),
    ];
  });
}
