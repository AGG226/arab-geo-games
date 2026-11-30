// The database (Cloudflare D1). The tables are created the first time they are needed.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL, hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player',     -- 'player' or 'master'
    world INTEGER NOT NULL DEFAULT 0,        -- may play the whole-world games
    world_by TEXT,                           -- 'master' = given for free ('paid' later)
    must_change INTEGER NOT NULL DEFAULT 0,  -- has a temporary password
    created INTEGER NOT NULL, last_seen INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)',
  `CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER NOT NULL, scope TEXT NOT NULL, ids TEXT NOT NULL,
    epoch INTEGER NOT NULL DEFAULT 0,        -- goes up at every "Restart"
    updated INTEGER NOT NULL, PRIMARY KEY (user_id, scope))`,
  'CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS attempts_key ON attempts (key, at)',
  `CREATE TABLE IF NOT EXISTS city_edits (   -- the master account's changes to cities (cities.js)
    id TEXT PRIMARY KEY, added INTEGER NOT NULL, country TEXT NOT NULL,
    change TEXT NOT NULL, updated INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
];

const ready = new WeakMap(); // database -> promise, so this runs once per server start

export function openDatabase(env) {
  const db = env.DB;
  if (!db) return null; // no database connected: accounts are off and the world games stay locked
  if (!ready.has(db)) {
    ready.set(db, db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((err) => { ready.delete(db); throw err; }));
  }
  return ready.get(db).then(() => db);
}
