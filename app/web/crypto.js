// Encryption for sync. The server only ever gets what seal() returns.
const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const random = n => crypto.getRandomValues(new Uint8Array(n));
const aes = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, use);

/** `name` is part of the check, so the server cannot swap one page for another. */
export async function seal(key, bytes, name) {
  const iv = random(12), out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, key, bytes));
  const all = new Uint8Array(12 + out.length);
  all.set(iv); all.set(out, 12);
  return all;
}
export const open = async (key, all, name) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: enc.encode(name) }, key, all.subarray(12)));
export const sealJson = async (key, value, name) => b64(await seal(key, enc.encode(JSON.stringify(value)), name));
export const openJson = async (key, text, name) => JSON.parse(dec.decode(await open(key, unb64(text), name)));

async function lockKey(secret, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  return aes(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, 256), ['encrypt', 'decrypt']);
}
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0 O 1 I, so it can be copied by hand
export const tidyRecovery = s => s.toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, '');
/** What the server checks at sign-in instead of the password. Its salt is not the vault's, so it opens nothing. */
export async function loginProof(email, password) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`notti-login:${email.toLowerCase()}`), iterations: 600000 }, base, 256)));
}
/** The same data key, locked with a new password. The recovery key stays as it was. */
export async function relock(row, recovery, password) {
  const salt = unb64(row.salt), raw = await open(await lockKey(tidyRecovery(recovery), salt), unb64(row.by_recovery), 'recovery');
  return b64(await seal(await lockKey(password, salt), raw, 'password'));
}
/** A new random data key, locked twice: with the password and with a recovery key. */
export async function newVault(password) {
  const raw = random(32), salt = random(16), recovery = [...random(24)].map(x => LETTERS[x % 32]).join('');
  const row = {
    salt: b64(salt),
    by_password: b64(await seal(await lockKey(password, salt), raw, 'password')),
    by_recovery: b64(await seal(await lockKey(recovery, salt), raw, 'recovery')),
  };
  return { row, recovery: recovery.match(/.{4}/g).join('-'), key: await aes(raw, ['encrypt', 'decrypt']) };
}
/** Throws when the password or recovery key is wrong. */
export async function openVault(row, secret, recovery = false) {
  const lock = await lockKey(recovery ? tidyRecovery(secret) : secret, unb64(row.salt));
  return aes(await open(lock, unb64(recovery ? row.by_recovery : row.by_password), recovery ? 'recovery' : 'password'), ['encrypt', 'decrypt']);
}
