// Turning a password into a "proof" in the browser, so the password itself is never sent.
// The proof depends on the account name, and making it is deliberately slow, so someone
// who stole the database could not quickly try out many passwords.

import { cleanName, nameKey } from './names.js';

const ROUNDS = 310_000;

export async function makeProof(name, password) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: ROUNDS, salt: enc.encode(`arab-geo-games account 1 ${nameKey(cleanName(name))}`),
  }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

export const MIN_PASSWORD = 8;
