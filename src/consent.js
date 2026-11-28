// Cookie consent: a hook for later (needed when ads are shown to visitors from Europe).
//
// While CONSENT.required is false, nothing is shown and ads (once enabled) may load.
// When you set it to true, a small banner asks visitors to accept or decline; their
// choice is remembered on their device, and ads load only after "accept".
// If you later use a certified consent tool (a "CMP", e.g. Google's own), replace
// showConsentBanner() with its code and call setConsent() from its callback.

import { t } from './i18n.js';

export const CONSENT = {
  required: false, // set to true once ads are switched on, if you have visitors from Europe
};

const KEY = 'cookie-consent'; // 'granted' | 'denied'
const listeners = new Set();

/** 'granted', 'denied', or null (not asked yet). When consent is not required: 'granted'. */
export function getConsent() {
  if (!CONSENT.required) return 'granted';
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function setConsent(value) {
  try { localStorage.setItem(KEY, value); } catch { /* ignore */ }
  for (const fn of listeners) fn(value);
}

/** Run fn once consent is granted (right away if it already is). */
export function whenConsented(fn) {
  if (getConsent() === 'granted') { fn(); return; }
  const listener = (value) => {
    if (value === 'granted') { listeners.delete(listener); fn(); }
  };
  listeners.add(listener);
}

/** Show the consent banner if consent is required and the visitor has not chosen yet. */
export function showConsentBanner({ force = false } = {}) {
  if (!CONSENT.required || (!force && getConsent())) return;
  document.querySelector('.consent-banner')?.remove();
  const bar = document.createElement('div');
  bar.className = 'consent-banner';
  bar.setAttribute('role', 'dialog');
  bar.innerHTML = `
    <p></p>
    <div class="consent-buttons">
      <a class="btn" href="privacy.html"></a>
      <button class="btn" type="button" data-v="denied"></button>
      <button class="btn primary" type="button" data-v="granted"></button>
    </div>`;
  bar.querySelector('p').textContent = t('consentText');
  bar.querySelector('a').textContent = t('consentMore');
  bar.querySelector('[data-v="denied"]').textContent = t('consentDecline');
  bar.querySelector('[data-v="granted"]').textContent = t('consentAccept');
  for (const b of bar.querySelectorAll('button')) {
    b.addEventListener('click', () => { setConsent(b.dataset.v); bar.remove(); });
  }
  document.body.append(bar);
}
