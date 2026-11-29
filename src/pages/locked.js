// Placeholder for the whole-world games (it will become the payment page).

import { startPage } from './page.js';
import { esc, param, playUrl, GAMES } from './common.js';
import { t } from '../i18n.js';
import { getAccount } from '../account/account.js';

const game = GAMES.find((g) => g.id === param('game'));
const account = await getAccount();
if (account?.world && game) location.replace(playUrl(game.id, 'world')); // already open for this account

startPage('lockedPage.title', (main) => {
  main.innerHTML = `
    <div class="locked-box">
      <img class="country-flag" src="${import.meta.env.BASE_URL}flags/un.svg" alt="">
      <h1>${esc(t('lockedPage.title'))}</h1>
      <p>${esc(t('lockedPage.text'))}</p>
      <p>${esc(t('lockedPage.soon'))}</p>
      ${account ? '' : `<p>${esc(t('lockedPage.signIn'))}</p>`}
      <p class="button-row">
        ${account ? '' : `<a class="btn" href="account.html">${esc(t('account.signIn'))}</a>`}
        <a class="btn primary" href="${game ? `choose.html?game=${game.id}` : './'}">${esc(t('lockedPage.back'))}</a>
      </p>
    </div>`;
});
