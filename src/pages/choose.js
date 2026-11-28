// Country selection (choose.html?game=subdivisions or ?game=cities):
// "the whole Arab world" plus a grid of the 22 countries (flag + name).
// Pointing at a country turns the background globe to it.

import { param, playUrl, esc } from './common.js';
import { t, nameOf, getLang, onLangChange } from '../i18n.js';
import { formatNumber } from '../ui/format.js';
import { createLangToggle } from '../ui/lang-toggle.js';
import { createFooter } from '../ui/footer.js';
import { adSlot } from '../ads/ads.js';
import { showConsentBanner } from '../consent.js';
import { THEME } from '../theme.js';
import { Globe } from '../globe/globe.js';
import { loadWorld, loadCountries } from '../data.js';

const game = param('game') === 'cities' ? 'cities' : 'subdivisions';

// The parts that stay when the language changes: the globe and the language button
document.body.innerHTML = `
  <canvas id="globe" class="backdrop-globe" aria-hidden="true"></canvas>
  <div class="menu-shade"></div>
  <div class="lang-corner"></div>
  <main class="menu"></main>
  <div class="ad-row"></div>`;
document.querySelector('.lang-corner').append(createLangToggle());
const main = document.querySelector('main');
// Ad banner and footer sit outside <main>, so a language switch does not reload the ad
const ad = adSlot('choose-banner');
if (ad) document.querySelector('.ad-row').append(ad);
document.body.append(createFooter());
showConsentBanner();

const [world, countries] = await Promise.all([loadWorld(), loadCountries()]);
const total = countries.reduce((n, c) => n + c[game], 0);

// Background globe: turns slowly; pointing at a country flies to it and lights it up.
const globe = new Globe(document.getElementById('globe'), { center: [30, 22], zoom: 1.05 });
globe.setWorld(world);
globe.spin(3);
const featureById = new Map(world.features.map((f) => [f.properties.id, f]));
const arabWorld = { type: 'FeatureCollection', features: world.features.filter((f) => f.properties.arab && f.properties.id !== 'KM') };

let current = null;
function point(id) {
  if (id === current) return;
  current = id;
  globe.clearHighlights();
  if (!id) return;
  globe.spin(0);
  if (id === 'all') {
    for (const c of countries) globe.setHighlight(c.id, THEME.found);
    globe.flyTo(arabWorld, { duration: 900 });
  } else {
    globe.setHighlight(id, THEME.found);
    globe.flyTo(featureById.get(id), { duration: 900, maxZoom: 6, padding: 120 });
  }
}

/** Draw the page in the current language (again whenever the language changes). */
function render() {
  document.title = `${t(`games.${game}`)} · ${t('chooseCountry')}`;
  const countLabel = (n) => (game === 'cities' ? t('citiesCount', { n: formatNumber(n) }) : t('subdivisionsCount', { n: formatNumber(n) }));
  // Alphabetical order in the current language, ignoring "ال" as Arabic dictionaries do
  const collator = new Intl.Collator(getLang());
  const sortKey = (c) => nameOf(c).replace(/^ال/, '');
  const sorted = [...countries].sort((a, b) => collator.compare(sortKey(a), sortKey(b)));

  main.innerHTML = `
    <header class="menu-header small">
      <a class="btn back-link" href="./">${esc(t('back'))}</a>
      <h1>${esc(t(`games.${game}`))}</h1>
      <p>${esc(t('chooseCountry'))}</p>
    </header>
    <nav class="country-grid">
      <a class="country-card whole" href="${playUrl(game, 'all')}" data-id="all">
        <img class="country-flag" src="${import.meta.env.BASE_URL}flags/arab.svg" alt="" title="${esc(t('arabLeagueFlag'))}">
        <span class="country-name">${esc(t('wholeArabWorld'))}</span>
        <span class="country-count">${esc(countLabel(total))}</span>
      </a>
      ${sorted.map((c) => `
        <a class="country-card" href="${playUrl(game, c.id)}" data-id="${c.id}">
          <img class="country-flag" src="${import.meta.env.BASE_URL}flags/${c.id.toLowerCase()}.svg" alt="" loading="lazy">
          <span class="country-name">${esc(nameOf(c))}</span>
          <span class="country-count">${esc(countLabel(c[game]))}</span>
        </a>`).join('')}
    </nav>`;

  for (const card of main.querySelectorAll('.country-card')) {
    card.addEventListener('pointerenter', () => point(card.dataset.id));
    card.addEventListener('focus', () => point(card.dataset.id));
  }
  main.querySelector('.country-grid').addEventListener('pointerleave', () => point(null));
}
render();
onLangChange(render);
