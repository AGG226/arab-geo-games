// Demo page for the game engine (engine-demo.html). Without a ?mode= it shows a plain
// list of test games; with one it starts that game. Milestone 4 replaces this with the
// real home page and menus.

import '@fontsource/cairo/400.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import './styles.css';
import { applyLang } from './i18n.js';
import { startGame } from './game/play.js';

applyLang();
const params = new URLSearchParams(location.search);
const mode = params.get('mode');

if (mode) {
  const { globe, session } = await startGame(document.body, {
    mode,
    scope: params.get('scope') || 'all',
    menuHref: 'engine-demo.html',
  });
  window.game = { globe, session }; // handy for trying things in the browser console
} else {
  document.body.style.overflow = 'auto';
  document.body.innerHTML = `
    <main style="max-width:520px;margin:40px auto;padding:0 16px">
      <h1 style="font-size:22px">تجربة محرّك الألعاب (المرحلة ٣)</h1>
      <p style="color:var(--muted)">Game engine demo — milestone 3</p>
      <ul style="line-height:2.2">
        <li><a href="?mode=countries">الدول — Countries</a></li>
        <li><a href="?mode=capitals">العواصم — Capitals</a></li>
        <li><a href="?mode=subdivisions&scope=SA">مناطق السعودية — Saudi regions</a></li>
        <li><a href="?mode=subdivisions&scope=PS">أقضية فلسطين — Palestine sub-districts</a></li>
        <li><a href="?mode=subdivisions&scope=all">كل التقسيمات — All subdivisions</a></li>
        <li><a href="?mode=cities&scope=LB">مدن لبنان — Lebanon cities</a></li>
        <li><a href="?mode=cities&scope=all">كل المدن — All cities</a></li>
      </ul>
    </main>`;
  for (const a of document.querySelectorAll('a')) a.style.color = '#f5b942';
}
