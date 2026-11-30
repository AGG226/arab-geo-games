// Starting a game: connects the data, the game session, the globe and the UI.
//
//   startGame(document.body, { mode: 'countries' });
//   startGame(document.body, { mode: 'subdivisions', scope: 'SA' });
//   startGame(document.body, { mode: 'cities', scope: 'all' });
//
// mode:  'countries' | 'capitals' | 'subdivisions' | 'cities'
// scope: a country id (e.g. 'SA') or 'all' (whole Arab world); used by subdivisions and cities.
//        'world' = every country on Earth, in any game (only for accounts with access)

import { Globe } from '../globe/globe.js';
import { THEME } from '../theme.js';
import { loadWorld, loadCountries, loadSubdivisions, loadCities, loadBlurbs, loadStates, loadWorldCountries, loadWorldCities, loadWorldSubdivisionLines, loadSubdivisionNames, loadWorldSubdivisionNames } from '../data.js';
import { countryEntries, capitalEntries, subdivisionEntries, cityEntries, countryQualifiers, worldCityEntries, stateQualifiers } from './entries.js';
import { GameSession } from './session.js';
import { loadCityEdits, withEdits } from './city-edits.js';
import { isCompleteCommand } from './commands.js';
import { cityRadius } from './city-size.js';
import { createAnswerInput } from '../ui/answer-input.js';
import { createGuessList } from '../ui/guess-list.js';
import { createCountryCounts } from '../ui/country-counts.js';
import { createHud } from '../ui/hud.js';
import { createEndCard } from '../ui/end-card.js';
import { createMapTooltip } from '../ui/map-tooltip.js';
import { adSlot } from '../ads/ads.js';
import { t, nameOf, onLangChange } from '../i18n.js';
import { createToggleButton, lockIcon } from '../ui/toggle-button.js';
import { createBordersToggle } from '../ui/borders-toggle.js';
import { getAccount } from '../account/account.js';
import { openProgress } from '../account/progress.js';
import { createLangToggle } from '../ui/lang-toggle.js';
import { formatNumber } from '../ui/format.js';

export async function startGame(root, { mode, scope = 'all', menuHref = './' }) {
  const finite = mode !== 'cities';
  const accountPromise = finite ? null : getAccount(); // asked early, used when the data is here
  // The master account's changes to cities (they reach the capitals too)
  const editsPromise = mode === 'cities' || mode === 'capitals' ? loadCityEdits(mode === 'capitals' && scope !== 'world' ? 'all' : scope) : [];
  // ---- globe
  const canvas = document.createElement('canvas');
  canvas.id = 'globe';
  canvas.setAttribute('aria-label', t(`games.${mode}`));
  root.append(canvas);
  const globe = new Globe(canvas);
  // A "loading" note while the data downloads (the whole-Arab-world games load 22 files)
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.textContent = t('loading');
  root.append(loading);
  const wholeWorld = scope === 'world';
  const [world, arabCountries, worldCountries, states] = await Promise.all([
    loadWorld(wholeWorld ? 'world/map.topo.json' : undefined),
    loadCountries(),
    wholeWorld ? loadWorldCountries() : null,
    wholeWorld && mode === 'cities' ? loadStates() : [],
  ]);
  const countries = worldCountries || arabCountries;
  const isArab = new Set(arabCountries.map((c) => c.id));
  globe.evenLand = wholeWorld; // the Arab world is not lighter than the rest there
  globe.setWorld(world);
  const countryById = new Map(countries.map((c) => [c.id, c]));
  const featureById = new Map(world.features.map((f) => [f.properties.id, f]));
  const everything = scope === 'all' || wholeWorld;
  const scopeIds = everything ? countries.map((c) => c.id) : [scope];

  // ---- the answers for this game
  const endless = mode === 'cities';
  let entries;
  if (mode === 'countries') entries = countryEntries(countries, world.features);
  else if (mode === 'capitals') entries = capitalEntries(countries);
  else if (mode === 'subdivisions') {
    // (a few tiny countries have no subdivisions)
    const withSubs = scopeIds.filter((id) => countryById.get(id).subdivisions > 0);
    const lists = await Promise.all(withSubs.map((id) => loadSubdivisions(id, { world: !isArab.has(id) })));
    entries = lists.flatMap((subs, i) => {
      globe.addSubdivisions(withSubs[i], subs);
      return subdivisionEntries(withSubs[i], subs.features);
    });
  } else if (mode === 'cities') {
    const [subNames, worldSubNames] = await Promise.all([
      loadSubdivisionNames(),
      wholeWorld ? loadWorldSubdivisionNames() : {},
    ]);
    const lists = await Promise.all(scopeIds.map(async (id) => (isArab.has(id)
      ? cityEntries(id, await loadCities(id), subNames)
      : worldCityEntries(id, await loadWorldCities(id), worldSubNames))));
    entries = lists.flat();
    // National capitals get a star next to their name in the cities game
    const capitalIds = new Set(countries.map((c) => c.capital.id));
    for (const e of entries) e.isCapital = capitalIds.has(e.id);
  } else throw new Error(`Unknown game mode: ${mode}`);

  // Info-box texts for the answer list (blurbs), joined to the entries by place id
  const blurbFiles = mode === 'countries' || mode === 'capitals' ? ['countries'] : scopeIds.filter((id) => isArab.has(id));
  const blurbs = Object.assign({}, ...(await Promise.all(blurbFiles.map((f) => loadBlurbs(f).catch(() => ({}))))));
  for (const entry of entries) entry.blurb = blurbs[entry.id] || null;
  entries = withEdits(entries, await editsPromise, { countries: mode === 'cities' ? scopeIds : null });

  const account = finite ? null : await accountPromise;
  const store = finite ? null : await openProgress(scope, account);
  await new Promise((r) => setTimeout(r, 0)); // let the page draw before preparing the names
  const session = new GameSession({
    entries,
    qualifiers: states.length ? stateQualifiers(states) : countryQualifiers(countries),
    endless,
  });
  loading.remove();

  // ---- the page around the globe (list first: the phone layout relies on this order)
  // Cities of the whole Arab world (or the world): a second tab counts the cities found in each country
  const countryCounts = endless && everything ? createCountryCounts(countries) : null;
  const list = createGuessList({ countryCounts });
  const hud = createHud({
    endless,
    menuHref,
    onGiveUp: () => session.giveUp(),
    onRestart: () => {
      // The cities game can hold hundreds of saved answers: ask before deleting them
      // (after "/complete" nothing real is lost, so there is nothing to ask)
      if (!finite && !session.filled && session.count > 0 && !window.confirm(t('confirmRestart', { n: formatNumber(session.count) }))) return;
      restart();
    },
  });
  // The hint line: cities game (spec), and the whole-Arab-world subdivisions game,
  // where names like "العاصمة" repeat across countries (agreed rule 13).
  const hint = mode === 'cities'
    ? () => `${t('citiesHint')} · ${t(account ? 'progressSavedAccount' : 'progressSaved')}`
    : mode === 'subdivisions' && everything ? () => t('namesHint') : '';
  const input = createAnswerInput({
    hint,
    onType: (text) => answer(text, { final: false }),
    onEnter: (text) => answer(text, { final: true }),
  });
  input.row.append(hud.counter);
  input.element.append(hud.buttons);
  // Cities games: a button to show or hide the subdivision borders
  const bordersToggle = mode === 'cities' && createBordersToggle({
    load: async () => {
      const ids = scopeIds.filter((id) => isArab.has(id));
      const [lines, ...subdivisions] = await Promise.all([
        wholeWorld ? loadWorldSubdivisionLines() : null,
        ...ids.map((id) => loadSubdivisions(id)),
      ]);
      return { lines, ids, subdivisions };
    },
    show: (data) => {
      globe.clearSubdivisions();
      globe.setLines(data?.lines || null);
      data?.ids.forEach((id, i) => globe.addSubdivisions(id, data.subdivisions[i]));
    },
    onError: () => input.flash('bad', t('loadFailed')),
  });
  if (bordersToggle) hud.addButton(bordersToggle.element);
  // Every game: a button that holds the globe still
  const lockToggle = createToggleButton({
    text: () => t('lockGlobe'),
    icon: lockIcon,
    onChange: (on) => globe.setLocked(on),
  });
  hud.addButton(lockToggle.element);
  // Cities games, master account only: one answer finds every city with that name
  const namesakesToggle = account?.role === 'master' && createToggleButton({
    text: () => t('allNamesakes'),
    onChange: (on) => { session.withNamesakes = on; },
  });
  if (namesakesToggle) hud.addButton(namesakesToggle.element);
  hud.addButton(createLangToggle());
  const endCard = createEndCard({ onPlayAgain: () => restart(), otherGameHref: menuHref });
  root.append(list.element, input.element, endCard.element);

  // Ad during play: only on large screens, at the bottom of the answer column, so it
  // never covers the globe or the input box (spec section 8).
  if (window.matchMedia('(min-width: 1100px) and (min-height: 760px)').matches) {
    const ad = adSlot('game-corner');
    if (ad) {
      ad.classList.add('game-corner');
      root.append(ad);
      document.body.classList.add('has-game-ad');
    }
  }
  hud.setCount(0, session.total);
  if (finite) hud.startTimer();
  input.focus();

  // Tell the globe which parts of the screen the page covers, so places are framed in
  // the free area (and kept up to date when the window or the list changes size).
  const updateInsets = () => {
    const phone = window.matchMedia('(max-width: 700px)').matches;
    const top = input.element.getBoundingClientRect().bottom + 8;
    const left = phone ? 0 : list.element.getBoundingClientRect().right + 8;
    globe.setInsets({ top, left, bottom: phone ? 64 : 0 });
  };
  new ResizeObserver(updateInsets).observe(document.body);
  updateInsets();

  // ---- where the game starts: the chosen country, or the Arab world
  const arabWorld = {
    type: 'FeatureCollection',
    // The Comoros are far south: leaving them out of the framing keeps the view centred.
    features: world.features.filter((f) => f.properties.arab && (scope !== 'all' || f.properties.id !== 'KM')),
  };
  const home = wholeWorld ? [20, 20] : scope === 'all' || mode === 'countries' || mode === 'capitals'
    ? arabWorld
    : featureById.get(scope);
  const homeZoom = wholeWorld ? { zoom: 1 } : {};
  const goHome = () => globe.flyTo(home, homeZoom);
  globe.flyTo(home, { duration: 900, ...homeZoom });

  // ---- what the globe shows for each answer
  const points = new Map(); // entry id -> point (capitals and cities)
  function showOnGlobe(entries, color) {
    for (const entry of entries) {
      if (entry.kind === 'country' || entry.kind === 'subdivision') {
        globe.setHighlight(entry.id, color);
        continue;
      }
      points.set(entry.id, {
        lon: entry.lon,
        lat: entry.lat,
        color,
        radius: entry.kind === 'capital' ? 4.5 : cityRadius(entry.population),
        label: entry.kind === 'capital' ? nameOf(entry) : '',
        entry,
      });
    }
    if (points.size) globe.setPoints([...points.values()]);
  }
  const targetOf = (entry) => entry.feature || [entry.lon, entry.lat];
  const contextOf = (entry) => {
    const country = countryById.get(entry.country);
    if (entry.kind === 'capital') return t('capitalOf', { country: nameOf(country) });
    if (entry.kind === 'city') { // "California, United States"
      const parts = [entry.subdivision, country].filter(Boolean).map((place) => nameOf(place));
      return [...new Set(parts)].join(t('listComma'));
    }
    if (entry.kind === 'subdivision' && everything) return nameOf(country);
    return '';
  };

  // ---- reacting to the player
  function answer(text, { final }) {
    if (isCompleteCommand(text)) {
      input.clear();
      session.fillAll();
    } else {
      handle(session.submit(text, { final }));
    }
  }

  function handle(result) {
    if (result.status === 'correct') {
      input.clear();
      if (!session.complete) input.flash('ok', result.count > 1 ? t('foundMany', { n: formatNumber(result.count) }) : ''); // (the "found them all" message stays)
    } else if (result.status === 'already') {
      input.flash('already', t('already', { name: nameOf(result.entry) }));
    } else if (result.status === 'wrong') {
      input.flash('bad', t('notFound'));
    }
  }

  session.on('found', ({ entry }) => {
    showOnGlobe([entry], THEME.found);
    list.add(entry, { context: () => contextOf(entry), showFlag: mode === 'countries' });
    hud.setCount(session.count, session.total);
    countryCounts?.update(session.countByCountry(), { flash: entry.country });
    globe.showBriefly(targetOf(entry));
    saveProgress();
  });

  // Many answers at once, the first one at the top of the list
  const addAtOnce = (many) => {
    showOnGlobe(many, THEME.found);
    list.addMany(many, (entry) => ({ context: () => contextOf(entry), showFlag: mode === 'countries' }));
    hud.setCount(session.count, session.total);
    countryCounts?.update(session.countByCountry());
  };
  session.on('found-many', ({ entries: many }) => {
    addAtOnce(many);
    globe.showBriefly(targetOf(many[0]));
    saveProgress();
  });
  session.on('restore', ({ entries: saved }) => addAtOnce([...saved].reverse()));

  session.on('reveal', ({ entries: missing }) => {
    showOnGlobe(missing, THEME.revealed);
    list.addMany([...missing].reverse(), (entry) => ({ revealed: true, context: () => contextOf(entry), showFlag: mode === 'countries' }));
    hud.setGameOver(true);
    input.disable();
    goHome();
    endCard.show({ found: session.count, total: session.total, ms: hud.stopTimer() });
  });

  // "/complete": everything filled in. Not saved, so the cities game's real progress stays.
  session.on('fill', ({ entries: missing }) => {
    addAtOnce(missing);
    goHome();
  });

  session.on('complete', () => {
    hud.setGameOver(true);
    input.say(t('complete'));
    endCard.show({ found: session.count, total: session.total, ms: hud.stopTimer() });
  });

  // ---- cities game: progress is kept in the account, or on this device when signed out
  let notInGame = []; // saved cities that are not in the game now (hidden, or added ones that could not be loaded): kept
  function saveProgress() {
    if (!finite) store.save([...notInGame, ...session.foundIds()]);
  }
  function loadProgress() {
    if (finite) return;
    // (after "/complete" and Restart: the saved cities, plus nothing from the command)
    const known = new Set(entries.map((e) => e.id));
    notInGame = store.ids.filter((id) => !known.has(id));
    session.restore(store.ids);
    countryCounts?.update(session.countByCountry());
  }
  loadProgress();

  // ---- hover card: pointing at (or tapping) a place already guessed shows its card,
  // in the same format as the answer list (with the flag in the countries game)
  const tooltip = createMapTooltip();
  root.append(tooltip.element);
  const entryById = new Map(entries.map((e) => [e.id, e]));
  globe.onHover = (pick, pos) => {
    let entry = null;
    if (pick?.type === 'point') entry = pick.point.entry;
    else if (pick?.type === 'country' && mode === 'countries') entry = entryById.get(pick.id);
    else if (pick?.type === 'subdivision' && mode === 'subdivisions') entry = entryById.get(pick.id);
    const found = entry && session.found.get(entry.id);
    if (!found || !pos) { tooltip.hide(); canvas.style.cursor = ''; return; }
    const r = canvas.getBoundingClientRect();
    tooltip.show(entry, { x: pos.x + r.left, y: pos.y + r.top }, {
      revealed: found.revealed,
      context: () => contextOf(entry),
      showFlag: mode === 'countries',
    });
    canvas.style.cursor = 'pointer';
  };

  // ---- language switched during the game: redraw every text, keep the game as it is
  onLangChange(() => {
    canvas.setAttribute('aria-label', t(`games.${mode}`));
    input.relabel();
    hud.relabel();
    if (bordersToggle) bordersToggle.relabel();
    lockToggle.relabel();
    if (namesakesToggle) namesakesToggle.relabel();
    list.relabel();
    endCard.relabel();
    for (const p of points.values()) if (p.label) p.label = nameOf(p.entry);
    globe.setPoints([...points.values()]);
    tooltip.hide();
    input.focus(); // the player can keep typing straight away
  });

  function restart() {
    tooltip.hide();
    const wasFilled = session.filled; // after "/complete", restart brings the saved progress back
    session.reset();
    if (!finite && !wasFilled) { store.clear(); notInGame = []; }
    endCard.hide();
    if (finite) hud.startTimer();
    globe.clearHighlights();
    points.clear();
    globe.setPoints([]);
    list.clear();
    countryCounts?.update(session.countByCountry());
    hud.setCount(0, session.total);
    hud.setGameOver(false);
    input.disable(false);
    input.clear();
    input.say('');
    input.focus();
    goHome();
    if (wasFilled) loadProgress();
  }

  return { globe, session };
}
