// Talking to the account server (server/api.js).
//
//   const account = await getAccount();   // { id, name, role, world, mustChange } or null
//   await signIn(name, password);         // throws an AccountError with a code

import { makeProof } from './proof.js';

export class AccountError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

/** One request to the API. Throws AccountError: the server's code, or 'offline'. */
export async function api(path, { method = 'GET', body, keepalive = false, timeout = 15000 } = {}) {
  let res;
  let data;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      credentials: 'same-origin',
      keepalive,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    data = await res.json();
  } catch {
    throw new AccountError('offline', 0); // no connection, or a host without the account server
  }
  if (!res.ok) throw new AccountError(data?.error || 'server', res.status);
  return data;
}

let current = null; // promise of the account, asked once per page

/** The signed-in account, or null (also when the server cannot be reached). */
export function getAccount() {
  current ??= api('me', { timeout: 6000 }).then((d) => d.user).catch(() => null);
  return current;
}

const remember = (user) => { current = Promise.resolve(user); return user; };

const post = (path, body) => api(path, { method: 'POST', body });

export async function signUp(name, password) {
  return remember((await post('signup', { name, proof: await makeProof(name, password) })).user);
}
export async function signIn(name, password) {
  return remember((await post('signin', { name, proof: await makeProof(name, password) })).user);
}
export async function signOut() {
  await post('signout', {});
  return remember(null);
}
export async function changePassword(name, oldPassword, newPassword) {
  await post('password', { proof: await makeProof(name, oldPassword), newProof: await makeProof(name, newPassword) });
}
export async function deleteAccount(name, password) {
  await post('delete-account', { proof: await makeProof(name, password) });
  return remember(null);
}
export async function setUpMaster(code, name, password) {
  return remember((await post('setup', { code, proof: await makeProof(name, password) })).user);
}

// Master account only
export const listUsers = ({ search = '', page = 0, only = '' }) => api(`admin/users?${new URLSearchParams({ search, page, only })}`);
export const setAccess = (id, world) => post('admin/access', { id, world });
export async function resetPassword(id, name, password) {
  return post('admin/reset', { id, proof: await makeProof(name, password) });
}
export const saveCity = async (id, country, change) => (await post('admin/city', { id, country, change })).edit;
export const removeCity = (id) => post('admin/city-remove', { id });
