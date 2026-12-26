import { p256 } from '@noble/curves/p256';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex as nobleBytesToHex, hexToBytes as nobleHexToBytes, utf8ToBytes } from '@noble/hashes/utils';

export const CURVE_ORDER = p256.CURVE.n;
export const G = p256.ProjectivePoint.BASE;
export type Point = typeof G;

export function bytesToHex(bytes: Uint8Array): string {
  return nobleBytesToHex(bytes);
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  return nobleHexToBytes(clean);
}

export { utf8ToBytes };

export function modN(x: bigint): bigint {
  const r = x % CURVE_ORDER;
  return r >= 0n ? r : r + CURVE_ORDER;
}

export function bytesToBigInt(bytes: Uint8Array): bigint {
  let result = 0n;
  for (let i = 0; i < bytes.length; i++) {
    result = (result << 8n) | BigInt(bytes[i]);
  }
  return result;
}

export function scalarToBytes(s: bigint): Uint8Array {
  const n = modN(s);
  const hex = n.toString(16).padStart(64, '0');
  return hexToBytes(hex);
}

export function scalarToHex(s: bigint): string {
  return modN(s).toString(16).padStart(64, '0');
}

export function hexToScalar(hex: string): bigint {
  return modN(bytesToBigInt(hexToBytes(hex)));
}

export function randomScalar(): bigint {
  const buf = new Uint8Array(32);
  globalThis.crypto.getRandomValues(buf);
  let s = modN(bytesToBigInt(buf));
  if (s === 0n) s = 1n;
  return s;
}

export function hashToScalar(...parts: (Uint8Array | string | bigint)[]): bigint {
  const h = sha256.create();
  for (const part of parts) {
    if (typeof part === 'string') {
      h.update(utf8ToBytes(part));
    } else if (typeof part === 'bigint') {
      h.update(scalarToBytes(part));
    } else {
      h.update(part);
    }
    h.update(new Uint8Array([0x7c])); // domain delimiter '|'
  }
  const digest = h.digest();
  const s = modN(bytesToBigInt(digest));
  return s === 0n ? 1n : s;
}

export function pointToHex(p: Point): string {
  if (p.equals(p256.ProjectivePoint.ZERO)) {
    return '00'.repeat(33);
  }
  return bytesToHex(p.toRawBytes(true));
}

export function hexToPoint(hex: string): Point {
  if (hex === '00'.repeat(33)) {
    return p256.ProjectivePoint.ZERO;
  }
  return p256.ProjectivePoint.fromHex(hex);
}

export function scalarMul(p: Point, s: bigint): Point {
  const k = modN(s);
  if (k === 0n) return p256.ProjectivePoint.ZERO;
  return p.multiply(k);
}

export function pointAdd(a: Point, b: Point): Point {
  return a.add(b);
}

export function pointSub(a: Point, b: Point): Point {
  return a.add(b.negate());
}

/**
 * Nothing-up-my-sleeve second generator H for Pedersen commitments on secp256r1.
 * Derived deterministically via try-and-increment hashing so log_G(H) is unknown.
 */
function deriveGeneratorH(): Point {
  let counter = 0;
  while (counter < 1000) {
    const candidate = sha256(utf8ToBytes(`ENVEL_SOROBAN_PEDERSEN_H_V1:${counter}`));
    const compressed = new Uint8Array(33);
    compressed[0] = 0x02;
    compressed.set(candidate, 1);
    try {
      const pt = p256.ProjectivePoint.fromHex(compressed);
      if (!pt.equals(p256.ProjectivePoint.ZERO) && !pt.equals(G)) {
        return pt;
      }
    } catch {
      // not on curve, increment counter
    }
    counter++;
  }
  throw new Error('Failed to derive generator H');
}

export const H: Point = deriveGeneratorH();
export const ZERO_POINT: Point = p256.ProjectivePoint.ZERO;
