// The home page: a slowly turning globe behind the menu of the four games.

import { GAMES, esc } from './common.js';
import { t, onLangChange } from '../i18n.js';
import { formatNumber } from '../ui/format.js';
import { createLangToggle } from '../ui/lang-toggle.js';
import { createAccountLink } from '../ui/account-link.js';
import { createFooter } from '../ui/footer.js';
import { adSlot } from '../ads/ads.js';
import { showConsentBanner } from '../consent.js';
import { Globe } from '../globe/globe.js';
import { loadWorld, loadCountries } from '../data.js';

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
const ad = adSlot('home-banner');
if (ad) document.querySelector('.ad-row').append(ad);
document.body.append(createFooter());
showConsentBanner();

// Background globe, centred on the Arab world, turning slowly. It is decoration only.
const globe = new Globe(document.getElementById('globe'), { center: [30, 22], zoom: 1.05 });
const [world, countries] = await Promise.all([loadWorld(), loadCountries()]);
globe.setWorld(world);
globe.spin(3);

/** Draw the menu in the current language (again whenever the language changes). */
function render() {
  document.title = t('siteName');
  const sum = (key) => countries.reduce((n, c) => n + c[key], 0);
  const counts = {
    countries: t('countriesCount', { n: formatNumber(countries.length) }),
    capitals: t('capitalsCount', { n: formatNumber(countries.length) }),
    subdivisions: t('subdivisionsCount', { n: formatNumber(sum('subdivisions')) }),
    cities: t('citiesCount', { n: formatNumber(sum('cities')) }),
  };
  main.innerHTML = `
    <header class="menu-header">
      <h1>${esc(t('siteName'))}</h1>
      <p>${esc(t('tagline'))}</p>
    </header>
    <nav class="game-grid" aria-label="${esc(t('play'))}">
      ${GAMES.map((g) => `
        <a class="game-card" href="choose.html?game=${g.id}">
          <span class="game-icon">${g.icon}</span>
          <span class="game-title">${esc(t(`games.${g.id}`))}</span>
          <span class="game-info">${esc(t(`gameInfo.${g.id}`))}</span>
          <span class="game-count">${esc(counts[g.id])}</span>
        </a>`).join('')}
    </nav>`;
}
render();
onLangChange(render);
