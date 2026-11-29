// Passwords and sessions.
//
// The password itself never reaches the server. The browser turns it into a "proof" with
// many rounds of hashing (src/account/proof.js); the server stores only a salted hash of
// that proof. (The slow part is in the browser because a free server has little time.)

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const randomToken = (bytes = 32) => b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

export const isProof = (proof) => typeof proof === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(proof);

export async function hashProof(proof, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(proof), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 5000 }, key, 256));
}

export async function newHash(proof) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hashProof(proof, salt) };
}

/** Compare without giving away, by timing, how much matched. */
export function sameText(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export const sha256 = async (text) => b64(await crypto.subtle.digest('SHA-256', enc.encode(text)));

/** A keyed hash, for counting attempts per visitor without keeping their IP address. */
export async function keyedHash(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
