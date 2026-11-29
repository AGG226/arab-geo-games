// Shared script for the text pages (about, how to play, privacy, credits).
//
// Each page's HTML contains its text in both languages:
//   <article data-lang="ar" data-title="...">...</article>
//   <article data-lang="en" data-title="...">...</article>
// CSS shows only the one matching the current language; this script adds the header
// (site name + language button) and the footer, and keeps the page title in step.

import './common.js';
import { t, getLang, onLangChange } from '../i18n.js';
import { createLangToggle } from '../ui/lang-toggle.js';
import { createAccountLink } from '../ui/account-link.js';
import { createFooter } from '../ui/footer.js';
import { showConsentBanner } from '../consent.js';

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

function update() {
  home.textContent = t('siteName');
  const article = document.querySelector(`article[data-lang="${getLang()}"]`);
  document.title = `${article?.dataset.title || ''} · ${t('siteName')}`;
}
update();
onLangChange(update);
showConsentBanner();
