// "By country": how many cities the player has found in each country. Shown as the second
// tab of the answer panel in the whole-Arab-world cities game.
//
//   const counts = createCountryCounts(countries);
//   counts.update(new Map([['SA', 12], ['EG', 7]]));   // countries left out count as 0
//   counts.relabel()   // after a language change

import { nameOf, getLang } from '../i18n.js';
import { formatNumber } from './format.js';

/** @param {Array} countries  the 22 countries from loadCountries() */
export function createCountryCounts(countries) {
  const list = document.createElement('ul');
  list.className = 'country-counts';
  let counts = new Map();

  const rows = new Map(); // country id -> its row and the parts that change
  for (const country of countries) {
    const row = document.createElement('li');
    row.dataset.id = country.id;
    row.innerHTML = `
      <img class="flag" alt="" src="${import.meta.env.BASE_URL}flags/${country.id.toLowerCase()}.svg">
      <span class="name"></span>
      <span class="n"></span>
      <span class="bar"></span>`;
    row.addEventListener('animationend', () => row.classList.remove('fresh'));
    rows.set(country.id, {
      row,
      country,
      name: row.querySelector('.name'),
      n: row.querySelector('.n'),
      bar: row.querySelector('.bar'),
    });
  }

  const draw = () => {
    const most = Math.max(1, ...counts.values());
    for (const { row, country, name, n, bar } of rows.values()) {
      const count = counts.get(country.id) || 0;
      name.textContent = nameOf(country);
      n.textContent = formatNumber(count);
      row.classList.toggle('none', count === 0);
      bar.style.setProperty('--share', count / most); // compared with the country found most
    }
  };

  // Alphabetical order in the current language, ignoring "ال" as Arabic dictionaries do
  const sort = () => {
    const key = ({ country }) => nameOf(country).replace(/^ال/, '');
    list.replaceChildren(...[...rows.values()]
      .sort((a, b) => key(a).localeCompare(key(b), getLang()))
      .map(({ row }) => row));
  };

  sort();
  draw();

  return {
    element: list,
    /** Show new numbers; a country whose number grew by a new answer flashes once. */
    update(newCounts, { flash = null } = {}) {
      counts = newCounts;
      draw();
      const row = flash && rows.get(flash)?.row;
      if (!row) return;
      row.classList.remove('fresh');
      void row.offsetWidth; // restart the CSS animation
      row.classList.add('fresh');
    },
    relabel() {
      sort();
      draw();
    },
  };
}
