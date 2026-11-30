// One play-through of a game: which answers exist, which are found, and what happens
// when the player types. It knows nothing about the screen; the UI listens to it.
//
//   const session = new GameSession({ entries, matcher, endless: false });
//   session.on('found', ({ entry }) => ...);   // a correct answer
//   session.on('reveal', ({ entries }) => ...); // "give up": the missing answers
//   session.on('found-many', ({ entries }) => ...); // several with one name (withNamesakes), largest first
//   session.on('restore', ({ entries }) => ...); // saved progress put back, oldest first
//   session.on('fill', ({ entries }) => ...);   // "/complete": all answers filled in at once
//   session.submit('الرياض', { final: true });  // Enter pressed

import { Matcher } from './matcher.js';

export class GameSession {
  /**
   * @param {object} o
   * @param {Array} o.entries        the answers (see entries.js)
   * @param {Array} [o.qualifiers]   for "city, country" input (see entries.js)
   * @param {boolean} [o.endless]    cities game: no total, no end, Enter required
   */
  constructor({ entries, qualifiers = [], endless = false }) {
    this.entries = entries;
    this.endless = endless;
    this.withNamesakes = false; // cities game: one answer finds every city of that name
    this.matcher = new Matcher(entries, { qualifiers });
    this.listeners = {};
    this.reset();
  }

  /** Start again: nothing found. */
  reset() {
    this.found = new Map();   // entry id -> { entry, revealed: boolean, order }
    this.order = 0;
    this.gaveUp = false;
    this.filled = false;      // true after fillAll(): these answers are not real progress
    this.#emit('reset', {});
  }

  on(event, fn) {
    (this.listeners[event] ||= []).push(fn);
    return this;
  }

  #emit(event, data) {
    for (const fn of this.listeners[event] || []) fn(data);
  }

  isFound = (entry) => this.found.has(entry.id);

  get count() {
    let n = 0;
    for (const f of this.found.values()) if (!f.revealed) n++;
    return n;
  }

  /** How many answers were found in each country: Map of country id -> number. */
  countByCountry() {
    const counts = new Map();
    for (const { entry, revealed } of this.found.values()) {
      if (!revealed) counts.set(entry.country, (counts.get(entry.country) || 0) + 1);
    }
    return counts;
  }

  get total() {
    return this.endless ? null : this.entries.length;
  }

  get complete() {
    return !this.endless && this.found.size === this.entries.length;
  }

  /**
   * The player typed (final = false) or pressed Enter (final = true).
   * While typing, a finite game accepts an answer as soon as it is complete and could
   * not still become a different answer (agreed rule); the cities game waits for Enter.
   * @returns {{ status: 'correct' | 'already' | 'wrong' | 'wait' | 'empty', entry? }}
   */
  submit(text, { final = false } = {}) {
    if (!text.trim()) return { status: 'empty' };
    if (this.gaveUp || this.complete) return { status: 'wait' };
    const result = this.matcher.match(text, this.isFound);

    if (result.status === 'new') {
      const acceptNow = final || (!this.endless && !this.matcher.couldBeLonger(text, this.isFound));
      if (!acceptNow) return { status: 'wait' };
      if (this.endless && this.withNamesakes) {
        const entries = this.matcher.all(text).filter((e) => !this.found.has(e.id));
        for (const entry of entries) this.found.set(entry.id, { entry, revealed: false, order: this.order++ });
        this.#emit('found-many', { entries });
        return { status: 'correct', entry: entries[0], count: entries.length };
      }
      this.found.set(result.entry.id, { entry: result.entry, revealed: false, order: this.order++ });
      this.#emit('found', { entry: result.entry });
      if (this.complete) this.#emit('complete', {});
      return { status: 'correct', entry: result.entry };
    }
    if (!final) return { status: 'wait' };
    if (result.status === 'already') return { status: 'already', entry: result.entry };
    return { status: 'wrong' };
  }

  /** Mark answers as found again (saved progress), e.g. after reloading the page. */
  restore(ids) {
    const byId = new Map(this.entries.map((e) => [e.id, e]));
    const restored = [];
    for (const id of ids) {
      const entry = byId.get(id);
      if (!entry || this.found.has(id)) continue;
      this.found.set(id, { entry, revealed: false, order: this.order++ });
      restored.push(entry);
    }
    if (restored.length) this.#emit('restore', { entries: restored });
  }

  /** The ids found so far, in the order they were found (for saving progress). */
  foundIds() {
    return [...this.found.values()].filter((f) => !f.revealed).sort((a, b) => a.order - b.order).map((f) => f.entry.id);
  }

  /**
   * The "/complete" command (see commands.js): every missing answer counts as found.
   * Sends one 'fill' event for all of them, because the cities game has thousands.
   */
  fillAll() {
    if (this.gaveUp || this.filled || this.complete) return;
    this.filled = true;
    const missing = this.entries.filter((e) => !this.found.has(e.id));
    for (const entry of missing) this.found.set(entry.id, { entry, revealed: false, order: this.order++ });
    this.#emit('fill', { entries: missing });
    if (this.complete) this.#emit('complete', {});
  }

  /** "Give up / show answers": everything not found is revealed. */
  giveUp() {
    if (this.endless || this.gaveUp) return;
    this.gaveUp = true;
    const missing = this.entries.filter((e) => !this.found.has(e.id));
    for (const entry of missing) this.found.set(entry.id, { entry, revealed: true, order: this.order++ });
    this.#emit('reveal', { entries: missing });
  }
}
