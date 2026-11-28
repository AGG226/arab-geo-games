// The card that appears when the player points at (or taps) a place they have already
// guessed on the globe. It uses the same card as the answer list.
//
//   const tip = createMapTooltip();
//   tip.show(entry, { x, y }, { showFlag: true });   // x, y = pointer position in the page
//   tip.hide();

import { renderPlaceCard } from './guess-list.js';

export function createMapTooltip() {
  const box = document.createElement('div');
  box.className = 'map-tooltip';
  box.hidden = true;
  box.setAttribute('role', 'tooltip');
  let current = null;

  return {
    element: box,
    show(entry, { x, y }, options = {}) {
      if (current !== entry) {
        box.replaceChildren(renderPlaceCard(entry, options, { withBlurb: false }));
        current = entry;
      }
      box.hidden = false;
      // Next to the pointer, kept inside the window
      const gap = 16;
      const { width, height } = box.getBoundingClientRect();
      let left = x + gap;
      let top = y + gap;
      if (left + width > window.innerWidth - 8) left = x - gap - width;
      if (top + height > window.innerHeight - 8) top = y - gap - height;
      box.style.left = `${Math.max(8, left)}px`;
      box.style.top = `${Math.max(8, top)}px`;
    },
    hide() {
      box.hidden = true;
      current = null;
    },
  };
}
