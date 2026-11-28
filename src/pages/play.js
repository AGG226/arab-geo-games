// The game page: play.html?game=<countries|capitals|subdivisions|cities>&scope=<country id|all>

import { param, GAMES } from './common.js';
import { t, nameOf, onLangChange } from '../i18n.js';
import { loadCountries } from '../data.js';
import { startGame } from '../game/play.js';

const game = GAMES.find((g) => g.id === param('game'));
if (!game) {
  location.replace('./'); // unknown game: back to the menu
} else {
  const countries = await loadCountries();
  // A scoped game needs a valid country id or "all"; anything else means "all"
  const wanted = param('scope');
  const scope = game.scoped && countries.some((c) => c.id === wanted) ? wanted : 'all';

  const setTitle = () => {
    const scopeName = scope === 'all' ? t('wholeArabWorld') : nameOf(countries.find((c) => c.id === scope));
    document.title = game.scoped
      ? `${t(`games.${game.id}`)}: ${scopeName} · ${t('siteName')}`
      : `${t(`games.${game.id}`)} · ${t('siteName')}`;
  };
  setTitle();
  onLangChange(setTitle);

  const { globe, session } = await startGame(document.body, {
    mode: game.id,
    scope,
    menuHref: game.scoped ? `choose.html?game=${game.id}` : './',
  });
  window.game = { globe, session }; // handy for trying things in the browser console
}
