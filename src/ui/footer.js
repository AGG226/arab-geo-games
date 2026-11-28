// The site footer: links to the About, How to play, Privacy and Credits pages.

import { t, onLangChange } from '../i18n.js';
import { formatYear } from './format.js';

const LINKS = [
  ['about.html', 'footer.about'],
  ['how-to-play.html', 'footer.howToPlay'],
  ['privacy.html', 'footer.privacy'],
  ['credits.html', 'footer.credits'],
];

export function createFooter() {
  const footer = document.createElement('footer');
  footer.className = 'site-footer';
  const draw = () => {
    footer.innerHTML = '';
    const nav = document.createElement('nav');
    for (const [href, key] of LINKS) {
      const a = document.createElement('a');
      a.href = href;
      a.textContent = t(key);
      nav.append(a);
    }
    const small = document.createElement('p');
    small.textContent = `© ${formatYear(new Date().getFullYear())} ${t('siteName')}`;
    footer.append(nav, small);
  };
  draw();
  onLangChange(draw);
  return footer;
}
