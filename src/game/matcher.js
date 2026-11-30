// Answer matching: which place (if any) does the typed text name?
//
//   const m = new Matcher(entries, { qualifiers });
//   m.match('طرابلس، لبنان', isFound)  ->  { status: 'new', entry }   (Tripoli in Lebanon)
//
// entries:    [{ id, names: [...], population, group }]
//             names = display names + aliases, in any language
//             group = what "city, <qualifier>" can narrow down by (the country id)
// qualifiers: [{ id, names: [...] }]  (for the cities game: the 22 countries)
//
// Rules (project spec, section 7):
//   - names are compared by their normalized key (see normalize.js), in either language
//   - several places with the same name: the one with the largest population that is
//     not yet found wins; "name, country" picks one in that country
//   - a place is never awarded twice

import { normalize, splitQualifier } from './normalize.js';

export class Matcher {
  constructor(entries, { qualifiers = [] } = {}) {
    this.entries = entries;
    this.index = new Map();          // key -> entries, largest population first
    this.qualifierIndex = new Map(); // key -> Set of group ids

    for (const entry of entries) {
      for (const key of keysFor(entry.names)) addTo(this.index, key, entry);
    }
    for (const list of this.index.values()) {
      if (list.length > 1) list.sort((a, b) => (b.population || 0) - (a.population || 0));
    }
    for (const q of qualifiers) {
      for (const key of keysFor(q.names)) {
        if (!this.qualifierIndex.has(key)) this.qualifierIndex.set(key, new Set());
        this.qualifierIndex.get(key).add(q.id);
      }
    }
  }

  /** All keys in order, for couldBeLonger(). Made when first needed (the world game has 400,000). */
  get sortedKeys() {
    this.keysInOrder ??= [...this.index.keys()].sort();
    return this.keysInOrder;
  }

  /**
   * Which place does the text name?
   * @param {string} text  what the player typed
   * @param {(entry) => boolean} isFound  has this place been found already?
   * @returns {{ status: 'new', entry } | { status: 'already', entry } | { status: 'none' }}
   */
  match(text, isFound = () => false) {
    const candidates = this.all(text);
    if (!candidates.length) return { status: 'none' };
    const fresh = candidates.find((e) => !isFound(e));
    return fresh ? { status: 'new', entry: fresh } : { status: 'already', entry: candidates[0] };
  }

  /** Every place the text could mean, largest population first ("Springfield" -> all of them). */
  all(text) {
    const { name, qualifier } = splitQualifier(text);
    const candidates = this.#lookup(name);
    if (qualifier === undefined) return candidates;
    const groups = this.#qualifierGroups(qualifier);
    return groups ? candidates.filter((e) => groups.has(e.group)) : [];
  }

  /**
   * Could the text still grow into a DIFFERENT answer that is not found yet?
   * (Used to decide when to accept while typing: "عمان" should not be accepted the
   * moment it is typed if "عمان الشمالية" is also a remaining answer.)
   */
  couldBeLonger(text, isFound = () => false) {
    const { name, qualifier } = splitQualifier(text);
    if (qualifier !== undefined) return false;
    const key = normalize(name);
    if (!key) return true;
    const exact = new Set(this.#lookup(name));
    // Binary search for the first key >= key, then walk all keys that start with it.
    let lo = 0;
    let hi = this.sortedKeys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.sortedKeys[mid] < key) lo = mid + 1; else hi = mid;
    }
    for (let i = lo; i < this.sortedKeys.length && this.sortedKeys[i].startsWith(key); i++) {
      if (this.sortedKeys[i] === key) continue;
      for (const e of this.index.get(this.sortedKeys[i])) {
        if (!exact.has(e) && !isFound(e)) return true;
      }
    }
    return false;
  }

  /** All entries whose names match (with or without generic words like "محافظة"). */
  #lookup(name) {
    const full = this.index.get(normalize(name)) || [];
    const short = this.index.get(normalize(name, { dropGenericWords: true })) || [];
    if (!short.length || short === full) return full;
    const merged = [...new Set([...full, ...short])];
    return merged.sort((a, b) => (b.population || 0) - (a.population || 0));
  }

  #qualifierGroups(text) {
    return this.qualifierIndex.get(normalize(text))
      || this.qualifierIndex.get(normalize(text, { dropGenericWords: true }))
      || null;
  }
}

/** The keys a list of names is found under: each name with and without generic words. */
function keysFor(names) {
  const keys = new Set();
  // "Akka (Acre)" is also found as "Akka" and as "Acre"
  const expanded = names.flatMap((n) => {
    const m = n && n.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    return m ? [n, m[1], m[2]] : [n];
  });
  for (const n of expanded) {
    if (!n) continue;
    const full = normalize(n);
    const short = normalize(n, { dropGenericWords: true });
    if (full) keys.add(full);
    if (short) keys.add(short);
  }
  return keys;
}

function addTo(map, key, entry) {
  if (!map.has(key)) map.set(key, []);
  const list = map.get(key);
  if (!list.includes(entry)) list.push(entry);
}
