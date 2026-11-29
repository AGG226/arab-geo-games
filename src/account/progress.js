// Where the cities game keeps the guessed cities.
//
//   const store = await openProgress(scope, account);
//   store.ids              the saved ids
//   store.save(ids)        call with all found ids after every answer
//   store.clear()          "Restart"
//
// Signed out: on this device only (localStorage). Signed in: in the account, with a copy on
// this device in case the connection drops. Cities found while signed out move into the
// account the next time this game is opened signed in.

import { api } from './account.js';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked */ } };
const remove = (key) => { try { localStorage.removeItem(key); } catch { /* blocked */ } };

export async function openProgress(scope, account, { wait = 2000 } = {}) {
  const deviceKey = `progress:cities:${scope}`; // (the same key as before there were accounts)
  if (!account) {
    return {
      get ids() { return read(deviceKey, []); },
      save: (ids) => write(deviceKey, ids),
      clear: () => remove(deviceKey),
    };
  }

  // ---- signed in
  const copyKey = `account:${account.id}:cities:${scope}`;
  let { ids: copy, epoch, pending, clearPending } = { ids: [], epoch: 0, pending: [], clearPending: false, ...read(copyKey, {}) };
  const keep = () => write(copyKey, { ids: copy, epoch, pending, clearPending });
  let fromDevice = read(deviceKey, []);

  let timer = null;
  let sending = null;
  async function send({ keepalive = false } = {}) {
    if (clearPending) {
      ({ epoch } = await api('progress', { method: 'POST', body: { scope, clear: true } }));
      clearPending = false;
      keep();
    }
    while (pending.length) {
      const batch = pending.slice(0, 20000);
      try {
        await api('progress', { method: 'POST', body: { scope, epoch, add: batch }, keepalive: keepalive && batch.length < 3000 });
      } catch (err) {
        if (err.code !== 'restarted') throw err;
        // Restarted on another device: continue from there with what was found here since
        ({ epoch } = await api(`progress?scope=${scope}`));
        continue;
      }
      const sent = new Set(batch);
      pending = pending.filter((id) => !sent.has(id));
      keep();
    }
  }
  const flush = (options) => {
    clearTimeout(timer);
    timer = null;
    sending = (sending || Promise.resolve()).then(() => send(options)).catch(() => { /* tried again at the next answer */ });
    return sending;
  };

  try {
    if (clearPending) await send();
    const server = await api(`progress?scope=${scope}`, { timeout: 8000 });
    if (server.epoch !== epoch) { // restarted elsewhere: forget this device's old copy
      epoch = server.epoch;
      pending = [];
    }
    const known = new Set(server.ids);
    pending = [...new Set([...pending, ...fromDevice])].filter((id) => !known.has(id));
    copy = [...server.ids, ...pending];
    keep();
    if (pending.length) {
      await flush();
      if (!pending.length) remove(deviceKey); // moved into the account
    } else remove(deviceKey);
  } catch {
    copy = [...new Set([...copy, ...fromDevice])]; // offline: this device's copy
    pending = [...new Set([...pending, ...fromDevice])];
    keep();
  }

  addEventListener('pagehide', () => { if (pending.length || clearPending) flush({ keepalive: true }); });

  return {
    get ids() { return copy; },
    save(ids) {
      const before = new Set(copy);
      pending.push(...ids.filter((id) => !before.has(id)));
      copy = ids;
      keep();
      timer ??= setTimeout(flush, wait);
    },
    clear() {
      copy = [];
      pending = [];
      clearPending = true;
      fromDevice = [];
      remove(deviceKey);
      keep();
      flush();
    },
    /** Send anything still waiting (used when signing out). */
    flush,
  };
}

/** Before signing out: send what is still waiting, and remove this account's copies from the device. */
export async function forgetDeviceCopies(account, { send = true } = {}) {
  const prefix = `account:${account.id}:cities:`;
  let keys = [];
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix)); } catch { /* blocked */ }
  for (const key of keys) {
    const { pending = [], clearPending = false } = read(key, {});
    if (send && (pending.length || clearPending)) await (await openProgress(key.slice(prefix.length), account)).flush();
    const after = read(key, {});
    if (!send || (!after.pending?.length && !after.clearPending)) remove(key); // anything unsent stays for next time
  }
}
