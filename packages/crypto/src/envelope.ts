import { bytesToHex, hexToBytes, utf8ToBytes } from './field.js';

/**
 * Cross-platform AES-256-GCM KMS envelope encryption using WebCrypto API.
 * Format: 12-byte IV || ciphertext || 16-byte GCM auth tag.
 */
async function importAesKey(rawKeyBytes: Uint8Array): Promise<CryptoKey> {
  if (rawKeyBytes.length !== 32) {
    throw new Error(`AES-256-GCM key must be 32 bytes, got ${rawKeyBytes.length}`);
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    rawKeyBytes as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function generateDek(): Promise<Uint8Array> {
  const dek = new Uint8Array(32);
  globalThis.crypto.getRandomValues(dek);
  return dek;
}

export async function encryptAesGcm(keyBytes: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
  const key = await importAesKey(keyBytes);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const ctBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource
  );
  const ct = new Uint8Array(ctBuffer);
  const combined = new Uint8Array(12 + ct.length);
  combined.set(iv, 0);
  combined.set(ct, 12);
  return combined;
}

export async function decryptAesGcm(keyBytes: Uint8Array, payload: Uint8Array): Promise<Uint8Array> {
  if (payload.length < 28) {
    throw new Error('Encrypted payload too short');
  }
  const key = await importAesKey(keyBytes);
  const iv = payload.slice(0, 12);
  const ct = payload.slice(12);
  const ptBuffer = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ct as BufferSource
  );
  return new Uint8Array(ptBuffer);
}

export async function wrapDekWithMasterKey(masterKeyHex: string, dekBytes: Uint8Array): Promise<Uint8Array> {
  return encryptAesGcm(hexToBytes(masterKeyHex), dekBytes);
}

export async function unwrapDekWithMasterKey(masterKeyHex: string, wrappedDek: Uint8Array): Promise<Uint8Array> {
  return decryptAesGcm(hexToBytes(masterKeyHex), wrappedDek);
}

export async function encryptSalaryText(dekBytes: Uint8Array, amountUsdCents: string): Promise<Uint8Array> {
  return encryptAesGcm(dekBytes, utf8ToBytes(amountUsdCents));
}

export async function decryptSalaryText(dekBytes: Uint8Array, encrypted: Uint8Array): Promise<string> {
  const pt = await decryptAesGcm(dekBytes, encrypted);
  return new TextDecoder().decode(pt);
}

export { bytesToHex, hexToBytes };
