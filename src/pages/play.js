// The game page: play.html?game=<countries|capitals|subdivisions|cities>&scope=<country id|all|world>

import { param, GAMES } from './common.js';
import { t, nameOf, onLangChange } from '../i18n.js';
import { loadCountries } from '../data.js';
import { getAccount } from '../account/account.js';
import { startGame } from '../game/play.js';

const game = GAMES.find((g) => g.id === param('game'));
const wanted = param('scope');
if (!game) {
  location.replace('./'); // unknown game: back to the menu
} else if (wanted === 'world' && !(await getAccount())?.world) {
  location.replace(`locked.html?game=${game.id}`); // (the server also refuses to send the data)
} else {
  const countries = await loadCountries();
  // A scope is "world", a country id (subdivisions and cities) or "all"; anything else means "all"
  const isCountry = game.scoped && countries.some((c) => c.id === wanted);
  const scope = wanted === 'world' || isCountry ? wanted : 'all';

  const setTitle = () => {
    const scopeName = isCountry ? nameOf(countries.find((c) => c.id === scope)) : t(scope === 'world' ? 'wholeWorld' : 'wholeArabWorld');
    document.title = `${t(`games.${game.id}`)}: ${scopeName} · ${t('siteName')}`;
  };
  setTitle();
  onLangChange(setTitle);

  const { globe, session } = await startGame(document.body, {
    mode: game.id,
    scope,
    menuHref: `choose.html?game=${game.id}`,
  });
  window.game = { globe, session }; // handy for trying things in the browser console
}
