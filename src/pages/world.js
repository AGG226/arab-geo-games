// The world cities game: the cities game for every country on Earth, on an unlisted page
// (no other page links to it, and search engines are told not to list it).

import './common.js';
import { t, onLangChange } from '../i18n.js';
import { startGame } from '../game/play.js';

const setTitle = () => { document.title = `${t('worldCities')} · ${t('siteName')}`; };
setTitle();
onLangChange(setTitle);

const { globe, session } = await startGame(document.body, { mode: 'cities', scope: 'world' });
window.game = { globe, session }; // handy for trying things in the browser console
