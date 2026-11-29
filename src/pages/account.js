// The account page: sign in or create an account; when signed in, manage it.

import { startPage, onSubmit } from './page.js';
import { esc, param } from './common.js';
import { t } from '../i18n.js';
import { getAccount, signIn, signUp, signOut, changePassword, deleteAccount, AccountError } from '../account/account.js';
import { forgetDeviceCopies } from '../account/progress.js';
import { MIN_PASSWORD } from '../account/proof.js';
import { nameProblem } from '../account/names.js';

let account = await getAccount();
let creating = param('new') === '1';
let notice = '';

const field = (name, label, { type = 'text', help = '', autocomplete = 'off' } = {}) => `
  <label>${esc(label)}
    <input name="${name}" type="${type}" required autocomplete="${autocomplete}" autocapitalize="off" spellcheck="false" dir="auto" maxlength="200">
    ${help ? `<small>${esc(help)}</small>` : ''}
  </label>`;

const checkPassword = (password, repeat) => {
  if ([...password].length < MIN_PASSWORD) throw new AccountError('short');
  if (password !== repeat) throw new AccountError('mismatch');
};

function drawSignedOut(main) {
  main.innerHTML = `
    <h1>${esc(t(creating ? 'account.signUp' : 'account.signIn'))}</h1>
    <p>${esc(t('account.why'))}</p>
    <form class="card-form">
      ${field('name', t('account.name'), { help: creating ? t('account.nameHelp') : '', autocomplete: 'username' })}
      ${field('password', t('account.password'), { type: 'password', help: creating ? t('account.passwordHelp') : '', autocomplete: creating ? 'new-password' : 'current-password' })}
      ${creating ? field('repeat', t('account.repeat'), { type: 'password', autocomplete: 'new-password' }) : ''}
      <button class="btn primary" type="submit">${esc(t(creating ? 'account.signUp' : 'account.signIn'))}</button>
      <p class="form-message" role="status"></p>
    </form>
    <p>${esc(t(creating ? 'account.haveAccount' : 'account.noAccount'))}
      <button class="link-button" type="button" data-switch>${esc(t(creating ? 'account.signIn' : 'account.signUp'))}</button></p>`;
  main.querySelector('[data-switch]').addEventListener('click', () => { creating = !creating; page.redraw(); });
  onSubmit(main.querySelector('form'), async ({ name, password, repeat }) => {
    if (creating) {
      const problem = nameProblem(name);
      if (problem) throw new AccountError(`name-${problem}`);
      checkPassword(password, repeat);
      account = await signUp(name, password);
    } else {
      account = await signIn(name, password);
    }
    location.reload(); // everything on the page now knows the account
  });
}

function drawSignedIn(main) {
  main.innerHTML = `
    <h1>${t('account.hello', { name: `<bdi>${esc(account.name)}</bdi>` })}</h1>
    ${notice ? `<p class="form-message good">${esc(notice)}</p>` : ''}
    ${account.mustChange ? `<p class="form-message bad">${esc(t('account.mustChange'))}</p>` : ''}
    <p>${esc(t('account.saved'))}</p>
    <p>${esc(t(account.world ? 'account.worldYes' : 'account.worldNo'))}</p>
    <p class="button-row">
      <a class="btn primary" href="./">${esc(t('account.play'))}</a>
      ${account.role === 'master' ? `<a class="btn" href="admin.html">${esc(t('account.adminMenu'))}</a>` : ''}
      <button class="btn" type="button" data-signout>${esc(t('account.signOut'))}</button>
    </p>
    <h2>${esc(t('account.changePassword'))}</h2>
    <form class="card-form" data-form="password">
      <input type="text" name="username" value="${esc(account.name)}" autocomplete="username" hidden>
      ${field('current', t('account.currentPassword'), { type: 'password', autocomplete: 'current-password' })}
      ${field('password', t('account.newPassword'), { type: 'password', help: t('account.passwordHelp'), autocomplete: 'new-password' })}
      ${field('repeat', t('account.repeat'), { type: 'password', autocomplete: 'new-password' })}
      <button class="btn" type="submit">${esc(t('account.changePassword'))}</button>
      <p class="form-message" role="status"></p>
    </form>
    ${account.role === 'master' ? '' : `
    <h2>${esc(t('account.delete'))}</h2>
    <p>${esc(t('account.deleteHelp'))}</p>
    <form class="card-form" data-form="delete">
      ${field('current', t('account.currentPassword'), { type: 'password', autocomplete: 'current-password' })}
      <button class="btn danger" type="submit">${esc(t('account.delete'))}</button>
      <p class="form-message" role="status"></p>
    </form>`}`;

  main.querySelector('[data-signout]').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      await forgetDeviceCopies(account); // sends anything not saved yet first
      await signOut();
      location.reload();
    } catch { e.target.disabled = false; }
  });
  onSubmit(main.querySelector('[data-form=password]'), async ({ current, password, repeat }) => {
    checkPassword(password, repeat);
    await changePassword(account.name, current, password);
    account = { ...account, mustChange: false };
    notice = t('account.changed');
    page.redraw();
  }, { wrong: 'wrong-password' });
  const del = main.querySelector('[data-form=delete]');
  if (del) onSubmit(del, async ({ current }, message) => {
    if (!window.confirm(t('account.deleteConfirm'))) { message.textContent = ''; return; }
    await deleteAccount(account.name, current);
    await forgetDeviceCopies(account, { send: false });
    location.reload();
  }, { wrong: 'wrong-password' });
}

const page = startPage('account.title', (main) => (account ? drawSignedIn(main) : drawSignedOut(main)));
