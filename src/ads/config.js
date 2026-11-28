// ============================================================================
//  ADS: the ONE file to edit when you add a real ad network (e.g. Google AdSense).
// ============================================================================
//
// Until then, `enabled` is false and the site shows no ads. During development
// (`npm run dev`) the slots appear as grey boxes so you can see where ads will go.
//
// To switch on AdSense later:
//   1. Set enabled: true.
//   2. Paste your publisher id into `client` (it looks like "ca-pub-1234567890123456").
//   3. For each slot below, paste the ad unit id AdSense gives you into `adUnit`.
//   4. Put your line in public/ads.txt (AdSense shows you the exact text).
//   5. If you have visitors from Europe, also set CONSENT.required = true in src/consent.js.
// Another network works the same way: change `scriptSrc` and the `render` function.

export const ADS = {
  enabled: false,

  // Grey placeholder boxes: on while developing, off on the live site (unless you set true)
  showPlaceholders: import.meta.env.DEV,

  client: '', // e.g. 'ca-pub-1234567890123456'

  /** The network's main script, loaded once on pages that have a slot. */
  scriptSrc: (client) => `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`,

  /**
   * The ad positions on the site. Sizes are fixed, so the page does not jump when an ad
   * loads. `mobile` is the size used on screens narrower than 700px; `null` = no ad there.
   */
  slots: {
    'home-banner':   { size: [728, 90],  mobile: [320, 100], adUnit: '' }, // home page, under the games
    'choose-banner': { size: [728, 90],  mobile: [320, 100], adUnit: '' }, // country menus, under the title
    'end-card':      { size: [300, 250], mobile: [300, 250], adUnit: '' }, // end / give-up card
    'game-corner':   { size: [300, 250], mobile: null,       adUnit: '' }, // during play: bottom of the answer column, large screens only
  },

  /** Fill one slot with the network's ad code (here: AdSense's standard unit). */
  render(element, slot) {
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.style.width = '100%';
    ins.style.height = '100%';
    ins.dataset.adClient = ADS.client;
    ins.dataset.adSlot = slot.adUnit;
    element.append(ins);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  },
};
