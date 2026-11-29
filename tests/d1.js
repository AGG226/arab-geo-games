// A stand-in for Cloudflare's D1 database, for the tests: the same calls on a real SQLite
// database in memory.

import { DatabaseSync } from 'node:sqlite';

export function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  const statement = (sql, values = []) => ({
    bind: (...v) => statement(sql, v),
    // D1 fills ?1, ?2... by number; node:sqlite wants them as named values
    args() { return /\?\d/.test(sql) ? [Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v]))] : values; },
    async first() { return sqlite.prepare(sql).get(...this.args()) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...this.args()) }; },
    async run() { sqlite.prepare(sql).run(...this.args()); return { success: true }; },
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(list) { for (const s of list) await s.run(); return []; },
    sqlite,
  };
}
