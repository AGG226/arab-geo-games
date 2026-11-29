// Shared set-up for the account pages: header, footer, and redrawing on a language switch.

import './common.js';
import { t, onLangChange } from '../i18n.js';
import { createLangToggle } from '../ui/lang-toggle.js';
import { createAccountLink } from '../ui/account-link.js';
import { createFooter } from '../ui/footer.js';

/** @param {string} titleKey  text for the browser tab
 *  @param {(main: HTMLElement) => void} draw   called now and at every language switch */
export function startPage(titleKey, draw) {
  document.body.classList.add('text-page');
  const header = document.createElement('header');
  header.className = 'text-header';
  const home = document.createElement('a');
  home.className = 'site-link';
  home.href = './';
  const corner = document.createElement('div');
  corner.className = 'header-buttons';
  corner.append(createAccountLink(), createLangToggle());
  header.append(home, corner);
  document.body.prepend(header);
  document.body.append(createFooter());
  const main = document.querySelector('main');
  const update = () => {
    home.textContent = t('siteName');
    document.title = `${t(titleKey)} · ${t('siteName')}`;
    draw(main);
  };
  update();
  onLangChange(update);
  return { redraw: update };
}

/** The message for an error from account.js (or any other problem). */
export function errorText(err, overrides = {}) {
  const code = overrides[err?.code] || err?.code || 'server';
  const text = t(`errors.${code}`);
  return text === `errors.${code}` ? t('errors.server') : text;
}

/**
 * Run a form's action: shows "one moment", then the error if there is one.
 * @param {HTMLFormElement} form   with a <p class="form-message">
 */
export function onSubmit(form, action, overrides) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = form.querySelector('.form-message');
    const button = form.querySelector('button[type=submit]');
    message.className = 'form-message';
    message.textContent = t('account.working');
    button.disabled = true;
    try {
      await action(Object.fromEntries(new FormData(form)), message);
    } catch (err) {
      message.classList.add('bad');
      message.textContent = errorText(err, overrides);
    }
    button.disabled = false;
  });
}
