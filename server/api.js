// The account API: /api/...  (connected in functions/api/[[path]].js)
//
//   GET  me                      who is signed in
//   POST signup, signin, signout, password, delete-account
//   GET/POST progress            guessed cities
//   POST setup                   make the master account (needs the SETUP_CODE secret)
//   GET  city-edits              the master account's changes to cities (used by the games)
//   GET  admin/users, POST admin/access, admin/reset      master account only
//   POST admin/city, admin/city-remove                    master account only

import { openDatabase } from './db.js';
import { hashProof, isProof, keyedHash, newHash, randomToken, sameText } from './crypto.js';
import { currentUser, endCookie, hasWorld, startSession } from './session.js';
import { checkChange, listEdits, removeEdit, saveEdit } from './cities.js';
import { ARAB_COUNTRIES, isAddedId } from '../src/game/city-edits.js';
import { cleanName, isReserved, MASTER_NAME, nameKey, nameProblem } from '../src/account/names.js';

const MAX_BODY = 2_500_000;
const MAX_IDS = 240_000;
const HOUR = 3_600_000;

class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

const json = (data, { status = 200, headers = {} } = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});

const publicUser = (u) => u && {
  id: u.id, name: u.name, role: u.role, world: hasWorld(u), mustChange: Boolean(u.must_change), created: u.created,
};

async function readBody(request) {
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) throw new ApiError(403, 'origin');
  if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) throw new ApiError(415, 'type');
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) throw new ApiError(413, 'size');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ApiError(413, 'size');
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* below */ }
  throw new ApiError(400, 'body');
}

/** Stop guessing: at most `limit` tries per `window` for each key. */
async function limitAttempts(db, keys, limit, window) {
  const now = Date.now();
  for (const key of keys) {
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND at > ?').bind(key, now - window).first();
    if (n >= limit) throw new ApiError(429, 'too-many');
  }
  await db.batch([
    ...keys.map((key) => db.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(key, now)),
    db.prepare('DELETE FROM attempts WHERE at < ?').bind(now - 24 * HOUR),
  ]);
}

/** A key for this visitor (a keyed hash of the IP address, deleted after a day). */
async function visitorKey(request, db) {
  let row = await db.prepare("SELECT value FROM settings WHERE key = 'visitor-secret'").first();
  if (!row) {
    await db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('visitor-secret', ?)").bind(randomToken()).run();
    row = await db.prepare("SELECT value FROM settings WHERE key = 'visitor-secret'").first();
  }
  return keyedHash(row.value, request.headers.get('CF-Connecting-IP') || 'local');
}

const needProof = (proof) => { if (!isProof(proof)) throw new ApiError(400, 'password'); };

async function checkPassword(user, proof) {
  needProof(proof);
  // Unknown names take as long as wrong passwords
  const hash = await hashProof(proof, user?.salt || 'AAAAAAAAAAAAAAAAAAAAAA==');
  return Boolean(user) && sameText(hash, user.hash);
}

async function setPassword(db, userId, proof, mustChange) {
  const { salt, hash } = await newHash(proof);
  await db.prepare('UPDATE users SET salt = ?, hash = ?, must_change = ? WHERE id = ?').bind(salt, hash, mustChange ? 1 : 0, userId).run();
}

const SCOPE = /^(all|world|[A-Z]{2})$/;
const CITY_ID = /^c\d{1,9}$/;
const parseIds = (text) => (text ? text.split(',').map((n) => `c${n}`) : []);

const routes = {
  async 'GET me'({ user }) {
    return json({ user: publicUser(user) });
  },

  async 'POST signup'({ request, db, body }) {
    const name = cleanName(body.name);
    const problem = nameProblem(name);
    if (problem) throw new ApiError(400, `name-${problem}`);
    if (isReserved(name)) throw new ApiError(409, 'name-taken');
    needProof(body.proof);
    await limitAttempts(db, [`signup ${await visitorKey(request, db)}`], 5, HOUR);
    const { salt, hash } = await newHash(body.proof);
    const now = Date.now();
    // The database itself refuses a second account with the same name key
    const made = await db.prepare('INSERT INTO users (name, name_key, salt, hash, created, last_seen) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (name_key) DO NOTHING RETURNING *')
      .bind(name, nameKey(name), salt, hash, now, now).first();
    if (!made) throw new ApiError(409, 'name-taken');
    return json({ user: publicUser(made) }, { headers: { 'Set-Cookie': await startSession(request, db, made.id) } });
  },

  async 'POST signin'({ request, db, body }) {
    const key = nameKey(cleanName(body.name));
    needProof(body.proof);
    const visitor = await visitorKey(request, db);
    await limitAttempts(db, [`signin ${visitor} ${key}`], 10, HOUR / 4);
    await limitAttempts(db, [`signin ${visitor}`], 40, HOUR / 4);
    await limitAttempts(db, [`signin-name ${key}`], 300, HOUR);
    const user = await db.prepare('SELECT * FROM users WHERE name_key = ?').bind(key).first();
    if (!(await checkPassword(user, body.proof))) throw new ApiError(401, 'wrong');
    return json({ user: publicUser(user) }, { headers: { 'Set-Cookie': await startSession(request, db, user.id) } });
  },

  async 'POST signout'({ request, db, user }) {
    if (user) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.token_hash).run();
    return json({ user: null }, { headers: { 'Set-Cookie': endCookie(request) } });
  },

  async 'POST password'({ request, db, user, body }) {
    needUser(user);
    needProof(body.newProof);
    await limitAttempts(db, [`password ${user.id}`], 10, HOUR / 4);
    if (!(await checkPassword(user, body.proof))) throw new ApiError(401, 'wrong');
    await setPassword(db, user.id, body.newProof, false);
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run(); // other devices sign in again
    return json({ ok: true }, { headers: { 'Set-Cookie': await startSession(request, db, user.id) } });
  },

  async 'POST delete-account'({ request, db, user, body }) {
    needUser(user);
    if (user.role === 'master') throw new ApiError(403, 'master');
    await limitAttempts(db, [`password ${user.id}`], 10, HOUR / 4);
    if (!(await checkPassword(user, body.proof))) throw new ApiError(401, 'wrong');
    await db.batch(['sessions WHERE user_id', 'progress WHERE user_id', 'users WHERE id'].map((t) => db.prepare(`DELETE FROM ${t} = ?`).bind(user.id)));
    return json({ user: null }, { headers: { 'Set-Cookie': endCookie(request) } });
  },

  async 'GET progress'({ db, user, url }) {
    needUser(user);
    const scope = url.searchParams.get('scope') || '';
    if (!SCOPE.test(scope)) throw new ApiError(400, 'scope');
    const row = await db.prepare('SELECT ids, epoch FROM progress WHERE user_id = ? AND scope = ?').bind(user.id, scope).first();
    return json({ ids: parseIds(row?.ids), epoch: row?.epoch || 0 });
  },

  async 'POST progress'({ db, user, body }) {
    needUser(user);
    const { scope } = body;
    if (typeof scope !== 'string' || !SCOPE.test(scope)) throw new ApiError(400, 'scope');
    const row = await db.prepare('SELECT ids, epoch FROM progress WHERE user_id = ? AND scope = ?').bind(user.id, scope).first();
    let ids = parseIds(row?.ids);
    let epoch = row?.epoch || 0;
    if (body.clear === true) {
      ids = [];
      epoch++;
    } else {
      if (!Array.isArray(body.add) || body.add.length > MAX_IDS || !body.add.every((id) => typeof id === 'string' && /^c\d{1,9}$/.test(id))) throw new ApiError(400, 'ids');
      // Found before a "Restart" on another device: those answers were deleted on purpose
      if (body.epoch !== epoch) throw new ApiError(409, 'restarted');
      ids = [...new Set([...ids, ...body.add])];
      if (ids.length > MAX_IDS) throw new ApiError(400, 'ids');
    }
    await db.prepare('INSERT INTO progress (user_id, scope, ids, epoch, updated) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (user_id, scope) DO UPDATE SET ids = ?3, epoch = ?4, updated = ?5')
      .bind(user.id, scope, ids.map((id) => id.slice(1)).join(','), epoch, Date.now()).run();
    return json({ count: ids.length, epoch });
  },

  // Everyone may see the changes in Arab countries; the others belong to the locked world games
  async 'GET city-edits'({ db, user, url }) {
    const scope = url.searchParams.get('scope') || '';
    if (!SCOPE.test(scope)) throw new ApiError(400, 'scope');
    if (scope !== 'all' && !ARAB_COUNTRIES.includes(scope) && !hasWorld(user)) throw new ApiError(403, 'locked');
    return json({ edits: await listEdits(db, scope) });
  },

  // Make the master account, or give it a new password. Needs the secret SETUP_CODE that
  // the site's owner set in Cloudflare.
  async 'POST setup'({ request, db, env, body }) {
    const code = env.SETUP_CODE || '';
    if (!code) throw new ApiError(403, 'setup-off');
    if (code.length < 12) throw new ApiError(403, 'setup-short'); // too easy to guess: not accepted
    await limitAttempts(db, [`setup ${await visitorKey(request, db)}`], 5, HOUR);
    await limitAttempts(db, ['setup'], 20, HOUR);
    if (typeof body.code !== 'string' || !sameText(body.code, code)) throw new ApiError(401, 'wrong');
    needProof(body.proof);
    const { salt, hash } = await newHash(body.proof);
    const now = Date.now();
    const master = await db.prepare(`INSERT INTO users (name, name_key, salt, hash, role, world, world_by, created, last_seen) VALUES (?1, ?2, ?3, ?4, 'master', 1, 'master', ?5, ?5)
        ON CONFLICT (name_key) DO UPDATE SET salt = ?3, hash = ?4, role = 'master', world = 1, must_change = 0 RETURNING *`)
      .bind(MASTER_NAME, nameKey(MASTER_NAME), salt, hash, now).first();
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(master.id).run();
    return json({ user: publicUser(master) }, { headers: { 'Set-Cookie': await startSession(request, db, master.id) } });
  },

  async 'GET admin/users'({ db, user, url }) {
    needMaster(user);
    const search = nameKey(url.searchParams.get('search') || '').replace(/[%_\\]/g, '');
    const page = Math.max(0, Math.min(10000, Number(url.searchParams.get('page')) || 0));
    const only = url.searchParams.get('only') === 'world' ? 'AND (u.world = 1 OR u.role = \'master\')' : '';
    const like = `%${search}%`;
    const { n } = await db.prepare(`SELECT COUNT(*) AS n FROM users u WHERE u.name_key LIKE ? ${only}`).bind(like).first();
    const { results } = await db.prepare(`SELECT u.id, u.name, u.role, u.world, u.world_by, u.created, u.last_seen FROM users u
        WHERE u.name_key LIKE ? ${only} ORDER BY u.role = 'master' DESC, u.created DESC LIMIT 50 OFFSET ?`).bind(like, page * 50).all();
    return json({
      total: n,
      users: results.map((u) => ({ id: u.id, name: u.name, role: u.role, world: hasWorld(u), worldBy: u.world_by, created: u.created, lastSeen: u.last_seen })),
    });
  },

  async 'POST admin/access'({ db, user, body }) {
    needMaster(user);
    if (!Number.isInteger(body.id) || typeof body.world !== 'boolean') throw new ApiError(400, 'body');
    const done = await db.prepare("UPDATE users SET world = ?1, world_by = CASE WHEN ?1 = 1 THEN 'master' ELSE NULL END WHERE id = ?2 AND role != 'master' RETURNING id, world")
      .bind(body.world ? 1 : 0, body.id).first();
    if (!done) throw new ApiError(404, 'user');
    return json({ id: done.id, world: Boolean(done.world) });
  },

  // Change a city, or add one (id = null)
  async 'POST admin/city'({ db, user, body }) {
    needMaster(user);
    const id = body.id ?? null;
    if (id !== null && !(typeof id === 'string' && CITY_ID.test(id))) throw new ApiError(400, 'body');
    if (typeof body.country !== 'string' || !/^[A-Z]{2}$/.test(body.country)) throw new ApiError(400, 'city');
    const change = checkChange(body.change, { added: id === null || isAddedId(id) });
    if (!change) throw new ApiError(400, 'city');
    const edit = await saveEdit(db, { id, country: body.country, change });
    if (!edit) throw new ApiError(404, 'city-gone');
    return json({ edit });
  },

  // Undo every change to a city; an added city is deleted
  async 'POST admin/city-remove'({ db, user, body }) {
    needMaster(user);
    if (typeof body.id !== 'string' || !CITY_ID.test(body.id)) throw new ApiError(400, 'body');
    await removeEdit(db, body.id);
    return json({ ok: true });
  },

  // Give a player who forgot their password a temporary one (they are asked to change it)
  async 'POST admin/reset'({ db, user, body }) {
    needMaster(user);
    needProof(body.proof);
    const target = await db.prepare("SELECT id FROM users WHERE id = ? AND role != 'master'").bind(Number.isInteger(body.id) ? body.id : -1).first();
    if (!target) throw new ApiError(404, 'user');
    await setPassword(db, target.id, body.proof, true);
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target.id).run();
    return json({ ok: true });
  },
};

function needUser(user) { if (!user) throw new ApiError(401, 'signed-out'); }
function needMaster(user) { if (user?.role !== 'master') throw new ApiError(403, 'master-only'); }

export async function handleApi(request, env) {
  try {
    const url = new URL(request.url);
    const route = routes[`${request.method} ${url.pathname.replace(/^\/api\//, '').replace(/\/$/, '')}`];
    if (!route) throw new ApiError(404, 'not-found');
    const db = await openDatabase(env);
    if (!db) throw new ApiError(503, 'no-database');
    const body = request.method === 'POST' ? await readBody(request) : null;
    const user = await currentUser(request, env);
    return await route({ request, env, db, url, body, user });
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.code }, { status: err.status });
    console.error(err);
    return json({ error: 'server' }, { status: 500 });
  }
}
