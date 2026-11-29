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
      <img class="flag" alt="" loading="lazy" src="${import.meta.env.BASE_URL}flags/${country.id.toLowerCase()}.svg">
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

  // Most cities found first; equal numbers in alphabetical order, ignoring "ال" as Arabic
  // dictionaries do
  const sort = () => {
    const count = ({ country }) => counts.get(country.id) || 0;
    const key = ({ country }) => nameOf(country).replace(/^ال/, '');
    const order = [...rows.values()]
      .sort((a, b) => count(b) - count(a) || key(a).localeCompare(key(b), getLang()))
      .map(({ row }) => row);
    if (order.every((row, i) => list.children[i] === row)) return; // nothing moves

    // Rows slide to their new places instead of jumping
    const before = new Map(order.map((row) => [row, row.offsetTop]));
    const scroll = list.scrollTop;
    list.replaceChildren(...order);
    list.scrollTop = scroll;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const row of order) {
      const moved = before.get(row) - row.offsetTop;
      if (moved) row.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
    }
  };

  sort();
  draw();

  return {
    element: list,
    /** Show new numbers; a country whose number grew by a new answer flashes once. */
    update(newCounts, { flash = null } = {}) {
      counts = newCounts;
      draw();
      sort();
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
