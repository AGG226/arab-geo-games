// Step 8 of the data pipeline: write a human-readable report of what was built and
// what is still missing, plus public/data/sources.json for the Credits page.
//
// Output: reports/data-report.md, public/data/sources.json
// Run with:  node scripts/08-report.js

import fs from 'node:fs';
import path from 'node:path';
import { CACHE, cacheJSON, readJSON, writeJSON } from './lib/io.js';
import { ARAB_COUNTRIES } from './lib/countries.js';

const subCfg = readJSON('data/subdivision-sources.json');
const wd = cacheJSON('wikidata_places.json');
const missing = cacheJSON('wikidata_missing.json');
const citiesReport = cacheJSON('cities_report.json');
const countries = readJSON('public/data/countries.json');

// ---------- sources and licences (for the Credits page) ----------
const sources = [
  { name: 'Natural Earth', what: 'Country borders (admin-0, Saudi Arabia point of view, 10m); Oman governorates (admin-1); lakes', licence: 'Public domain', url: 'https://www.naturalearthdata.com/' },
  { name: 'GeoNames', what: 'Cities, their coordinates, alternative names and populations', licence: 'CC BY 4.0', url: 'https://www.geonames.org/', attributionRequired: true },
  { name: 'Wikidata', what: 'Arabic and English names, aliases, capitals and populations', licence: 'CC0 1.0', url: 'https://www.wikidata.org/' },
  { name: 'OpenStreetMap contributors', what: 'Algeria and Mauritania wilayas; outlines of Abu Musa and the Greater and Lesser Tunbs; some cities and towns (positions, names and populations); Arabic names of other small towns', licence: 'ODbL 1.0', url: 'https://www.openstreetmap.org/copyright', attributionRequired: true },
  { name: 'WorldPop', what: 'Population estimates for 2024 (R2025A, doi 10.5258/SOTON/WP00839), used to choose the small Saudi villages', licence: 'CC BY 4.0', url: 'https://www.worldpop.org/', attributionRequired: true },
];
// geoBoundaries: one entry per country we used it for, with that country's own licence
const gbUsed = [];
for (const c of ARAB_COUNTRIES) {
  const cfg = { ...subCfg.default, ...(subCfg.countries[c.iso2] || {}) };
  if (cfg.source !== 'gb') continue;
  const meta = readJSON(path.join(CACHE, `gb_${c.iso3}_${cfg.level}.meta.json`));
  gbUsed.push({ country: c.iso2, source: meta.boundarySource, licence: meta.boundaryLicense, year: meta.boundaryYearRepresented });
}
// ... and for countries outside the Arab world (scripts/01b-download-world.js)
const stateNames = new Map(readJSON('public/data/world/states.json').map((s) => [s.id, s]));
const gbOther = Object.entries(readJSON('data/world-subdivision-sources.json').countries).map(([id, { iso3, level }]) => {
  const meta = readJSON(path.join(CACHE, `gbw_${iso3}_${level}.meta.json`));
  const { ar, en } = stateNames.get(id);
  return { ar, en, source: meta.boundarySource, licence: meta.boundaryLicense, year: meta.boundaryYearRepresented };
});
sources.push({
  name: 'geoBoundaries', what: 'First-level subdivisions (most countries)', licence: 'Per country, see below',
  url: 'https://www.geoboundaries.org/', attributionRequired: true,
  citation: 'Runfola, D. et al. (2020) geoBoundaries: A global database of political administrative boundaries. PLoS ONE 15(4): e0231866.',
  perCountry: gbUsed,
  otherCountries: gbOther,
});
const mandate = readJSON('data/palestine-mandate.json').source;
sources.push({
  name: `Wikimedia Commons, map by ${mandate.author}`,
  what: "Palestine's 16 sub-districts of 1945 (traced from the map 'Mandatory Palestine 1945 subdistricts and districts'). The traced boundaries are shared under the same licence.",
  licence: mandate.licence, url: mandate.page, attributionRequired: true,
});
sources.push({ name: 'flag-icons', what: 'Country flags (SVG)', licence: 'MIT', url: 'https://github.com/lipis/flag-icons' });
writeJSON('public/data/sources.json', sources);

// ---------- the report ----------
const nameOf = (iso2) => wd.countries[iso2]?.en || iso2;
const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
const lines = [];
const h = (s) => lines.push('', s, '');

lines.push('# Data pipeline report', '', `Generated ${new Date().toISOString().slice(0, 10)} by \`npm run data\`. Re-run the pipeline to refresh it.`);

h('## Subdivision sources');
lines.push('| Country | Units | Source | Licence | Why |', '|---|---|---|---|---|');
for (const c of ARAB_COUNTRIES) {
  const cfg = { ...subCfg.default, ...(subCfg.countries[c.iso2] || {}) };
  const meta = cfg.source === 'gb' ? gbUsed.find((g) => g.country === c.iso2) : null;
  const src = cfg.source === 'gb' ? `geoBoundaries ${cfg.level} (${meta.source}, ${meta.year})`
    : cfg.source === 'ne' ? 'Natural Earth admin-1'
    : cfg.source === 'file' ? 'Traced from the 1945 map on Wikimedia Commons' : 'OpenStreetMap';
  const lic = meta ? meta.licence : cfg.source === 'ne' ? 'Public domain' : cfg.source === 'file' ? 'CC BY-SA 3.0' : 'ODbL 1.0';
  const n = countries.find((x) => x.id === c.iso2).subdivisions;
  lines.push(`| ${nameOf(c.iso2)} | ${n} | ${src} | ${lic} | ${cfg.why || ''} |`);
}

h('## Population figures for merged areas');
for (const id of ['PS', 'MA', 'SO', 'SY', 'EG']) {
  const c = countries.find((x) => x.id === id);
  lines.push(`- **${nameOf(id)}**: ${fmt(c.population)} (${c.populationYear})${c.populationApprox ? ', approximate composite (see data/population-overrides.json)' : ' (Wikidata)'}; capital ${c.capital.en}.`);
}

h("## Palestine's 1945 sub-districts: modern population (sum of the cities inside)");
const summed = cacheJSON('summed_populations.json');
const psTotal = countries.find((x) => x.id === 'PS').population;
let psSum = 0;
lines.push('| Sub-district | Population | Places counted | Latest year |', '|---|---|---|---|');
for (const sd of readJSON('data/palestine-mandate.json').subdistricts) {
  const r = summed[sd.id];
  psSum += r.total;
  lines.push(`| ${wd.subdivisions[sd.id].ar} — ${sd.en} | ${fmt(r.total)} | ${r.places} | ${r.year ?? '—'} |`);
}
lines.push('', `Together: ${fmt(psSum)}, which is ${Math.round((100 * psSum) / psTotal)}% of Palestine's figure of ${fmt(psTotal)}. The rest is people in villages under 500 inhabitants, places without a population figure, and the settlements left out of the city list.`);

h(`## Still missing after the pipeline (${missing.length})`);
lines.push('Subdivisions where Wikidata has no population with a year, or no capital/seat. Add corrections to `data/subdivision-overrides.json`.', '');
const byKind = {};
for (const m of missing) {
  const [id, what] = m.split(': ');
  (byKind[what] ||= []).push(id);
}
for (const [what, ids] of Object.entries(byKind)) {
  lines.push(`- **${what}** (${ids.length}): ${ids.map((id) => `${id} ${wd.subdivisions[id]?.en || ''}`.trim()).join(', ')}`);
}

h('## Cities');
const perCountry = {};
for (const c of ARAB_COUNTRIES) {
  const file = readJSON(`public/data/cities/${c.iso2}.json`);
  perCountry[c.iso2] = file.rows.length;
}
lines.push(`- Total: ${fmt(Object.values(perCountry).reduce((a, b) => a + b, 0))} cities`);
lines.push(`- Population from Wikidata, with a year: ${fmt(citiesReport.wikidataPopulation)}`);
lines.push(`- Population from GeoNames (shown as approximate, no year): ${fmt(citiesReport.geonamesPopulation)}`);
lines.push(`- No population at all: ${fmt(citiesReport.noPopulation)}`);
lines.push(`- Settlements left out (answer 4): ${citiesReport.settlementsExcluded.length}${citiesReport.settlementsExcluded.length ? ' — ' + citiesReport.settlementsExcluded.join(', ') : ''}`);
lines.push('', '| Country | Cities | Without an Arabic name |', '|---|---|---|');
for (const c of ARAB_COUNTRIES) {
  lines.push(`| ${nameOf(c.iso2)} | ${fmt(perCountry[c.iso2])} | ${fmt(citiesReport.noArabicName[c.iso2] || 0)} |`);
}

fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync('reports/data-report.md', lines.join('\n') + '\n');

// ---------- blurbs to review (reports/blurbs-review.md) ----------
// Every info-box text, grouped by country, with a tick box. Mark a blurb as checked by
// setting "reviewed": true in data/blurbs.json; the next `npm run data` updates this list.
const blurbs = readJSON('data/blurbs.json');
const citiesById = new Map(readJSON('scripts/.cache/cities.json').map((x) => [x.id, x]));
const review = ['# Blurbs to review', '',
  'Every info-box text, grouped by country. After checking one, set `"reviewed": true` for it in `data/blurbs.json`',
  '(or correct the text there), then run `npm run data` to refresh this list.', ''];
let total = 0;
let done = 0;
const item = (id, label) => {
  const b = blurbs[id];
  if (!b) return;
  total++;
  if (b.reviewed) done++;
  review.push(`- [${b.reviewed ? 'x' : ' '}] **${label}** \`${id}\``, `  - ${b.ar}`, `  - ${b.en}`);
};
for (const c of countries) {
  review.push('', `## ${c.en} — ${c.ar}`, '');
  item(c.id, `${c.en} (country)`);
  item(c.capital.id, `${c.capital.en} (capital)`);
  const subs = Object.entries(wd.subdivisions).filter(([id]) => id.startsWith(c.id + '-')).sort(([a], [b]) => a.localeCompare(b));
  for (const [id, s] of subs) item(id, `${s.en} (subdivision)`);
  for (const [id, x] of citiesById) {
    if (x.country === c.id && id !== c.capital.id && blurbs[id]) item(id, `${x.en} (city)`);
  }
}
review.splice(4, 0, `Reviewed so far: ${done} of ${total}.`, '');
fs.writeFileSync('reports/blurbs-review.md', review.join('\n') + '\n');
console.log(`Wrote reports/data-report.md, reports/blurbs-review.md (${total} blurbs, ${done} reviewed) and public/data/sources.json`);
