// Shared set-up for every page: fonts, styles, language and direction.
// Each page's script starts with:  import './common.js';

import '@fontsource/cairo/400.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '../styles.css';
import { applyLang } from '../i18n.js';

applyLang();

/** Read a value from the page address, e.g. param('game') for play.html?game=cities */
export const param = (name) => new URLSearchParams(location.search).get(name);

/** Escape text for safe use inside innerHTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The games, in menu order. `scoped` games ask for a country first. */
export const GAMES = [
  { id: 'countries', scoped: false, icon: icon('<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z"/><path d="M9 4v14M15 6v14"/>') },
  { id: 'capitals', scoped: false, icon: icon('<path d="M12 3l8 4H4z"/><path d="M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18"/>') },
  { id: 'subdivisions', scoped: true, icon: icon('<path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z"/><path d="M3 12h6l3-3 3 3h6"/>') },
  { id: 'cities', scoped: true, icon: icon('<circle cx="7" cy="8" r="2"/><circle cx="16" cy="6" r="2"/><circle cx="13" cy="15" r="2"/><circle cx="5" cy="17" r="2"/><circle cx="19" cy="17" r="2"/>') },
];

/** A small line icon (24×24, drawn with the current text colour). */
function icon(paths) {
  return `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
}

/** Where a game is played. */
export const playUrl = (game, scope) => `play.html?game=${game}${scope ? `&scope=${scope}` : ''}`;
