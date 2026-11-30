// Cleaning alternative names (aliases) before they become accepted answers.
// The rules themselves are in data/alias-rules.json.

import { readJSON } from './io.js';
import { normalize } from '../../src/game/normalize.js';

const rules = readJSON('data/alias-rules.json');
// Compared by the game's own normalized key, so 'المملكه' is caught like 'المملكة'.
const dropExact = new Set([...rules.dropExact.ar, ...rules.dropExact.en].map((s) => normalize(s)));
const dropPrefixes = [...rules.dropStartingWith.ar, ...rules.dropStartingWith.en].map((s) => s.toLowerCase());
const keepShort = new Set(rules.keepShort.list.map((s) => s.toLowerCase()));

/**
 * Clean one alias. Returns the cleaned text, or null to drop it.
 *   "بغداد (مدينة)"      -> "بغداد"        (explanations in brackets removed)
 *   "Amman, Jordan"      -> null           (the "city, country" form is handled by the game)
 *   "ISO 3166-1:BH", "bh", "🇲🇷", "Mint of Damascus" -> null
 */
export function cleanAlias(alias) {
  let s = String(alias ?? '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (!s) return null;
  if (/[,،]/.test(s)) return null;                    // "Amman, Jordan", "بيروت، لبنان"
  if (/\d/.test(s)) return null;                       // codes and dates
  if (!/[\p{L}]/u.test(s) || /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s)) return null; // emoji, flags
  const lower = s.toLowerCase();
  if (dropExact.has(normalize(s))) return null;
  if (dropPrefixes.some((p) => lower.startsWith(p))) return null;
  // Short Latin aliases are codes ("bh", "omn", "PSE"); short Arabic names are real ("مكة", "عمان")
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (/^\p{Script=Latin}+$/u.test(letters) && letters.length <= 3 && !keepShort.has(lower)) return null;
  return s;
}

/** Clean a list: unique, non-empty, and not equal to any of the display names. */
export function cleanAliasList(list, ...displayNames) {
  const out = new Set();
  for (const a of list || []) {
    const c = cleanAlias(a);
    if (c && !displayNames.includes(c)) out.add(c);
  }
  return [...out];
}
