// The master account's city editor: search the cities, change them, add new ones.
// (Hiding the page is not what protects it: the server answers only the master account.)
//
// The changes are kept in the database and put on top of the city files: src/game/city-edits.js.

import { startPage, errorText } from './page.js';
import { esc } from './common.js';
import { t, nameOf, getLang } from '../i18n.js';
import { formatNumber, formatPopulation } from '../ui/format.js';
import { normalize } from '../game/normalize.js';
import { cityEntries, worldCityEntries } from '../game/entries.js';
import { ARAB_COUNTRIES, addedEntry, applyChange, changeFromForm, fetchCityEdits, kilometres, needsArabicName, pointInFeature } from '../game/city-edits.js';
import { getAccount, saveCity, removeCity } from '../account/account.js';
import { loadArabicSuggestions, loadBlurbs, loadCities, loadStates, loadSubdivisionNames, loadSubdivisions, loadWorld, loadWorldCities, loadWorldSubdivisionNames } from '../data.js';
import { Globe } from '../globe/globe.js';
import { THEME } from '../theme.js';

const SHOWN = 60; // results in the list
const arab = new Set(ARAB_COUNTRIES);
const account = await getAccount();
const isMaster = account?.role === 'master';

let states = [];       // every country: { id, ar, en, territories }
let subNames = null;   // { arab, world } names of the subdivisions
let edits = new Map(); // city id -> edit
let suggestions = {};  // city id -> a likely Arabic name
let scope = 'all';     // 'all', 'world', 'changed', 'removed', 'no-arabic' (Arab cities without an Arabic name) or a country id
let search = '';
let results = null;    // null = still loading
let editing = null;    // { base, edit, draft } of the open form
let message = null;    // { text, bad }
let main;
let listScroll = 0;  // where the list was before opening a city
const openGroups = new Set(); // the countries opened in the 'no-arabic' list

// ---------------------------------------------------------------- the cities

const cityCache = new Map(); // country id -> promise of its cities as they are in the files

function citiesOf(country) {
  if (!cityCache.has(country)) {
    cityCache.set(country, (async () => {
      const [rows, blurbs] = await Promise.all([
        arab.has(country) ? loadCities(country) : loadWorldCities(country),
        arab.has(country) ? loadBlurbs(country).catch(() => ({})) : {},
      ]);
      const entries = arab.has(country) ? cityEntries(country, rows, subNames.arab) : worldCityEntries(country, rows, subNames.world);
      for (const entry of entries) {
        entry.blurb = blurbs[entry.id] || null;
        entry.keys = [...new Set(entry.names.map((n) => normalize(n)))].join('|'); // for the search
      }
      return entries;
    })().catch((err) => { cityCache.delete(country); throw err; }));
  }
  return cityCache.get(country);
}

/** A city with its change on top, ready for the list: { city, base, edit } */
function withEdit(base, edit) {
  const city = !edit ? base : base ? applyChange(base, edit.change) : addedEntry(edit);
  if (edit) city.keys = [...new Set(city.names.map((n) => normalize(n)))].join('|');
  return { city, base, edit };
}

const isRemoved = (row) => Boolean(row.edit?.change.hidden);

/**
 * Take a city out of the games, or put it back. Nothing is lost: a removed city keeps its id, its
 * names and the other changes, and stays in the editor's list of removed cities.
 */
async function setRemoved(row, removed) {
  const { hidden, ...change } = row.edit?.change || {};
  const id = row.base?.id || row.edit.id;
  if (!removed && row.base && !Object.keys(change).length) { // nothing else was changed
    await removeCity(id);
    edits.delete(id);
    Object.assign(row, { city: row.base, edit: undefined });
    return;
  }
  const saved = await saveCity(id, row.city.country, removed ? { ...change, hidden: true } : change);
  edits.set(saved.id, saved);
  Object.assign(row, withEdit(row.base, saved));
}

const addedIn = (countries) => [...edits.values()].filter((e) => e.added && countries.includes(e.country)).map((e) => withEdit(null, e));

let searchRun = 0;
async function runSearch() {
  const run = ++searchRun;
  const removedOnly = scope === 'removed';
  const changedOnly = scope === 'changed' || removedOnly;
  const noArabic = scope === 'no-arabic';
  const countries = scope === 'all' || noArabic ? ARAB_COUNTRIES
    : scope === 'world' ? states.map((s) => s.id)
      : changedOnly ? [...new Set([...edits.values()].map((e) => e.country))] : [scope];
  // Removed cities have a list of their own (and are in 'changed')
  const listed = (row) => (removedOnly ? isRemoved(row) : changedOnly || !isRemoved(row)) && (!noArabic || needsArabicName(row.city.ar));
  try {
    results = null;
    drawResults();
    const lists = await Promise.all(countries.map(citiesOf));
    if (run !== searchRun) return; // typed on meanwhile
    const key = normalize(search);
    const found = [];
    for (const base of lists.flat()) {
      const edit = edits.get(base.id);
      if (changedOnly && !edit) continue;
      const row = withEdit(base, edit);
      if (!listed(row)) continue;
      if (!key || row.city.keys.includes(key)) found.push(row);
    }
    found.push(...addedIn(countries).filter((row) => (!key || row.city.keys.includes(key)) && listed(row)));
    // Exact names first, then names starting with the text; larger cities first
    const rank = ({ city }) => {
      const all = `|${city.keys}|`;
      return !key || all.includes(`|${key}|`) ? 0 : all.includes(`|${key}`) ? 1 : 2;
    };
    for (const row of found) row.rank = rank(row);
    found.sort((a, b) => a.rank - b.rank || (b.city.population || 0) - (a.city.population || 0));
    results = noArabic ? { groups: byCountry(found), total: found.length } : { rows: found.slice(0, SHOWN), total: found.length };
  } catch (err) {
    if (run !== searchRun) return;
    console.error(err);
    results = { rows: [], total: 0 };
    message = { text: err.code ? errorText(err) : t('loadFailed'), bad: true };
  }
  drawResults();
}

const countryOf = (id) => states.find((s) => s.id === id);
const placeLine = (city) => [...new Set([city.subdivision, countryOf(city.country)].filter(Boolean).map(nameOf))].join(t('listComma'));

// ---------------------------------------------------------------- the search page

function drawSearch() {
  const option = (value, label) => `<option value="${esc(value)}" ${value === scope ? 'selected' : ''}>${esc(label)}</option>`;
  const byName = [...states].sort((a, b) => nameOf(a).localeCompare(nameOf(b), getLang()));
  main.innerHTML = `
    <h1>${esc(t('editor.title'))}</h1>
    <p>${esc(t('editor.intro'))}</p>
    <p class="button-row">
      <button class="btn primary" type="button" data-add>${esc(t('editor.add'))}</button>
      <a class="btn" href="admin.html">${esc(t('account.adminMenu'))}</a>
    </p>
    <div class="admin-tools">
      <input type="search" placeholder="${esc(t('editor.search'))}" aria-label="${esc(t('editor.search'))}" value="${esc(search)}" dir="auto">
      <select aria-label="${esc(t('editor.where'))}">
        ${option('all', t('wholeArabWorld'))}${option('world', t('wholeWorld'))}${option('changed', t('editor.changed'))}${option('removed', t('editor.removedList'))}${option('no-arabic', t('editor.noArabic'))}
        <optgroup label="${esc(t('games.countries'))}">${byName.map((s) => option(s.id, nameOf(s))).join('')}</optgroup>
      </select>
      <span data-count></span>
    </div>
    <p class="form-message" data-message role="status"></p>
    <div data-list></div>`;
  let timer;
  main.querySelector('[type=search]').addEventListener('input', (e) => {
    search = e.target.value;
    message = null;
    clearTimeout(timer);
    timer = setTimeout(runSearch, 250);
  });
  main.querySelector('select').addEventListener('change', (e) => { scope = e.target.value; message = null; runSearch(); });
  main.querySelector('[data-add]').addEventListener('click', () => openForm({ base: null, edit: null }));
  drawResults();
}

function drawMessage() {
  const note = main.querySelector('[data-message]');
  if (!note) return;
  note.textContent = message?.text || '';
  note.className = `form-message ${message ? (message.bad ? 'bad' : 'good') : ''}`;
}

function drawResults() {
  const box = main?.querySelector('[data-list]');
  if (!box || editing) return;
  drawMessage();
  main.querySelector('[data-count]').textContent = results ? t('citiesCount', { n: formatNumber(results.total) }) : '';
  if (!results) { box.innerHTML = `<p>${esc(t('loading'))}</p>`; return; }
  if (results.groups) { drawGroups(box); return; }
  box.innerHTML = results.rows.length ? `
    <ul class="city-results">
      ${results.rows.map(({ city, edit }, i) => {
    const other = getLang() === 'ar' ? city.en : city.ar;
    const tag = !edit ? '' : edit.change.hidden ? t('editor.tagHidden') : t(edit.added ? 'editor.tagAdded' : 'editor.tagChanged');
    return `<li><button type="button" class="open" data-i="${i}">
          <b><bdi>${esc(nameOf(city))}</bdi></b>${other && other !== nameOf(city) ? ` <bdi class="muted">${esc(other)}</bdi>` : ''}
          ${tag ? `<span class="tag">${esc(tag)}</span>` : ''}
          <small>${esc([placeLine(city), formatPopulation(city)].filter(Boolean).join(' · '))}</small>
        </button><button type="button" class="btn" data-toggle="${i}"></button></li>`;
  }).join('')}
    </ul>
    ${results.total > SHOWN ? `<p class="muted">${esc(t('editor.more', { n: formatNumber(SHOWN) }))}</p>` : ''}`
    : `<p>${esc(t('editor.none'))}</p>`;
  for (const button of box.querySelectorAll('[data-i]')) {
    button.addEventListener('click', () => openForm(results.rows[Number(button.dataset.i)]));
  }
  for (const button of box.querySelectorAll('[data-toggle]')) {
    removeButton(button, results.rows[Number(button.dataset.toggle)], (err) => { message = err && { text: errorText(err), bad: true }; drawMessage(); });
  }
}

/** "Remove" / "Put back" in a list: the city stays in sight, crossed out, so that a slip is easily undone. */
function removeButton(button, row, done) {
  const li = button.closest('li');
  const draw = () => {
    const removed = isRemoved(row);
    button.textContent = t(removed ? 'editor.putBack' : 'editor.remove');
    button.classList.toggle('danger', !removed);
    button.setAttribute('aria-label', `${button.textContent}: ${nameOf(row.city)}`);
    li.classList.toggle('removed', removed && scope !== 'removed');
  };
  draw();
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await setRemoved(row, !isRemoved(row));
      li.querySelector('.tag')?.remove();
      done(null);
    } catch (err) { done(err); }
    button.disabled = false;
    draw();
  });
}

// ---------------------------------------------------------------- Arab cities without an Arabic name

/** [{ country, rows }], countries in alphabetical order, each with its largest cities first. */
function byCountry(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.city.country)) groups.set(row.city.country, []);
    groups.get(row.city.country).push(row);
  }
  return [...groups].map(([country, list]) => ({ country, rows: list }));
}

const toDo = (row) => needsArabicName(row.city.ar) && !isRemoved(row);

function drawGroups(box) {
  const groups = [...results.groups].sort((a, b) => nameOf(countryOf(a.country)).localeCompare(nameOf(countryOf(b.country)), getLang()));
  box.innerHTML = groups.length
    ? `<p>${esc(t('editor.noArabicHelp'))}</p>${groups.map(({ country }) => `<details class="city-group" data-country="${country}" ${openGroups.has(country) ? 'open' : ''}><summary></summary><ul></ul></details>`).join('')}`
    : `<p>${esc(t('editor.noArabicNone'))}</p>`;
  for (const { country, rows } of groups) {
    const details = box.querySelector(`[data-country="${country}"]`);
    const label = () => {
      const left = rows.filter(toDo).length;
      details.querySelector('summary').textContent = `${nameOf(countryOf(country))} (${left ? formatNumber(left) : '✓'})`;
      main.querySelector('[data-count]').textContent = t('citiesCount', { n: formatNumber(results.groups.flatMap((g) => g.rows).filter(toDo).length) });
    };
    label();
    // A country's rows are made when it is first opened (Palestine has almost 500)
    const fill = () => {
      const ul = details.querySelector('ul');
      if (!ul.childElementCount) ul.append(...rows.map((row) => groupRow(row, label)));
    };
    if (details.open) fill();
    details.addEventListener('toggle', () => {
      if (details.open) { openGroups.add(country); fill(); } else openGroups.delete(country);
    });
  }
}

/** One city with a box for its Arabic name. Enter saves it and goes to the next city. */
function groupRow(row, onSaved) {
  const { city } = row;
  const suggestion = needsArabicName(city.ar) ? suggestions[city.id] : '';
  const li = document.createElement('li');
  li.classList.toggle('suggested', Boolean(suggestion));
  li.innerHTML = `
    <div><button class="link-button" type="button"><bdi>${esc(city.en)}</bdi></button>
      <small>${esc([city.subdivision && nameOf(city.subdivision), formatPopulation(city)].filter(Boolean).join(' · '))}
        · <a href="https://www.openstreetmap.org/?mlat=${city.lat}&amp;mlon=${city.lon}#map=14/${city.lat}/${city.lon}" target="_blank" rel="noopener noreferrer">${esc(t('editor.onMap'))}</a></small></div>
    <form><input lang="ar" dir="rtl" maxlength="120" autocomplete="off" placeholder="${esc(t('editor.ar'))}" aria-label="${esc(`${t('editor.ar')}: ${city.en}`)}" value="${esc(suggestion || (needsArabicName(city.ar) ? '' : city.ar))}" ${suggestion ? `title="${esc(t('editor.suggestion'))}"` : ''}>
      <button class="btn" type="submit">${esc(t('editor.save'))}</button>
      <button class="btn" type="button" data-toggle></button></form>
    <p class="form-message" role="status" hidden></p>`;
  const input = li.querySelector('input');
  const note = li.querySelector('.form-message');
  input.addEventListener('input', () => li.classList.remove('suggested')); // now it is the typed name
  const say = (text, kind) => { note.hidden = !text; note.textContent = text; note.className = `form-message ${kind}`; };
  li.querySelector('.link-button').addEventListener('click', () => openForm(row));
  removeButton(li.querySelector('[data-toggle]'), row, (err) => { say(err ? errorText(err) : '', 'bad'); if (!err) onSaved(); });
  li.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ar = input.value.trim();
    if (needsArabicName(ar) || !normalize(ar)) { say(t('editor.needArabic'), 'bad'); return; }
    li.nextElementSibling?.querySelector('input').focus();
    say(t('account.working'), '');
    try {
      const saved = await saveCity(row.base?.id || row.edit.id, city.country, { ...(row.edit?.change || {}), ar });
      edits.set(saved.id, saved);
      Object.assign(row, withEdit(row.base, saved));
      li.classList.remove('suggested');
      li.classList.add('done');
      say(`✓ ${t('editor.saved', { name: ar })}`, 'good');
      onSaved();
    } catch (err) { say(errorText(err), 'bad'); }
  });
  return li;
}

// ---------------------------------------------------------------- the form

/** "١٬٢٣٤" or "1,234" as a number; null if empty, NaN if not a number. */
function readNumber(text) {
  const plain = String(text).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/٫/g, '.').replace(/[,٬\s]/g, '').replace('−', '-');
  if (!plain) return null;
  return /^-?\d+(\.\d+)?$/.test(plain) ? Number(plain) : NaN;
}

const lines = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean);

function openForm({ base, edit }) {
  const city = edit ? withEdit(base, edit).city : base;
  editing = {
    base,
    edit: edit || null,
    draft: {
      // a city without a name of its own in Arabic shows the Latin one in the games
      ar: city && (city.ar !== city.en || /\p{Script=Arabic}/u.test(city.ar)) ? city.ar : '',
      en: city && (city.ar !== city.en || !/\p{Script=Arabic}/u.test(city.en)) ? city.en : '',
      names: city ? [...new Set(city.names)].join('\n') : '',
      population: city?.population ? String(city.population) : '',
      populationYear: city?.populationYear ? String(city.populationYear) : '',
      lat: city ? String(city.lat) : '',
      lon: city ? String(city.lon) : '',
      country: city?.country || (countryOf(scope) ? scope : ''),
      sub: city?.subdivision ? JSON.stringify([city.subdivision.ar, city.subdivision.en]) : '',
      blurbAr: city?.blurb?.ar || '',
      blurbEn: city?.blurb?.en || '',
      hidden: Boolean(edit?.change.hidden),
    },
  };
  editing.start = JSON.stringify(editing.draft);
  message = null;
  listScroll = window.scrollY;
  drawForm();
  window.scrollTo(0, 0);
}

function closeForm() {
  globeView = null;
  editing = null;
  drawSearch();
  runSearch().then(() => { if (!editing) window.scrollTo(0, listScroll); }); // back to the same spot
}

function readDraft() {
  const form = main.querySelector('form');
  if (!form || !editing) return;
  const data = Object.fromEntries(new FormData(form));
  editing.draft = { ...editing.draft, ...data };
}

function drawForm() {
  const { base, edit, draft } = editing;
  const isNew = !base && !edit;
  const input = (name, label, { help = '', ...attrs } = {}) => `
    <label>${esc(label)}
      <input name="${name}" value="${esc(draft[name])}" autocomplete="off" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}>
      ${help ? `<small>${esc(help)}</small>` : ''}
    </label>`;
  const area = (name, label, rows, help, dir = 'auto') => `
    <label>${esc(label)}
      <textarea name="${name}" rows="${rows}" dir="${dir}" maxlength="${name === 'names' ? 20000 : 2000}">${esc(draft[name])}</textarea>
      <small>${esc(help)}</small>
    </label>`;
  const byName = [...states].sort((a, b) => nameOf(a).localeCompare(nameOf(b), getLang()));
  main.innerHTML = `
    <h1>${isNew ? esc(t('editor.add')) : `<bdi>${esc(nameOf(withEdit(base, edit).city))}</bdi>`}</h1>
    <form class="card-form city-form" novalidate>
      <div class="city-place">
        <canvas class="city-map" aria-label="${esc(t('editor.map'))}"></canvas>
        <small>${esc(t('editor.mapHelp'))}</small>
        <p class="form-message bad" data-place role="status"></p>
        <div class="two">
          ${input('lat', t('editor.lat'), { dir: 'ltr', inputmode: 'decimal' })}
          ${input('lon', t('editor.lon'), { dir: 'ltr', inputmode: 'decimal' })}
        </div>
        <label>${esc(t('editor.country'))}
          <select name="country" ${base ? 'disabled' : ''}>
            <option value="">—</option>
            ${byName.map((s) => `<option value="${s.id}" ${s.id === draft.country ? 'selected' : ''}>${esc(nameOf(s))}</option>`).join('')}
          </select>
        </label>
        <label>${esc(t('editor.state'))}<select name="sub"></select></label>
      </div>
      <div class="city-texts">
        <div class="two">
          ${input('ar', t('editor.ar'), { dir: 'rtl', lang: 'ar', maxlength: 120 })}
          ${input('en', t('editor.en'), { dir: 'ltr', lang: 'en', maxlength: 120 })}
        </div>
        ${area('names', t('editor.names'), 7, t('editor.namesHelp'))}
        <div class="two">
          ${input('population', t('population'), { dir: 'ltr', inputmode: 'numeric' })}
          ${input('populationYear', t('editor.year'), { dir: 'ltr', inputmode: 'numeric', help: t('editor.yearHelp') })}
        </div>
        ${area('blurbAr', t('editor.blurbAr'), 4, t('editor.blurbHelp'), 'rtl')}
        ${area('blurbEn', t('editor.blurbEn'), 4, t('editor.blurbHelp'), 'ltr')}
        ${draft.hidden ? `<p class="form-message bad">${esc(t('editor.isRemoved'))}</p>` : ''}
        <p class="form-message" data-message role="status"></p>
        <div class="button-row">
          <button class="btn primary" type="submit">${esc(t(isNew ? 'editor.add' : 'editor.save'))}</button>
          <button class="btn" type="button" data-cancel>${esc(t('editor.cancel'))}</button>
          ${isNew ? '' : `<button class="btn ${draft.hidden ? '' : 'danger'}" type="button" data-toggle>${esc(t(draft.hidden ? 'editor.putBack' : 'editor.remove'))}</button>`}
          ${edit && (!edit.added || draft.hidden) ? `<button class="btn danger" type="button" data-remove>${esc(t(edit.added ? 'editor.delete' : 'editor.undo'))}</button>` : ''}
        </div>
      </div>
    </form>`;
  const form = main.querySelector('form');
  drawMessage();
  fillStates();
  drawMap();
  form.elements.country.addEventListener('change', () => { form.elements.sub.replaceChildren(); readDraft(); editing.draft.sub = ''; fillStates(); drawMap(); checkPlace(); });
  for (const name of ['lat', 'lon']) {
    form.elements[name].addEventListener('paste', (e) => { // "24.68, 46.72", as copied from a map website
      const both = e.clipboardData.getData('text').match(/^\s*\(?(-?\d+\.?\d*)\s*[,\s]\s*(-?\d+\.?\d*)\)?\s*$/);
      if (!both) return;
      e.preventDefault();
      setPlace({ lat: Number(both[1]), lon: Number(both[2]) });
    });
    form.elements[name].addEventListener('change', () => { const place = readPlace(); if (place) setPlace(place); });
  }
  for (const name of ['population', 'ar', 'en']) form.elements[name].addEventListener('input', drawPoints);
  main.querySelector('[data-cancel]').addEventListener('click', () => {
    readDraft();
    if (JSON.stringify(editing.draft) === editing.start || window.confirm(t('editor.discard'))) closeForm();
  });
  main.querySelector('[data-toggle]')?.addEventListener('click', async (e) => {
    readDraft();
    if (JSON.stringify(editing.draft) !== editing.start && !window.confirm(t('editor.discard'))) return;
    const row = withEdit(base, edit);
    e.target.disabled = true;
    try {
      const removed = !draft.hidden;
      await setRemoved(row, removed);
      message = { text: t(removed ? 'editor.removedDone' : 'editor.putBackDone', { name: nameOf(row.city) }) };
      closeForm();
    } catch (err) { e.target.disabled = false; message = { text: errorText(err), bad: true }; drawMessage(); }
  });
  main.querySelector('[data-remove]')?.addEventListener('click', async () => {
    if (!window.confirm(t(edit.added ? 'editor.deleteConfirm' : 'editor.undoConfirm', { name: nameOf(withEdit(base, edit).city) }))) return;
    try {
      await removeCity(edit.id);
      edits.delete(edit.id);
      message = { text: t(edit.added ? 'editor.deleted' : 'editor.undone') };
      closeForm();
    } catch (err) { message = { text: errorText(err), bad: true }; drawMessage(); }
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
}

/** The position in the form: { lat, lon }, or null if it isn't one. */
function readPlace() {
  const { lat, lon } = main.querySelector('form').elements;
  const place = { lat: readNumber(lat.value), lon: readNumber(lon.value) };
  const ok = (v, max) => v !== null && Math.abs(v) <= max; // (false for NaN)
  return ok(place.lat, 90) && ok(place.lon, 180) ? place : null;
}

async function save() {
  readDraft();
  const { base, edit, draft } = editing;
  const form = main.querySelector('form');
  const fail = (key) => { message = { text: t(key), bad: true }; drawMessage(); };
  const place = readPlace();
  const country = base?.country || draft.country;
  const ar = draft.ar.trim();
  const en = draft.en.trim();
  const population = readNumber(draft.population);
  const populationYear = readNumber(draft.populationYear);
  if (!ar && !en) return fail('editor.needName');
  if (!normalize(ar || en)) return fail('editor.needLetters');
  if (!place) return fail('editor.needPlace');
  if (!country) return fail('editor.needCountry');
  if (population !== null && !(Number.isInteger(population) && population >= 0 && population <= 1e8)) return fail('editor.badPopulation');
  if (populationYear !== null && !(Number.isInteger(populationYear) && populationYear >= 1500 && populationYear <= 2200)) return fail('editor.badYear');
  const names = lines(draft.names);
  if (names.length > 300 || names.some((n) => n.length > 120)) return fail('editor.badNames');

  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  try {
    const others = await citiesOf(country);
    if (!base) {
      // Is it there already? (the same name within 25 km)
      const keys = new Set([ar, en, ...names].map((n) => normalize(n)).filter(Boolean));
      const all = [...others.map((o) => withEdit(o, edits.get(o.id)).city), ...addedIn([country]).map((r) => r.city)];
      const twin = all.find((c) => c.id !== edit?.id && kilometres(c, place) < 25 && c.names.some((n) => keys.has(normalize(n))));
      if (twin && !window.confirm(t('editor.twin', { name: nameOf(twin), place: placeLine(twin) }))) return;
    }
    const change = changeFromForm(base, {
      ar,
      en,
      names,
      population: population || null,
      populationYear: population ? populationYear : null,
      ...place,
      sub: draft.sub ? JSON.parse(draft.sub) : null,
      group: base ? null : groupAt(others, country, place),
      blurb: { ar: draft.blurbAr.trim(), en: draft.blurbEn.trim() },
      hidden: draft.hidden,
    });
    const id = base?.id || edit?.id || null;
    if (base && !Object.keys(change).length) {
      if (edit) { await removeCity(id); edits.delete(id); } // back to how it was
    } else {
      const saved = await saveCity(id, country, change);
      edits.set(saved.id, saved);
    }
    message = { text: t(id ? 'editor.saved' : 'editor.addedDone', { name: getLang() === 'ar' ? ar || en : en || ar }) };
    if (!id) { search = ar || en; if (scope !== 'world' && scope !== country && !(scope === 'all' && arab.has(country))) scope = country; listScroll = 0; } // show it in the list
    closeForm();
  } catch (err) {
    console.error(err);
    message = { text: err.code ? errorText(err) : t('loadFailed'), bad: true };
    drawMessage();
  } finally { button.disabled = false; }
}

/** Is the place in a territory ("San Juan, Puerto Rico")? As its nearest city is. */
function groupAt(cities, country, place) {
  const territories = countryOf(country)?.territories;
  if (!territories?.length) return null;
  const near = nearest(cities, place);
  return near && near.group !== country ? near.group : null;
}

function nearest(cities, place) {
  let best = null;
  let bestKm = 300;
  for (const c of cities) {
    const km = kilometres(c, place);
    if (km < bestKm) { bestKm = km; best = c; }
  }
  return best;
}

// ---------------------------------------------------------------- country and state

/** Every state (and territory) of a country, as [Arabic, English]. */
function statesOf(country) {
  if (!country) return [];
  const own = arab.has(country)
    ? Object.entries(subNames.arab).filter(([id]) => id.startsWith(`${country}-`)).map(([, pair]) => pair)
    : subNames.world[country] || [];
  const territories = (countryOf(country)?.territories || []).map(({ id }) => subNames.world.territories?.[id]).filter(Boolean);
  const unique = new Map([...own, ...territories].map((pair) => [JSON.stringify(pair), pair]));
  return [...unique.values()].sort((a, b) => a[getLang() === 'ar' ? 0 : 1].localeCompare(b[getLang() === 'ar' ? 0 : 1], getLang()));
}

function fillStates() {
  const { draft, base } = editing;
  const select = main.querySelector('form').elements.sub;
  const values = statesOf(base?.country || draft.country).map((pair) => JSON.stringify(pair));
  if (draft.sub && !values.includes(draft.sub)) values.unshift(draft.sub);
  select.innerHTML = `<option value="">—</option>${values.map((value) => {
    const [ar, en] = JSON.parse(value);
    return `<option value="${esc(value)}" ${value === draft.sub ? 'selected' : ''}>${esc(nameOf({ ar, en }))}</option>`;
  }).join('')}`;
}

let worldPromise = null;
const worldMap = () => (worldPromise ??= loadWorld('world/map.topo.json').catch((err) => { worldPromise = null; throw err; }));

/** The state at a position: from the subdivision map, else as the nearest city. */
async function stateAt(country, { lat, lon }) {
  const cities = await citiesOf(country);
  const near = nearest(cities, { lat, lon });
  const asCity = near?.subdivision ? JSON.stringify([near.subdivision.ar, near.subdivision.en]) : '';
  if (near && near.group !== country) return asCity; // a territory
  try {
    const { features } = await loadSubdivisions(country, { world: !arab.has(country) });
    const id = features.find((f) => pointInFeature([lon, lat], f))?.properties.id;
    const pair = arab.has(country) ? subNames.arab[id] : subNames.world[country]?.[Number(id?.match(/-u(\d+)$/)?.[1])];
    if (pair) return JSON.stringify(pair);
  } catch { /* a few tiny countries have no subdivisions */ }
  return asCity;
}

/** A new position: move the dot, and fill in the country and the state. */
async function setPlace({ lat, lon }) {
  const { elements } = main.querySelector('form');
  const round = (v) => String(Math.round(v * 1e4) / 1e4);
  elements.lat.value = round(lat);
  elements.lon.value = round(lon);
  const now = editing;
  const here = `${elements.lat.value} ${elements.lon.value}`;
  const current = () => editing === now && main.querySelector('form') && `${main.querySelector('form').elements.lat.value} ${main.querySelector('form').elements.lon.value}` === here;
  drawPoints();
  try {
    if (!now.base) {
      const country = (await worldMap()).features.find((f) => pointInFeature([lon, lat], f))?.properties.id;
      if (!current()) return;
      if (country && country !== elements.country.value) {
        main.querySelector('form').elements.country.value = country;
        drawMap();
      }
    }
    readDraft();
    const country = now.base?.country || now.draft.country;
    const sub = country ? await stateAt(country, { lat, lon }) : '';
    if (!current()) return;
    readDraft();
    now.draft.sub = sub;
    fillStates();
  } catch (err) { console.error(err); }
  checkPlace();
}

/** Say so when the position is not in the chosen country (allowed: coasts are drawn simply). */
async function checkPlace() {
  const now = editing;
  const form = main.querySelector('form');
  const place = readPlace();
  const country = now.base?.country || form.elements.country.value;
  const feature = country && (await worldMap()).features.find((f) => f.properties.id === country);
  const note = main.querySelector('[data-place]');
  if (editing !== now || !note) return;
  const outside = place && feature && !pointInFeature([place.lon, place.lat], feature);
  note.textContent = outside ? t('editor.outside', { country: nameOf(countryOf(country)) }) : '';
}

// ---------------------------------------------------------------- the small globe

let globeView = null; // { globe, cities, country }

async function drawMap() {
  const now = editing;
  const canvas = main.querySelector('.city-map');
  if (globeView?.canvas !== canvas) {
    const globe = new Globe(canvas);
    globe.evenLand = true;
    globeView = { globe, canvas, cities: [] };
    listenForClicks(globe, canvas);
    try { globe.setWorld(await worldMap()); } catch (err) { console.error(err); return; }
  }
  const view = globeView;
  const country = now.base?.country || main.querySelector('form')?.elements.country.value;
  if (!view || editing !== now) return;
  if (country && view.country !== country) {
    view.country = country;
    const [cities, subdivisions] = await Promise.all([
      citiesOf(country).catch(() => []),
      loadSubdivisions(country, { world: !arab.has(country) }).catch(() => null),
    ]);
    if (globeView !== view || view.country !== country) return;
    view.cities = cities;
    view.globe.clearSubdivisions();
    if (subdivisions) view.globe.addSubdivisions(country, subdivisions);
  }
  drawPoints();
  const place = readPlace();
  if (view.framed && (place || !country)) return; // don't move the globe under the player's hand
  view.framed = true;
  if (place) view.globe.flyTo([place.lon, place.lat], { zoom: 45, duration: 0 });
  else if (country) view.globe.flyTo((await worldMap()).features.find((f) => f.properties.id === country), { duration: 0 });
}

/** The country's cities in grey, and this one in amber. */
function drawPoints() {
  if (!globeView || !editing) return;
  const form = main.querySelector('form');
  const place = readPlace();
  const id = editing.base?.id || editing.edit?.id;
  const points = [...globeView.cities, ...addedIn([globeView.country]).map((r) => r.city)]
    .filter((c) => c.id !== id)
    .map((c) => ({ lon: c.lon, lat: c.lat, color: '#8f8f8f', radius: 2.5, label: '' }));
  if (place) {
    const name = getLang() === 'ar' ? form.elements.ar.value || form.elements.en.value : form.elements.en.value || form.elements.ar.value;
    points.push({ ...place, color: THEME.found, radius: 6, label: name.trim() });
  }
  globeView.globe.setPoints(points);
}

/** A click (not a drag) on the globe puts the city there. */
function listenForClicks(globe, canvas) {
  let start = null;
  canvas.addEventListener('pointerdown', (e) => { start = e.isPrimary ? { x: e.clientX, y: e.clientY, at: performance.now() } : null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 || performance.now() - start.at > 600) return;
    const box = canvas.getBoundingClientRect();
    const spot = globe.lonLatAt(e.clientX - box.left, e.clientY - box.top);
    if (spot) setPlace({ lon: spot[0], lat: spot[1] });
  });
}

// ---------------------------------------------------------------- start

function draw(element) {
  main = element;
  if (!isMaster) {
    main.innerHTML = `<h1>${esc(t('editor.title'))}</h1><p>${esc(t('errors.master-only'))}</p>
      <p><a class="btn" href="account.html">${esc(t('account.signIn'))}</a></p>`;
    return;
  }
  if (!subNames) {
    main.innerHTML = `<h1>${esc(t('editor.title'))}</h1><p class="form-message ${message ? 'bad' : ''}">${esc(message?.text || t('loading'))}</p>`;
    return;
  }
  if (editing) { readDraft(); drawForm(); } else drawSearch(); // (a language switch keeps what was typed)
}

const page = startPage('editor.title', draw);
if (isMaster) {
  try {
    const [list, stored, arabNames, worldNames, likely] = await Promise.all([loadStates(), fetchCityEdits('world'), loadSubdivisionNames(), loadWorldSubdivisionNames(), loadArabicSuggestions().catch(() => ({}))]);
    suggestions = likely;
    states = list;
    edits = new Map(stored.map((e) => [e.id, e]));
    subNames = { arab: arabNames, world: worldNames };
    page.redraw();
    runSearch();
  } catch (err) {
    console.error(err);
    message = { text: err.code ? errorText(err) : t('loadFailed'), bad: true };
    page.redraw();
  }
}
