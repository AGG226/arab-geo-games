// Accounts: names, and the server (server/api.js) on a real SQLite database.
//   npm test

import { describe, it, expect, beforeEach } from 'vitest';
import { nameKey, nameProblem, cleanName, isReserved } from '../src/account/names.js';
import { makeProof } from '../src/account/proof.js';
import { handleApi } from '../server/api.js';
import { onRequest as worldData } from '../functions/data/world/[[path]].js';
import { fakeD1 } from './d1.js';

describe('account names', () => {
  it('treats look-alike spellings as the same name', () => {
    for (const other of ['areeb', 'AREEB', 'A_r.e-e b', ' Areeb ', 'Aréeb', 'Ａreeb']) expect(nameKey(cleanName(other)), other).toBe(nameKey('Areeb'));
    expect(nameKey('أحمد')).toBe(nameKey('احمد'));
    expect(nameKey('مُحَمَّد')).toBe(nameKey('محمد'));
    expect(nameKey('فاطمة')).toBe(nameKey('فاطمه'));
    expect(nameKey('سعد٧')).toBe(nameKey('سعد7'));
  });
  it('accepts ordinary names and refuses the rest', () => {
    for (const ok of ['Sara', 'سارة', 'ali 99', 'نور_الدين', 'José']) expect(nameProblem(ok), ok).toBe(null);
    for (const bad of ['', 'ab', '..._...', 'x'.repeat(21)]) expect(nameProblem(bad), bad).toBe('length');
    for (const bad of ['аrееb1', 'na<b>me', 'hi👋hello', 'ali​ali']) expect(nameProblem(bad), bad).toBe('letters'); // the first has Cyrillic letters
    expect(nameProblem('Aliعلي')).toBe('mixed');
    for (const r of ['Areeb', 'areeb', 'Admin', 'مدير']) expect(isReserved(r), r).toBe(true);
  });
});

const A = `${'A'.repeat(43)}=`;
const B = `${'B'.repeat(43)}=`;
const CODE = 'test-setup-code-1';

describe('account server', () => {
  let env;
  const browser = (ip = '1.1.1.1') => {
    let cookie = '';
    const call = async (method, path, body, headers = {}) => {
      const res = await handleApi(new Request(`https://site.test/api/${path}`, {
        method,
        headers: { ...(body && { 'Content-Type': 'application/json' }), Cookie: cookie, 'CF-Connecting-IP': ip, ...headers },
        body: body && JSON.stringify(body),
      }), env);
      const set = res.headers.get('Set-Cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, set, ...(await res.json()) };
    };
    return { get: (p) => call('GET', p), post: (p, b = {}, h) => call('POST', p, b, h), cookie: () => cookie };
  };
  const data = async (cookie, { method = 'GET', url = 'https://site.test/data/world/states.json?v=1' } = {}) =>
    worldData({ request: new Request(url, { method, headers: { Cookie: cookie } }), env });
  const master = async () => { const m = browser('9.9.9.9'); await m.post('setup', { code: CODE, proof: A }); return m; };

  beforeEach(() => {
    env = { DB: fakeD1(), SETUP_CODE: CODE, ASSETS: { fetch: async (r) => { env.asked = new URL(r.url).pathname; return new Response('secret data', { headers: { 'Content-Type': 'application/json' } }); } } };
  });

  it('signs up, stays signed in, signs out and in again', async () => {
    const b = browser();
    expect((await b.get('me')).user).toBe(null);
    const up = await b.post('signup', { name: 'Sara', proof: A });
    expect(up).toMatchObject({ status: 200, user: { name: 'Sara', role: 'player', world: false } });
    expect(up.set).toMatch(/HttpOnly/); expect(up.set).toMatch(/Secure/); expect(up.set).toMatch(/SameSite=Lax/);
    expect((await b.get('me')).user.name).toBe('Sara');
    const old = b.cookie();
    await b.post('signout');
    expect((await b.get('me')).user).toBe(null);
    expect((await data(old)).status).toBe(403); // the old cookie is dead on the server too
    expect((await b.post('signin', { name: 'sara', proof: B })).error).toBe('wrong');
    expect((await b.post('signin', { name: 'nobody', proof: B })).error).toBe('wrong');
    expect((await b.post('signin', { name: ' SARA ', proof: A })).user.name).toBe('Sara');
  });

  it('never allows two accounts with the same name', async () => {
    expect((await browser().post('signup', { name: 'أحمد', proof: A })).status).toBe(200);
    for (const name of ['أحمد', 'احمد', 'ا-ح-م-د']) expect((await browser('2.2.2.2').post('signup', { name, proof: B })).error, name).toBe('name-taken');
    const both = await Promise.all([browser('3.3.3.3'), browser('4.4.4.4')].map((b) => b.post('signup', { name: 'Same Name', proof: A })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await browser('5.5.5.5').post('signup', { name: 'Areeb', proof: A })).error).toBe('name-taken');
  });

  it('stores no password, proof or session token', async () => {
    const b = browser();
    await b.post('signup', { name: 'Sara', proof: A });
    const dump = JSON.stringify(['users', 'sessions', 'attempts'].map((t) => env.DB.sqlite.prepare(`SELECT * FROM ${t}`).all()));
    expect(dump).not.toContain(A);
    expect(dump).not.toContain(b.cookie().split('=')[1]);
    expect(dump).not.toContain('1.1.1.1');
  });

  it('refuses bad requests', async () => {
    const b = browser();
    expect((await b.post('signup', { name: 'Sara', proof: 'short' })).status).toBe(400);
    expect((await b.post('signup', { name: 'x', proof: A })).error).toBe('name-length');
    expect((await b.post('signup', { name: 'Sara', proof: A }, { Origin: 'https://evil.test' })).status).toBe(403);
    expect((await b.post('signup', { name: 'Sara', proof: A }, { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await b.get('nothing')).status).toBe(404);
    for (const path of ['progress?scope=all', 'admin/users']) expect([401, 403]).toContain((await b.get(path)).status);
  });

  it('limits guessing and mass sign-ups', async () => {
    await browser('7.7.7.7').post('signup', { name: 'Sara', proof: A });
    const b = browser();
    const tries = [];
    for (let i = 0; i < 12; i++) tries.push((await b.post('signin', { name: 'Sara', proof: B })).status);
    expect(tries.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(tries.slice(10)).toEqual([429, 429]);
    expect((await browser('7.7.7.7').post('signin', { name: 'Sara', proof: A })).status).toBe(200); // others are not locked out
    const c = browser('8.8.8.8');
    const made = [];
    for (let i = 0; i < 6; i++) made.push((await c.post('signup', { name: `player ${i}`, proof: A })).status);
    expect(made).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('saves guessed cities per account and scope, joined across devices', async () => {
    const phone = browser();
    await phone.post('signup', { name: 'Sara', proof: A });
    const mac = browser('2.2.2.2');
    await mac.post('signin', { name: 'Sara', proof: A });
    await phone.post('progress', { scope: 'all', epoch: 0, add: ['c1', 'c2'] });
    await mac.post('progress', { scope: 'all', epoch: 0, add: ['c2', 'c3'] });
    expect(await phone.get('progress?scope=all')).toMatchObject({ ids: ['c1', 'c2', 'c3'], epoch: 0 });
    expect((await phone.get('progress?scope=SA')).ids).toEqual([]);
    await phone.post('progress', { scope: 'all', clear: true });
    expect((await mac.post('progress', { scope: 'all', epoch: 0, add: ['c9'] })).error).toBe('restarted');
    expect(await mac.get('progress?scope=all')).toMatchObject({ ids: [], epoch: 1 });
    for (const bad of [{ scope: '../x', add: [] }, { scope: 'all', epoch: 1, add: ['x1'] }, { scope: 'all', epoch: 1, add: 'c1' }]) expect((await mac.post('progress', bad)).status).toBe(400);
    const other = browser('3.3.3.3');
    await other.post('signup', { name: 'Omar', proof: A });
    expect((await other.get('progress?scope=all')).ids).toEqual([]);
  });

  it('changes the password and signs other devices out', async () => {
    const b = browser();
    await b.post('signup', { name: 'Sara', proof: A });
    const other = browser('2.2.2.2');
    await other.post('signin', { name: 'Sara', proof: A });
    expect((await b.post('password', { proof: B, newProof: A })).error).toBe('wrong');
    expect((await b.post('password', { proof: A, newProof: B })).status).toBe(200);
    expect((await b.get('me')).user.name).toBe('Sara');
    expect((await other.get('me')).user).toBe(null);
    expect((await other.post('signin', { name: 'Sara', proof: B })).status).toBe(200);
  });

  it('deletes an account with everything in it', async () => {
    const b = browser();
    await b.post('signup', { name: 'Sara', proof: A });
    await b.post('progress', { scope: 'all', epoch: 0, add: ['c1'] });
    expect((await b.post('delete-account', { proof: B })).status).toBe(401);
    expect((await b.post('delete-account', { proof: A })).status).toBe(200);
    for (const t of ['users', 'sessions', 'progress']) expect(env.DB.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n).toBe(0);
  });

  it('makes the master account only with the setup code', async () => {
    const b = browser();
    expect((await b.post('setup', { code: 'wrong', proof: A })).error).toBe('wrong');
    expect((await b.post('setup', { code: CODE, proof: A })).user).toMatchObject({ name: 'Areeb', role: 'master', world: true });
    env.SETUP_CODE = undefined;
    expect((await browser('2.2.2.2').post('setup', { code: CODE, proof: B })).error).toBe('setup-off');
    env.SETUP_CODE = 'short';
    expect((await browser('4.4.4.4').post('setup', { code: 'short', proof: B })).error).toBe('setup-short');
    env.SETUP_CODE = '';
    expect((await browser('3.3.3.3').post('setup', { code: '', proof: B })).error).toBe('setup-off');
    expect((await browser('2.2.2.2').post('signin', { name: 'areeb', proof: A })).user.role).toBe('master');
    expect((await b.post('delete-account', { proof: A })).status).toBe(403);
  });

  it('lets the master, and nobody else, give and remove access', async () => {
    const m = await master();
    const sara = browser();
    const { user } = await sara.post('signup', { name: 'Sara', proof: A });
    expect((await data(sara.cookie())).status).toBe(403);
    for (const [path, body] of [['admin/access', { id: user.id, world: true }], ['admin/reset', { id: user.id, proof: B }]]) expect((await sara.post(path, body)).status, path).toBe(403);
    expect((await sara.get('admin/users')).status).toBe(403);

    expect(await m.post('admin/access', { id: user.id, world: true })).toMatchObject({ world: true });
    expect((await sara.get('me')).user.world).toBe(true);
    expect((await data(sara.cookie())).status).toBe(200);
    const list = await m.get('admin/users?search=SAR');
    expect(list).toMatchObject({ total: 1, users: [{ name: 'Sara', world: true, worldBy: 'master' }] });
    expect(JSON.stringify(list)).not.toMatch(/hash|salt/);
    expect((await m.get('admin/users?only=world')).total).toBe(2);
    await m.post('admin/access', { id: user.id, world: false });
    expect((await data(sara.cookie())).status).toBe(403);
    const self = (await m.get('me')).user.id;
    expect((await m.post('admin/access', { id: self, world: false })).status).toBe(404); // cannot lock the master out
  });

  it('lets the master give a temporary password', async () => {
    const m = await master();
    const sara = browser();
    const { user } = await sara.post('signup', { name: 'Sara', proof: A });
    await m.post('admin/reset', { id: user.id, proof: B });
    expect((await sara.get('me')).user).toBe(null);
    expect((await sara.post('signin', { name: 'Sara', proof: A })).status).toBe(401);
    expect((await sara.post('signin', { name: 'Sara', proof: B })).user.mustChange).toBe(true);
    await sara.post('password', { proof: B, newProof: A });
    expect((await sara.get('me')).user.mustChange).toBe(false);
  });

  it('keeps the world data locked without access, a session or a database', async () => {
    expect((await data('')).status).toBe(403);
    expect((await data('session=made-up')).status).toBe(403);
    for (const method of ['POST', 'PUT', 'OPTIONS']) expect((await data('', { method })).status).toBe(405);
    const m = await master();
    const ok = await data(m.cookie());
    expect(await ok.text()).toBe('secret data');
    expect(ok.headers.get('Cache-Control')).toMatch(/private/); // never in a shared cache
    expect(env.asked).not.toMatch(/data\/world/); // the files are not where the address says
    for (const path of ['..%2fx.json', 'cities/../../x.json', '%2e%2e/x.json', 'states.json%00', 'a/b/c.json', 'x.html', '']) {
      expect((await data(m.cookie(), { url: `https://site.test/data/world/${path}` })).status, path).not.toBe(200);
    }
    env.DB = undefined;
    expect((await data(m.cookie())).status).toBe(403);
    expect((await m.get('me')).error).toBe('no-database');
  });

  it('lets the master, and nobody else, change, add and delete cities', async () => {
    const m = await master();
    const sara = browser();
    await sara.post('signup', { name: 'Sara', proof: A });
    const town = { ar: 'بلدة', en: 'Town', population: 900, populationYear: null, lon: 45, lat: 24, sub: ['الرياض', 'Riyadh'], blurb: { ar: '', en: 'A town.' }, addNames: ['Tawn'] };
    for (const who of [browser('3.3.3.3'), sara]) {
      expect((await who.post('admin/city', { id: null, country: 'SA', change: town })).status).toBe(403);
      expect((await who.post('admin/city-remove', { id: 'c1' })).status).toBe(403);
    }
    expect((await m.post('admin/city', { id: 'c108410', country: 'SA', change: { population: 7 } })).edit).toMatchObject({ id: 'c108410', added: false });
    const first = (await m.post('admin/city', { id: null, country: 'SA', change: town })).edit;
    expect(first).toMatchObject({ id: 'c900000001', added: true, change: town });
    await m.post('admin/city-remove', { id: first.id });
    const second = (await m.post('admin/city', { id: null, country: 'SA', change: town })).edit;
    expect(second.id).toBe('c900000002'); // numbers are never used again
    expect((await m.post('admin/city', { id: first.id, country: 'SA', change: town })).error).toBe('city-gone');
    expect((await m.post('admin/city', { id: second.id, country: 'SA', change: { ...town, hidden: true } })).status).toBe(200);
    expect((await m.post('admin/city', { id: 'c2988507', country: 'FR', change: { en: 'Paname' } })).status).toBe(200);

    // Players see the Arab world's changes; the rest is only for accounts with access
    const player = browser('4.4.4.4');
    expect((await player.get('city-edits?scope=all')).edits.map((e) => e.id)).toEqual(['c108410', second.id]);
    expect((await player.get('city-edits?scope=EG')).edits).toEqual([]);
    for (const scope of ['world', 'FR']) expect((await player.get(`city-edits?scope=${scope}`)).status, scope).toBe(403);
    expect((await m.get('city-edits?scope=world')).edits.length).toBe(3);
    for (const scope of ['', 'x', "SA' OR 1=1"]) expect((await m.get(`city-edits?scope=${encodeURIComponent(scope)}`)).status).toBe(400);
  });

  it('refuses malformed city changes', async () => {
    const m = await master();
    const ok = { en: 'Town', lon: 45, lat: 24 };
    for (const change of [null, [], 'x', { ...ok, lat: 91 }, { ...ok, lon: '45' }, { en: 'Town' }, { lon: 1, lat: 1 }, { ...ok, en: ' ' }, { ...ok, population: -1 }, { ...ok, population: 1.5 },
      { ...ok, addNames: [''] }, { ...ok, addNames: [1] }, { ...ok, sub: ['x'] }, { ...ok, blurb: 'x' }, { ...ok, blurb: { ar: 'x' } }, { ...ok, other: 1 }, { ...ok, hidden: false }, { ...ok, en: 'x'.repeat(121) }]) {
      expect((await m.post('admin/city', { id: null, country: 'SA', change })).status, JSON.stringify(change)).toBe(400);
    }
    for (const bad of [{ id: 'x1' }, { id: 5 }, { country: 'S' }, { country: 7 }]) expect((await m.post('admin/city', { id: 'c1', country: 'SA', change: {}, ...bad })).status).toBe(400);
  });

  it('ends sessions after 30 days', async () => {
    const m = await master();
    env.DB.sqlite.prepare('UPDATE sessions SET expires = ?').run(Date.now() - 1);
    expect((await m.get('me')).user).toBe(null);
    expect((await data(m.cookie())).status).toBe(403);
  });
});

describe('password proofs', () => {
  it('depend on the name and the password, and are the same for spellings of one name', async () => {
    const [a, same, name, pass] = await Promise.all([makeProof('Sara', 'secret-1'), makeProof(' s-a-r-a', 'secret-1'), makeProof('Omar', 'secret-1'), makeProof('Sara', 'secret-2')]);
    expect(a).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    expect(same).toBe(a);
    expect(new Set([a, name, pass]).size).toBe(3);
  });
});
