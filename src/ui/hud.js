// The counter ("٥ / ٢٢" or "المدن: ١٢") and the game buttons (give up, restart, menu).

import { t } from '../i18n.js';
import { formatNumber, formatDuration } from './format.js';

/**
 * @param {object} o
 * @param {boolean} o.endless           cities game: no total and no give-up button
 * @param {() => void} o.onGiveUp
 * @param {() => void} o.onRestart
 * @param {string} o.menuHref           where "Menu" goes
 */
export function createHud({ endless, onGiveUp, onRestart, menuHref }) {
  const hud = document.createElement('div');
  hud.innerHTML = `
    <div class="counter"><span class="count" aria-live="polite"></span><span class="timer" aria-label="timer"></span></div>
    <div class="hud-buttons">
      ${endless ? '' : '<button class="btn danger" type="button" data-act="giveup"></button>'}
      <button class="btn" type="button" data-act="restart"></button>
      <a class="btn" data-act="menu"></a>
    </div>`;
  const counter = hud.querySelector('.counter');
  const countEl = hud.querySelector('.count');
  const timerEl = hud.querySelector('.timer');
  const buttons = hud.querySelector('.hud-buttons');
  let started = 0;
  let timerId = null;
  let elapsed = 0;
  const giveUp = hud.querySelector('[data-act="giveup"]');
  const restart = hud.querySelector('[data-act="restart"]');
  const menu = hud.querySelector('[data-act="menu"]');

  if (giveUp) giveUp.addEventListener('click', onGiveUp);
  restart.addEventListener('click', onRestart);
  menu.href = menuHref;
  let lastCount = [0, null];
  const label = () => {
    if (giveUp) giveUp.textContent = t('giveUp');
    restart.textContent = t('restart');
    menu.textContent = t('backToMenu');
  };
  label();
  const showCount = () => {
    const [found, total] = lastCount;
    countEl.textContent = total == null
      ? t('citiesFound', { n: formatNumber(found) })
      : `${formatNumber(found)} / ${formatNumber(total)}`;
  };

  return {
    counter,  // goes next to the input box
    buttons,  // go under it
    /** Show the count: "X / N" for finite games, "Cities: X" for the cities game. */
    setCount(found, total) {
      lastCount = [found, total];
      showCount();
    },
    /** Redraw the texts after a language change. */
    relabel() {
      label();
      showCount();
      if (elapsed) timerEl.textContent = formatDuration(elapsed);
    },
    /** Add a button (e.g. the language toggle) to the button row. */
    addButton(el) { buttons.append(el); },
    /** Count-up timer (finite games): starts at 0:00. */
    startTimer() {
      clearInterval(timerId);
      started = performance.now();
      elapsed = 0;
      const tick = () => {
        elapsed = performance.now() - started;
        timerEl.textContent = formatDuration(elapsed);
      };
      tick();
      timerId = setInterval(tick, 500);
    },
    /** Stop the timer; returns the time taken, in milliseconds. */
    stopTimer() {
      clearInterval(timerId);
      return elapsed;
    },
    setGameOver(over) {
      if (giveUp) giveUp.disabled = over;
    },
  };
}
