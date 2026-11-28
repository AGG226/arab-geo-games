// The card shown when a game ends (all found, or "give up"): the result and what to
// do next. It sits at the bottom of the screen so the revealed globe stays visible.
// It also holds the end-screen ad slot (see src/ads/config.js).

import { t } from '../i18n.js';
import { formatNumber, formatDuration } from './format.js';
import { adSlot } from '../ads/ads.js';

/**
 * @param {object} o
 * @param {() => void} o.onPlayAgain
 * @param {string} o.otherGameHref   "another game" link
 */
export function createEndCard({ onPlayAgain, otherGameHref }) {
  const card = document.createElement('section');
  card.className = 'end-card';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = `
    <button class="end-close" type="button" aria-label="×">×</button>
    <p class="end-result"></p>
    <div class="end-buttons">
      <button class="btn primary" type="button" data-act="again"></button>
      <a class="btn" data-act="other"></a>
    </div>`;
  const result = card.querySelector('.end-result');
  const again = card.querySelector('[data-act="again"]');
  const other = card.querySelector('[data-act="other"]');
  again.addEventListener('click', onPlayAgain);
  // Close the card to look at the revealed globe (Restart / Menu are still at the top)
  card.querySelector('.end-close').addEventListener('click', () => { card.hidden = true; });
  other.href = otherGameHref;
  let last = null; // the result shown, kept so it can be redrawn in another language

  const draw = () => {
    again.textContent = t('playAgain');
    other.textContent = t('otherGame');
    if (!last) return;
    const { found, total, ms } = last;
    const time = formatDuration(ms);
    result.textContent = found === total
      ? t('resultAll', { total: formatNumber(total), time })
      : `${t('resultFound', { n: formatNumber(found), total: formatNumber(total) })} ${t('resultTime', { time })}`;
  };
  draw();

  return {
    element: card,
    /** @param {{ found: number, total: number, ms: number }} r  ms = time taken */
    show(r) {
      last = r;
      draw();
      // The end screen's ad slot (spec section 8), added once, under the buttons
      if (!card.querySelector('.ad-slot')) {
        const ad = adSlot('end-card');
        if (ad) card.append(ad);
      }
      card.hidden = false;
    },
    hide() {
      last = null;
      card.hidden = true;
    },
    /** Redraw the texts after a language change. */
    relabel: draw,
  };
}
