// Who is making this request? (the "session" cookie)

import { openDatabase } from './db.js';
import { randomToken, sha256 } from './crypto.js';

const DAYS = 30;
const COOKIE = 'session';

const readCookie = (request) => (request.headers.get('Cookie') || '').split(/;\s*/)
  .find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || null;

// HttpOnly: page scripts cannot read it. Lax: other sites cannot use it to act for the user.
const cookie = (value, seconds, secure) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
const isSecure = (request) => new URL(request.url).protocol === 'https:';

/** The signed-in user's row, or null. */
export async function currentUser(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  const db = await openDatabase(env);
  if (!db) return null;
  const now = Date.now();
  return db.prepare('SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?')
    .bind(await sha256(token), now).first();
}

/** Start a session; returns the Set-Cookie header. */
export async function startSession(request, db, userId) {
  const token = randomToken();
  const now = Date.now();
  await db.batch([
    db.prepare('INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, ?)').bind(await sha256(token), userId, now, now + DAYS * 864e5),
    db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(now, userId),
    db.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
  ]);
  return cookie(token, DAYS * 86400, isSecure(request));
}

export const endCookie = (request) => cookie('', 0, isSecure(request));

/** May this user play the whole-world games? */
export const hasWorld = (user) => Boolean(user && (user.role === 'master' || user.world));
