// Ad slots. Pages create them with adSlot('home-banner'); this file decides what goes
// in them, based on src/ads/config.js:
//   - ads switched on (and consent given)  -> the network's ad
//   - ads off, placeholders on (dev)        -> a grey box labelled with its size
//   - ads off (live site)                   -> nothing; the slot takes no space

import { ADS } from './config.js';
import { whenConsented, showConsentBanner } from '../consent.js';
import { t } from '../i18n.js';

const phone = () => window.matchMedia('(max-width: 700px)').matches;
let scriptLoaded = false;

/**
 * Create an ad slot element: <div class="ad-slot" data-slot="..."> with a fixed size.
 * Returns null where this slot has no ad (e.g. the game corner on phones), so callers
 * can simply skip it.
 */
export function adSlot(name) {
  const slot = ADS.slots[name];
  if (!slot) throw new Error(`Unknown ad slot: ${name}`);
  const size = phone() ? slot.mobile : slot.size;
  if (!size) return null;
  if (!ADS.enabled && !ADS.showPlaceholders) return null;

  const el = document.createElement('div');
  el.className = 'ad-slot';
  el.dataset.slot = name;
  el.style.width = `${size[0]}px`;
  el.style.height = `${size[1]}px`;

  if (ADS.enabled) {
    showConsentBanner();
    whenConsented(() => {
      loadScript();
      ADS.render(el, slot);
    });
  } else {
    el.classList.add('placeholder');
    el.setAttribute('aria-hidden', 'true');
    el.textContent = `${t('adLabel')} · \u2066${size[0]}×${size[1]}\u2069`; // size reads left to right in Arabic too
  }
  return el;
}

function loadScript() {
  if (scriptLoaded || !ADS.client) return;
  scriptLoaded = true;
  const s = document.createElement('script');
  s.async = true;
  s.src = ADS.scriptSrc(ADS.client);
  s.crossOrigin = 'anonymous';
  document.head.append(s);
}
