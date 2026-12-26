import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from './field.js';

export function sha256Hex(input: string | Uint8Array): string {
  const data = typeof input === 'string' ? utf8ToBytes(input) : input;
  return bytesToHex(sha256(data));
}

export function sha256Bytes(input: string | Uint8Array): Uint8Array {
  const data = typeof input === 'string' ? utf8ToBytes(input) : input;
  return sha256(data);
}

/**
 * Computes email commitment hash used by EmailClaimEscrowContract:
 * sha256(normalized_email || ":" || salt)
 */
export function hashEmail(email: string, salt = 'envel-soroban-v1'): string {
  return sha256Hex(`${email.trim().toLowerCase()}:${salt}`);
}

export function hashEmailBytes(email: string, salt = 'envel-soroban-v1'): Uint8Array {
  return sha256Bytes(`${email.trim().toLowerCase()}:${salt}`);
}

export function generateClaimToken(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function hashClaimToken(token: string): Uint8Array {
  return sha256Bytes(`ENVEL_CLAIM_TOKEN:${token}`);
}

/**
 * Deterministic Soroban-style contract ID preview derived from workspace slug + salt.
 */
export function deriveDeterministicVaultId(slug: string, salt: string): string {
  const hash = sha256(utf8ToBytes(`SOROBAN_VAULT_V2:${slug}:${salt}`));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let out = 'C';
  for (let i = 0; i < 55; i++) {
    out += alphabet[hash[i % hash.length] % alphabet.length];
  }
  return out;
}

/**
 * Deterministic Stellar-style G-address preview for zero-wallet passkey accounts.
 */
export function deriveSmartWalletAddress(seed: string): string {
  const hash = sha256(utf8ToBytes(`SOROBAN_PASSKEY_WALLET_V1:${seed}`));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let out = 'G';
  for (let i = 0; i < 55; i++) {
    out += alphabet[hash[i % hash.length] % alphabet.length];
  }
  return out;
}
