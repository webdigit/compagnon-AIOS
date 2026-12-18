import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
// decision-format.mjs calcule une empreinte SHA-256 synchrone : WebCrypto est asynchrone, d'où @noble/hashes.
export function createHash(algorithm) {
  if (algorithm !== 'sha256') throw Error(`Hash non pris en charge : ${algorithm}`);
  const h = sha256.create();
  const api = {
    update(data) { h.update(typeof data === 'string' ? utf8ToBytes(data) : data); return api; },
    digest(encoding) { const bytes = h.digest(); if (encoding === 'hex') return bytesToHex(bytes); return bytes; }
  };
  return api;
}
export const randomUUID = () => globalThis.crypto.randomUUID();
export default { createHash, randomUUID };
