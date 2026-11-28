// The Arabic/English toggle button. It shows the OTHER language's name
// ("English" while the site is in Arabic, "العربية" while it is in English).
//
//   container.append(createLangToggle());

import { getLang, setLang, t, onLangChange } from '../i18n.js';

export function createLangToggle({ className = 'btn lang-toggle' } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  const label = () => {
    button.textContent = t('switchLang');
    button.setAttribute('aria-label', t('switchLangLabel'));
    // The label is in the other language, so mark it as such for screen readers
    button.lang = getLang() === 'ar' ? 'en' : 'ar';
  };
  label();
  button.addEventListener('click', () => setLang(getLang() === 'ar' ? 'en' : 'ar'));
  onLangChange(label);
  return button;
}
