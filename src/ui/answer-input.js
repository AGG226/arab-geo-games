// The grey input box at the top of the screen.
//
//   const input = createAnswerInput({ hint, onType, onEnter });
//   input.flash('ok' | 'bad' | 'already', message?)   // feedback after an answer
//   input.clear()
//
// It keeps the keyboard focus (on computers), so the player can keep typing even after
// dragging the globe. The text is cleared after a correct answer by the caller.

import { t } from '../i18n.js';

/**
 * @param {object} o
 * @param {string|(() => string)} [o.hint]  small text under the box (cities game); a function
 *                                           so it can be redrawn in another language
 * @param {(text: string) => void} o.onType   called on every change
 * @param {(text: string) => void} o.onEnter  called when Enter is pressed
 * @returns the input controller; its `element` goes into the page
 */
export function createAnswerInput({ hint, onType, onEnter }) {
  const bar = document.createElement('div');
  bar.className = 'topbar';
  bar.innerHTML = `
    <div class="answer-row">
      <div class="answer-box">
        <input class="answer-input" type="text" autocomplete="off" autocorrect="off"
               autocapitalize="off" spellcheck="false" enterkeyhint="done">
      </div>
    </div>
    ${hint ? '<p class="answer-hint"></p>' : ''}
    <div class="answer-feedback" role="status" aria-live="polite"></div>`;

  const input = bar.querySelector('.answer-input');
  const feedback = bar.querySelector('.answer-feedback');
  const hintEl = bar.querySelector('.answer-hint');
  const label = () => {
    input.placeholder = t('inputPlaceholder');
    input.setAttribute('aria-label', t('inputPlaceholder'));
    if (hintEl) hintEl.textContent = typeof hint === 'function' ? hint() : hint;
  };
  label();

  input.addEventListener('input', () => onType(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnter(input.value);
    }
  });

  // Keep focus on computers. (On phones, re-focusing would pop the keyboard up every
  // time the player drags the globe, so there the player taps the box instead.)
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  input.addEventListener('blur', () => {
    if (!finePointer) return;
    setTimeout(() => {
      const el = document.activeElement;
      const typingElsewhere = el && el !== document.body && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName);
      if (!typingElsewhere && !input.disabled) input.focus({ preventScroll: true });
    }, 0);
  });

  let timer = null;
  return {
    element: bar,
    row: bar.querySelector('.answer-row'), // the counter is placed here, next to the box
    input,
    focus: () => input.focus({ preventScroll: true }),
    clear: () => { input.value = ''; },
    disable(disabled = true) { input.disabled = disabled; },
    /** Colour the box briefly and optionally show a message under it. */
    flash(kind, message = '') {
      input.classList.remove('ok', 'bad', 'already');
      void input.offsetWidth; // restart the CSS animation
      input.classList.add(kind);
      feedback.textContent = message;
      feedback.dataset.kind = kind;
      // After a wrong or repeated answer, select the text so typing replaces it
      if (kind !== 'ok') input.select();
      clearTimeout(timer);
      timer = setTimeout(() => {
        input.classList.remove(kind);
        feedback.textContent = '';
      }, kind === 'ok' && !message ? 500 : 1800);
    },
    /** Redraw the texts after a language change. */
    relabel() {
      label();
      feedback.textContent = '';
    },
    /** A message that stays (e.g. "you found them all"). */
    say(message) {
      clearTimeout(timer);
      input.classList.remove('ok', 'bad', 'already');
      delete feedback.dataset.kind;
      feedback.textContent = message;
    },
  };
}
