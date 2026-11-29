// Making the master account (or giving it a new password). Nothing links here; it works only
// with the secret SETUP_CODE that the owner stored in Cloudflare.

import { startPage, onSubmit } from './page.js';
import { esc } from './common.js';
import { t } from '../i18n.js';
import { setUpMaster, AccountError } from '../account/account.js';
import { MASTER_NAME } from '../account/names.js';
import { MIN_PASSWORD } from '../account/proof.js';

startPage('setup.title', (main) => {
  const input = (name, label, autocomplete) => `
    <label>${esc(label)}<input name="${name}" type="password" required autocomplete="${autocomplete}" maxlength="200" dir="auto"></label>`;
  main.innerHTML = `
    <h1>${esc(t('setup.title'))}</h1>
    <p>${esc(t('setup.text', { name: MASTER_NAME }))}</p>
    <form class="card-form">
      ${input('code', t('setup.code'), 'off')}
      <input type="text" name="username" value="${esc(MASTER_NAME)}" autocomplete="username" hidden>
      ${input('password', t('account.password'), 'new-password')}
      ${input('repeat', t('account.repeat'), 'new-password')}
      <button class="btn primary" type="submit">${esc(t('setup.go'))}</button>
      <p class="form-message" role="status"></p>
    </form>`;
  onSubmit(main.querySelector('form'), async ({ code, password, repeat }, message) => {
    if ([...password].length < MIN_PASSWORD) throw new AccountError('short');
    if (password !== repeat) throw new AccountError('mismatch');
    await setUpMaster(code.trim(), MASTER_NAME, password);
    message.textContent = t('setup.done');
    location.href = 'account.html';
  }, { wrong: 'wrong-code' });
});
