// Picks Arabic names for Arab cities from the OpenStreetMap places that
// scripts/tools/osm-names-download.js saved. A name is SURE only if
//   1. the place's English (or French, or other Latin) name on OpenStreetMap matches the
//      name this site already has,
//   2. the consonants of the Arabic name fit the Latin name, and
//   3. no other place nearby fits just as well with a different Arabic name.
// Less certain ones become suggestions, which the master account sees in the city editor.
//
// Run with:  node scripts/tools/osm-names-match.js
// Output:    data/osm-arabic-names.json   { names, suggestions }  (city id -> Arabic name)
//            public/data/arabic-suggestions.json
//            reports/osm-arabic-names.md  to look over
// Entries for cities that were not looked up this time are kept.

import fs from 'node:fs';
import { cacheJSON, readJSON, writeJSON } from '../lib/io.js';

const isArabic = (s) => /\p{Script=Arabic}/u.test(s || '');
const banned = /israel|إسرائيل|اسرائيل/i;

/** A clean Arabic name, or null: "بلدة (قرية)" -> "بلدة"; mixed scripts, lists and codes are refused. */
export function cleanArabic(s) {
  const t = (s || '').normalize('NFC').replace(/[‎‏‪-‮]/g, '').replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').replace(/ـ/g, '').split(/[;؛/|]/)[0]
    .replace(/[ً-ْٰ]/g, '') // vowel marks
    // letters borrowed from Persian and for Moroccan/Tunisian sounds -> the Arabic keyboard's letters
    .replace(/ی/g, 'ي').replace(/ھ/g, 'ه').replace(/[کگڭݣ]/g, 'ك').replace(/پ/g, 'ب').replace(/چ/g, 'ج').replace(/ڤ/g, 'ف').replace(/ڨ/g, 'ق')
    // common spelling slips
    .replace(/(^|\s)ابو(?=\s|$)/g, '$1أبو').replace(/(^|\s)اولاد(?=\s)/g, '$1أولاد').replace(/(^|\s)بنى(?=\s)/g, '$1بني')
    .replace(/\s+/g, ' ').trim();
  return t && isArabic(t) && !/[\p{Script=Latin}\p{Script=Hebrew}\p{Script=Tifinagh}?,،]/u.test(t) && !banned.test(t) && t.length <= 60 ? t : null;
}

const WORDS = /\b(al|el|ad|adh|ar|as|ash|at|az|an|the|de|du|des|la|le|douar|ksar|city|town|village|qaryat|kafr)\b/g;
/** Latin letters only, without accents, articles and spaces. */
export const plain = (s) => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’‘`´ʿʾʻʼ]/g, '').replace(/[^a-z]+/g, ' ').replace(/\b(al|el|ad|adh|ar|as|ash|at|az|an|the) /g, '').replace(/ /g, '');
const loose = (s) => plain((s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(WORDS, ' '))
  .replace(/ou|oo/g, 'u').replace(/ee|ei|ai|ay|y/g, 'i').replace(/aa/g, 'a').replace(/e/g, 'a').replace(/o/g, 'u').replace(/dj/g, 'j').replace(/kh|q|c(?!h)/g, 'k').replace(/ch/g, 'sh').replace(/(.)\1+/g, '$1').replace(/[ah]$/, '');

function distance(a, b) { // Levenshtein
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const alike = (a, b) => (a && b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 0);
/** 0–1: how alike two Latin names are, also when they are romanized differently. */
export const latinScore = (a, b) => Math.max(alike(plain(a), plain(b)), loose(a).length > 2 ? alike(loose(a), loose(b)) - 0.03 : 0);

/** Consonants in broad classes, so "Ţurayf", "Turaif" and "طريف" all give "DRF". */
const CLASSES = { B: 'بپbpv', F: 'فڤf', M: 'مm', N: 'نn', L: 'لl', R: 'رr', S: 'سصشزsz', D: 'تطدضثذظdt', K: 'جخغقكگچkgjqcx' };
const classOf = new Map(Object.entries(CLASSES).flatMap(([c, letters]) => [...letters].map((l) => [l, c])));
const squash = (s) => [...s].map((l) => classOf.get(l) || '').join('').replace(/(.)\1+/g, '$1');
export const arabicBones = (s) => squash(s.replace(/[ً-ْٰ]/g, '').split(/\s+/).map((w) => w.replace(/^(و?ال|لل)(?=..)/, '')).join(''));
export const latinBones = (s) => {
  const t = (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’‘`´ʿʾʻʼ]/g, '').replace(/[^a-z]+/g, ' ')
    .replace(/\b(al|el|ad|adh|ar|as|ash|at|az|an|the) /g, '').replace(/ /g, '');
  return squash(t.replace(/tch|ch|sh/g, 's').replace(/dz/g, 'z').replace(/ph/g, 'f'));
};
const letters = (s) => Math.max(s.length, 1);
/** 0–1: do the consonants of an Arabic and a Latin name fit? */
export const bonesScore = (ar, latin) => {
  const [a, b] = [arabicBones(ar), latinBones(latin)];
  return a && b ? 1 - distance(a, b) / Math.max(letters(a), letters(b)) : 0;
};

const km = (a, b) => {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
const SETTLEMENTS = new Set(['city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood', 'isolated_dwelling', 'city_block', 'borough', 'municipality']);

/** Every nearby place with an Arabic name, best first. */
function candidates(city, places) {
  const ours = [city.en, ...(city.aliasesEn || [])].filter(Boolean);
  const list = [];
  for (const p of places) {
    const d = km(city, p);
    if (d > 6) continue;
    const ar = cleanArabic(p['name:ar']) || cleanArabic(p.name) || cleanArabic(p['alt_name:ar']);
    if (!ar) continue;
    const theirs = ['name:en', 'int_name', 'name:fr', 'name', 'alt_name:en', 'alt_name:fr', 'alt_name', 'official_name:en', 'old_name:en', 'loc_name'].flatMap((k) => (p[k] || '').split(';')).map((s) => s.trim()).filter((s) => s && !isArabic(s) && /\p{Script=Latin}/u.test(s));
    let latin = 0;
    let english = null;
    for (const t of theirs) for (const o of ours) { const s = latinScore(o, t); if (s > latin) { latin = s; english = t; } }
    const bones = Math.max(...ours.map((o) => bonesScore(ar, o)));
    const score = Math.max(latin, bones * 0.8) + bones * 0.4 - d * 0.04 + (SETTLEMENTS.has(p.place) ? 0 : -0.15);
    list.push({ ar, english: english || theirs[0] || null, latin, bones, d, place: p.place, score, p });
  }
  return list.sort((a, b) => b.score - a.score);
}

export function pick(city, places) {
  const list = candidates(city, places);
  const best = list[0];
  if (!best) return { kind: 'none' };
  const same = (x) => arabicBones(x.ar) === arabicBones(best.ar);
  const rival = list.find((x) => !same(x) && x.latin >= 0.85 && x.bones >= 0.7 && x.score > best.score - 0.12);
  const sure = best.latin >= 0.85 && best.bones >= 0.7 && !rival && (SETTLEMENTS.has(best.place) || best.d < 1.5);
  if (sure) return { kind: 'sure', ...best };
  if ((best.latin >= 0.65 && best.bones >= 0.5) || (best.bones >= 0.75 && arabicBones(best.ar).length > 2)) return { kind: 'maybe', ...best, rival };
  return { kind: 'none', ...best };
}

if (process.argv[1] === import.meta.filename) {
  const { done, places } = cacheJSON('osm_places.json');
  const cities = new Map(cacheJSON('cities.json').map((c) => [c.id, c]));
  const grid = new Map(); // 0.1° squares, to look only at places nearby
  for (const p of Object.values(places)) {
    const key = `${Math.floor(p.lat * 10)} ${Math.floor(p.lon * 10)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(p);
  }
  const near = (c) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grid.get(`${Math.floor(c.lat * 10) + i} ${Math.floor(c.lon * 10) + j}`) || []));
  const picks = done.filter((id) => cities.has(id)).map((id) => ({ id, city: cities.get(id), ...pick(cities.get(id), near(cities.get(id))) }));
  // One place can't be two cities: the closer name keeps it, the other becomes a suggestion
  const taken = new Map();
  for (const x of picks.filter((y) => y.kind === 'sure').sort((a, b) => b.score - a.score)) {
    if (taken.has(x.p)) x.kind = 'maybe'; else taken.set(x.p, x);
  }
  // Hand corrections
  const review = readJSON('data/osm-names-review.json');
  for (const x of picks) {
    if (review.fill[x.id]) Object.assign(x, { kind: 'sure', byHand: x.ar !== review.fill[x.id] || x.kind !== 'sure', ar: review.fill[x.id] });
    else if (review.suggest[x.id]) Object.assign(x, { kind: 'maybe', byHand: true, ar: review.suggest[x.id] });
    else if (review.reject.includes(x.id)) x.kind = 'none';
  }
  const FILE = 'data/osm-arabic-names.json';
  const old = fs.existsSync(FILE) ? readJSON(FILE) : { names: {}, suggestions: {} };
  const out = {
    _comment: 'Arabic names from OpenStreetMap (ODbL), made by scripts/tools/osm-names-match.js. names: used by the site; suggestions: only shown in the city editor.',
    names: { ...old.names }, suggestions: { ...old.suggestions },
  };
  for (const id of Object.keys(readJSON('data/city-rules.json').excludeCities)) { delete out.names[id]; delete out.suggestions[id]; }
  for (const x of picks) {
    delete out.names[x.id]; delete out.suggestions[x.id];
    if (x.kind === 'sure') out.names[x.id] = x.ar;
    if (x.kind === 'maybe') out.suggestions[x.id] = x.ar;
  }
  fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
  writeJSON('public/data/arabic-suggestions.json', out.suggestions);

  const count = (kind, cc) => picks.filter((x) => x.kind === kind && (!cc || x.city.country === cc)).length;
  const countries = [...new Set(picks.map((x) => x.city.country))].sort();
  const line = (x) => `| ${x.id} | ${x.city.en} | ${x.english || '—'} | ${x.ar || '—'}${x.byHand ? ' ✎' : ''} | ${x.place || ''} | ${x.ar ? x.d.toFixed(1) : ''} | ${x.ar ? `${x.latin.toFixed(2)} / ${x.bones.toFixed(2)}` : ''} |`;
  const table = (rows) => ['| id | Our English name | OpenStreetMap | Arabic | kind | km | Latin / consonants |', '|---|---|---|---|---|---|---|', ...rows.map(line), ''];
  fs.writeFileSync('reports/osm-arabic-names.md', [
    '# Arabic names from OpenStreetMap', '', 'Made by `scripts/tools/osm-names-match.js`. ✎ = corrected or chosen by hand (`data/osm-names-review.json`).', '',
    '| Country | filled in | suggested | nothing found |', '|---|---|---|---|',
    ...countries.map((c) => `| ${c} | ${count('sure', c)} | ${count('maybe', c)} | ${count('none', c)} |`),
    `| **all** | ${count('sure')} | ${count('maybe')} | ${count('none')} |`, '',
    ...countries.flatMap((c) => ['sure', 'maybe', 'none'].flatMap((kind) => {
      const rows = picks.filter((x) => x.kind === kind && x.city.country === c);
      return rows.length ? [`## ${c}: ${{ sure: 'filled in', maybe: 'suggested', none: 'nothing found (the nearest is shown)' }[kind]}`, '', ...table(rows)] : [];
    })),
  ].join('\n'));
  console.log(`sure ${count('sure')}, suggested ${count('maybe')}, none ${count('none')}`);
}
