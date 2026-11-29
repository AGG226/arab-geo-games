// Choosing what to play (choose.html?game=<countries|capitals|subdivisions|cities>):
// "the whole Arab world" and "the whole world", then, for subdivisions and cities, a grid of
// the 22 countries (flag + name). Pointing at a card turns the background globe to it.

import { param, playUrl, esc, GAMES } from './common.js';
import { t, nameOf, getLang, onLangChange } from '../i18n.js';
import { formatNumber } from '../ui/format.js';
import { createLangToggle } from '../ui/lang-toggle.js';
import { createAccountLink } from '../ui/account-link.js';
import { getAccount } from '../account/account.js';
import { createFooter } from '../ui/footer.js';
import { adSlot } from '../ads/ads.js';
import { showConsentBanner } from '../consent.js';
import { THEME } from '../theme.js';
import { Globe } from '../globe/globe.js';
import { loadWorld, loadCountries, loadWorldTotals } from '../data.js';

const { id: game, scoped } = GAMES.find((g) => g.id === param('game')) || GAMES.find((g) => g.id === 'subdivisions');

// The parts that stay when the language changes: the globe and the language button
document.body.innerHTML = `
  <canvas id="globe" class="backdrop-globe" aria-hidden="true"></canvas>
  <div class="menu-shade"></div>
  <div class="lang-corner"></div>
  <main class="menu"></main>
  <div class="ad-row"></div>`;
document.querySelector('.lang-corner').append(createAccountLink(), createLangToggle());
const main = document.querySelector('main');
// Ad banner and footer sit outside <main>, so a language switch does not reload the ad
const ad = adSlot('choose-banner');
if (ad) document.querySelector('.ad-row').append(ad);
document.body.append(createFooter());
showConsentBanner();

const [world, countries, worldTotals] = await Promise.all([loadWorld(), loadCountries(), loadWorldTotals()]);
const total = scoped ? countries.reduce((n, c) => n + c[game], 0) : countries.length;
let unlocked = false; // may this visitor play the whole world?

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
  } else if (id === 'world') {
    globe.flyTo([20, 20], { duration: 900, zoom: 1 });
    for (const f of world.features) globe.setHighlight(f.properties.id, THEME.found);
  } else {
    globe.setHighlight(id, THEME.found);
    globe.flyTo(featureById.get(id), { duration: 900, maxZoom: 6, padding: 120 });
  }
}

const LOCK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

/** Draw the page in the current language (again whenever the language changes). */
function render() {
  const choose = t(scoped ? 'chooseCountry' : 'chooseScope');
  document.title = `${t(`games.${game}`)} · ${choose}`;
  const countLabel = (n) => t(`${game}Count`, { n: formatNumber(n) });
  // Alphabetical order in the current language, ignoring "ال" as Arabic dictionaries do
  const collator = new Intl.Collator(getLang());
  const sortKey = (c) => nameOf(c).replace(/^ال/, '');
  const sorted = [...countries].sort((a, b) => collator.compare(sortKey(a), sortKey(b)));

  main.innerHTML = `
    <header class="menu-header small">
      <a class="btn back-link" href="./">${esc(t('back'))}</a>
      <h1>${esc(t(`games.${game}`))}</h1>
      <p>${esc(choose)}</p>
    </header>
    <nav class="country-grid">
      <a class="country-card whole" href="${playUrl(game, 'all')}" data-id="all">
        <img class="country-flag" src="${import.meta.env.BASE_URL}flags/arab.svg" alt="" title="${esc(t('arabLeagueFlag'))}">
        <span class="country-name">${esc(t('wholeArabWorld'))}</span>
        <span class="country-count">${esc(countLabel(total))}</span>
      </a>
      <a class="country-card whole" href="${unlocked ? playUrl(game, 'world') : `locked.html?game=${game}`}" data-id="world">
        ${unlocked ? '' : `<span class="lock" role="img" aria-label="${esc(t('lockedLabel'))}" title="${esc(t('lockedLabel'))}">${LOCK}</span>`}
        <img class="country-flag" src="${import.meta.env.BASE_URL}flags/un.svg" alt="" title="${esc(t('unFlag'))}">
        <span class="country-name">${esc(t('wholeWorld'))}</span>
        <span class="country-count">${esc(countLabel(worldTotals[game]))}</span>
      </a>
      ${!scoped ? '' : sorted.map((c) => `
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
// Accounts with access see no lock
getAccount().then((account) => {
  if (!account?.world) return;
  unlocked = true;
  render();
});
