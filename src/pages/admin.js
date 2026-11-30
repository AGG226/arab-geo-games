// The master account's menu: give or remove access to the whole-world games.
// (Hiding the page is not what protects it: the server answers only the master account.)

import { startPage, errorText } from './page.js';
import { esc } from './common.js';
import { t, getLang } from '../i18n.js';
import { formatNumber } from '../ui/format.js';
import { getAccount, listUsers, setAccess, resetPassword } from '../account/account.js';

const account = await getAccount();
let users = [];
let total = 0;
let page = 0;
let search = '';
let only = '';
let message = null; // { text, bad }

const date = (ms) => new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium' }).format(ms);

async function load({ more = false } = {}) {
  page = more ? page + 1 : 0;
  try {
    const wanted = search;
    const data = await listUsers({ search, page, only });
    if (wanted !== search) return; // typed on meanwhile
    users = more ? [...users, ...data.users] : data.users;
    total = data.total;
  } catch (err) { message = { text: errorText(err), bad: true }; }
  drawList();
}

/** A password that is easy to read out, made in this browser. */
function temporaryPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const pick = () => { let n; do { [n] = crypto.getRandomValues(new Uint8Array(1)); } while (n >= 248); return letters[n % 31]; };
  return Array.from({ length: 3 }, () => Array.from({ length: 4 }, pick).join('')).join('-');
}

function drawList() {
  const box = document.querySelector('[data-list]');
  if (!box) return;
  document.querySelector('[data-count]').textContent = t('admin.count', { n: formatNumber(total) });
  const note = document.querySelector('[data-message]');
  note.textContent = message?.text || '';
  note.className = `form-message ${message ? (message.bad ? 'bad' : 'good') : ''}`;
  box.innerHTML = users.length ? `
    <table class="user-table">
      <tr><th>${esc(t('admin.name'))}</th><th>${esc(t('admin.joined'))}</th><th>${esc(t('admin.seen'))}</th><th>${esc(t('admin.access'))}</th><th></th></tr>
      ${users.map((u) => `
        <tr data-id="${u.id}">
          <td><bdi>${esc(u.name)}</bdi></td><td>${date(u.created)}</td><td>${date(u.lastSeen)}</td>
          <td>${u.role === 'master' ? esc(t('admin.master')) : u.world ? esc(t(u.worldBy === 'paid' ? 'admin.paid' : 'admin.free')) : '—'}</td>
          <td>${u.role === 'master' ? '' : `
            <button class="btn ${u.world ? 'danger' : 'primary'}" type="button" data-act="access">${esc(t(u.world ? 'admin.remove' : 'admin.give'))}</button>
            <button class="btn" type="button" data-act="reset">${esc(t('admin.reset'))}</button>`}</td>
        </tr>`).join('')}
    </table>
    ${users.length < total ? `<button class="btn" type="button" data-more>${esc(t('admin.more'))}</button>` : ''}`
    : `<p>${esc(t('admin.none'))}</p>`;
  box.querySelector('[data-more]')?.addEventListener('click', () => load({ more: true }));
  for (const button of box.querySelectorAll('[data-act]')) {
    button.addEventListener('click', async () => {
      const user = users.find((u) => u.id === Number(button.closest('tr').dataset.id));
      const name = user.name;
      if (button.dataset.act === 'reset' && !window.confirm(t('admin.resetConfirm', { name }))) return;
      if (button.dataset.act === 'access' && user.world && !window.confirm(t('admin.removeConfirm', { name }))) return;
      button.disabled = true;
      try {
        if (button.dataset.act === 'access') {
          const { world } = await setAccess(user.id, !user.world);
          user.world = world;
          user.worldBy = world ? 'master' : null;
          message = null;
        } else {
          const password = temporaryPassword();
          await resetPassword(user.id, name, password);
          message = { text: t('admin.resetDone', { name, password }) };
        }
      } catch (err) { message = { text: errorText(err), bad: true }; }
      drawList();
    });
  }
}

startPage('admin.title', (main) => {
  if (account?.role !== 'master') {
    main.innerHTML = `<h1>${esc(t('admin.title'))}</h1><p>${esc(t('errors.master-only'))}</p>
      <p><a class="btn" href="account.html">${esc(t('account.signIn'))}</a></p>`;
    return;
  }
  main.innerHTML = `
    <h1>${esc(t('admin.title'))}</h1>
    <p class="button-row"><a class="btn primary" href="admin-cities.html">${esc(t('editor.title'))}</a></p>
    <p>${esc(t('admin.intro'))}</p>
    <div class="admin-tools">
      <input type="search" placeholder="${esc(t('admin.search'))}" aria-label="${esc(t('admin.search'))}" value="${esc(search)}" dir="auto">
      <label class="check"><input type="checkbox" ${only ? 'checked' : ''}> ${esc(t('admin.onlyWorld'))}</label>
      <span data-count></span>
    </div>
    <p class="form-message" data-message role="status"></p>
    <div data-list></div>`;
  let timer;
  main.querySelector('[type=search]').addEventListener('input', (e) => {
    search = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(load, 300);
  });
  main.querySelector('[type=checkbox]').addEventListener('change', (e) => { only = e.target.checked ? 'world' : ''; load(); });
  drawList();
});
if (account?.role === 'master') load();
