// The list of correct answers on the left of the screen (newest at the top).
// On phones it becomes a panel that opens and closes.
//
//   const list = createGuessList();
//   list.add(entry, { revealed: false, context: () => 'السعودية', showFlag: true })
//   list.relabel()   // after a language change: redraw every answer in the new language
//   list.clear()
//
// The cities game can give it a second tab: createGuessList({ countryCounts }), see country-counts.js.

import { t, nameOf, getLang } from '../i18n.js';
import { formatPopulation, formatNumber } from './format.js';

/**
 * @param {object} [o]
 * @param {object} [o.countryCounts]   from createCountryCounts(): shown as a second tab, "By country"
 */
const PAGE = 200; // answers shown at first; more appear when scrolling down (the world game can have thousands)

export function createGuessList({ countryCounts = null } = {}) {
  const aside = document.createElement('aside');
  aside.className = 'guess-list collapsed';
  aside.innerHTML = `
    <header>
      ${countryCounts
    ? `<div class="tabs" role="tablist">
        <button class="tab title" type="button" role="tab" data-tab="answers"></button>
        <button class="tab" type="button" role="tab" data-tab="countries"></button>
      </div>`
    : '<span class="title"></span>'}
      <button class="btn toggle" type="button" aria-expanded="false"></button>
    </header>
    <ol class="guess-items" aria-live="polite"></ol>`;
  const title = aside.querySelector('.title');
  const toggle = aside.querySelector('.toggle');
  const items = aside.querySelector('.guess-items');
  const added = []; // every answer, oldest first: [{ entry, options }]
  let shown = 0;    // how many of them (the newest) are in the page now

  // Draw the newest `count` answers; scrolling to the bottom adds older ones
  const drawItem = ({ entry, options }) => renderItem(entry, options, false);
  const drawPage = (count) => {
    shown = Math.min(count, added.length);
    items.replaceChildren(...added.slice(added.length - shown).reverse().map(drawItem));
  };
  items.addEventListener('scroll', () => {
    if (shown >= added.length || items.scrollTop + items.clientHeight < items.scrollHeight - 600) return;
    const end = added.length - shown;
    const older = added.slice(Math.max(0, end - PAGE), end).reverse();
    shown += older.length;
    items.append(...older.map(drawItem));
  });

  const tabs = [...aside.querySelectorAll('.tab')];
  let shownTab = 'answers';
  if (countryCounts) aside.append(countryCounts.element);

  const updateHeader = () => {
    title.textContent = `${t('answers')} (${formatNumber(added.length)})`;
    if (countryCounts) {
      aside.querySelector('[data-tab="countries"]').textContent = t('byCountry');
      for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.tab === shownTab));
      items.hidden = shownTab !== 'answers';
      countryCounts.element.hidden = shownTab !== 'countries';
    }
    const open = !aside.classList.contains('collapsed');
    toggle.textContent = open ? '▾' : '▴';
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => {
    aside.classList.toggle('collapsed');
    updateHeader();
  });
  for (const tab of tabs) {
    tab.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the answer box
    tab.addEventListener('click', () => {
      shownTab = tab.dataset.tab;
      aside.classList.remove('collapsed'); // on phones, choosing a tab also opens the panel
      updateHeader();
    });
  }
  updateHeader();

  return {
    element: aside,

    /**
     * Add one answer to the top of the list.
     * @param {object} entry   see game/entries.js
     * @param {object} [options]
     * @param {boolean} [options.revealed]   shown after "give up" (different colour)
     * @param {() => string} [options.context]  extra line, e.g. the country name (a function,
     *                                          so it can be redrawn in another language)
     * @param {boolean} [options.showFlag]   countries game: flag above the name
     */
    add(entry, options = {}) {
      added.push({ entry, options });
      items.prepend(renderItem(entry, options, true));
      shown++;
      updateHeader();
      items.scrollTop = 0;
    },

    /**
     * Add many answers at once (the "/complete" command), the first one at the top.
     * Much faster than calling add() for each: the page is updated only once.
     * @param {Array} entries
     * @param {(entry) => object} optionsFor   the options for each one, as in add()
     */
    addMany(entries, optionsFor) {
      // `added` is oldest first, and the top of the list is the newest
      for (const entry of [...entries].reverse()) added.push({ entry, options: optionsFor(entry) });
      drawPage(PAGE);
      updateHeader();
      items.scrollTop = 0;
    },

    /** Redraw every answer in the current language (keeps the order and scroll position). */
    relabel() {
      const scroll = items.scrollTop;
      drawPage(shown);
      items.scrollTop = scroll;
      countryCounts?.relabel();
      updateHeader();
    },

    clear() {
      added.length = 0;
      drawPage(0);
      updateHeader();
    },
  };
}

/** One answer card in the list. `fresh` = just added, so it flashes once. */
function renderItem(entry, options, fresh) {
  return renderPlaceCard(entry, options, { fresh, tag: 'li', withBlurb: true });
}

/**
 * The card for one place: flag (countries game), name, the name in the other language,
 * context line, population, capital/seat and (optionally) the info box. Used by the
 * answer list and by the hover card on the globe, so both look the same.
 */
export function renderPlaceCard(entry, { revealed = false, context, showFlag = false } = {},
  { fresh = false, tag = 'div', withBlurb = true } = {}) {
  const li = document.createElement(tag);
  li.className = 'guess-item' + (revealed ? ' revealed' : fresh ? ' fresh' : '');
  li.addEventListener('animationend', () => li.classList.remove('fresh'), { once: true });
  li.dataset.id = entry.id;

  if (showFlag) {
    const img = document.createElement('img');
    img.className = 'flag';
    img.src = `${import.meta.env.BASE_URL}flags/${entry.country.toLowerCase()}.svg`;
    img.alt = '';
    li.append(img);
  }

  const name = document.createElement('div');
  name.className = 'name';
  name.textContent = nameOf(entry);
  // Cities game: a star marks a national capital
  if (entry.isCapital) {
    const star = document.createElement('span');
    star.className = 'capital-star';
    star.textContent = '★';
    star.title = t('capitalStar');
    star.setAttribute('aria-label', t('capitalStar'));
    name.append(star);
  }
  if (revealed) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = t('revealed');
    name.append(tag);
  }
  li.append(name);

  // The name in the other language, small (helps learners of either language)
  const otherLang = getLang() === 'ar' ? 'en' : 'ar';
  const other = entry[otherLang];
  if (other && other !== nameOf(entry)) {
    const alt = document.createElement('div');
    alt.className = 'alt';
    alt.lang = otherLang; // aligned with the name above it; the browser still writes it in the right direction
    alt.textContent = other;
    li.append(alt);
  }

  const meta = document.createElement('div');
  meta.className = 'meta';
  const line = (text) => {
    if (!text) return;
    const d = document.createElement('div');
    d.textContent = text;
    meta.append(d);
  };
  line(typeof context === 'function' ? context() : context);
  line(formatPopulation(entry));
  if (entry.capital) {
    const label = entry.kind === 'subdivision' ? t('seat') : t('capital');
    line(`${label}: ${nameOf(entry.capital)}`);
  }
  if (meta.childElementCount) li.append(meta);

  // Info box: a short description for significant places (spec section 6).
  // Places without one (most small cities) show just their name and figures.
  const blurb = withBlurb && entry.blurb?.[getLang()];
  if (blurb) {
    const box = document.createElement('p');
    box.className = 'info-box';
    box.textContent = blurb;
    li.append(box);
  }
  return li;
}
