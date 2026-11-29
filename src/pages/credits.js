// Credits page: fills the "subdivision sources by country" table from the data pipeline's
// public/data/sources.json, so it always matches the data actually published.

import { nameOf, onLangChange, t } from '../i18n.js';
import { loadCountries } from '../data.js';

const [sources, countries] = await Promise.all([
  fetch(`${import.meta.env.BASE_URL}data/sources.json`).then((r) => r.json()),
  loadCountries(),
]);
const geoBoundaries = sources.find((s) => s.name === 'geoBoundaries');
const gb = new Map((geoBoundaries?.perCountry || []).map((x) => [x.country, x]));

// Countries whose subdivisions come from somewhere other than geoBoundaries
const OTHER = {
  OM: { source: 'Natural Earth', licence: 'Public domain' },
  DZ: { source: 'OpenStreetMap', licence: 'ODbL 1.0' },
  MR: { source: 'OpenStreetMap', licence: 'ODbL 1.0' },
  PS: { source: 'Wikimedia Commons (Zero0000), 1945', licence: 'CC BY-SA 3.0' },
};

function draw() {
  const byName = (list) => [...list].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const row = (name, src) => `<tr><td>${name}</td><td>${src?.source ?? ''}</td><td>${src?.licence ?? ''}</td></tr>`;
  const fromGb = (g) => ({ source: `geoBoundaries · ${g.source} (${g.year})`, licence: g.licence });
  const rows = byName(countries)
    .map((c) => {
      const g = gb.get(c.id);
      return row(nameOf(c), g ? fromGb(g) : OTHER[c.id]);
    })
    // countries outside the Arab world whose boundaries come from geoBoundaries
    .concat(byName(geoBoundaries?.otherCountries || []).map((g) => row(nameOf(g), fromGb(g))))
    .join('');
  const head = document.documentElement.lang === 'ar'
    ? '<tr><th>الدولة</th><th>المصدر</th><th>الترخيص</th></tr>'
    : '<tr><th>Country</th><th>Source</th><th>Licence</th></tr>';
  for (const el of document.querySelectorAll('[data-gb-table]')) el.innerHTML = `<table>${head}${rows}</table>`;
}
draw();
onLangChange(draw);
void t; // (t is imported so this module shares the i18n state with the rest of the page)
