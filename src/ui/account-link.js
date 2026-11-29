// The account button at the top of the menu pages: "Sign in", or the account's name.

import { t, onLangChange } from '../i18n.js';
import { getAccount } from '../account/account.js';

export function createAccountLink() {
  const link = document.createElement('a');
  link.className = 'btn account-link';
  link.href = 'account.html';
  let account;
  const label = () => {
    link.textContent = account ? account.name : t('account.signIn');
    link.hidden = account === undefined; // not known yet
  };
  label();
  getAccount().then((a) => { account = a; label(); });
  onLangChange(label);
  return link;
}
