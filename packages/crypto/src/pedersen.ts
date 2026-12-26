import { G, H, Point, hexToPoint, hexToScalar, modN, pointAdd, pointToHex, randomScalar, scalarMul, scalarToHex } from './field.js';

export interface PedersenCommitment {
  commitmentHex: string;
  blindingHex: string;
  amount: bigint;
}

/**
 * Computes C = amount * G + blinding * H on secp256r1.
 */
export function commitPedersen(amount: bigint, blinding?: bigint): PedersenCommitment {
  const r = blinding !== undefined ? modN(blinding) : randomScalar();
  const aTerm = amount === 0n ? scalarMul(G, 0n) : scalarMul(G, amount);
  const rTerm = scalarMul(H, r);
  const c = pointAdd(aTerm, rTerm);
  return {
    commitmentHex: pointToHex(c),
    blindingHex: scalarToHex(r),
    amount,
  };
}

export function commitPedersenPoint(amount: bigint, blinding: bigint): Point {
  const aTerm = amount === 0n ? scalarMul(G, 0n) : scalarMul(G, amount);
  const rTerm = scalarMul(H, blinding);
  return pointAdd(aTerm, rTerm);
}

export function verifyPedersen(commitmentHex: string, amount: bigint, blindingHex: string): boolean {
  try {
    const expected = commitPedersenPoint(amount, hexToScalar(blindingHex));
    const actual = hexToPoint(commitmentHex);
    return expected.equals(actual);
  } catch {
    return false;
  }
}

/**
 * Homomorphically sums Pedersen commitments: C_sum = sum(C_i).
 */
export function sumCommitments(commitmentHexList: string[]): string {
  if (commitmentHexList.length === 0) {
    return pointToHex(scalarMul(G, 0n));
  }
  let acc = hexToPoint(commitmentHexList[0]);
  for (let i = 1; i < commitmentHexList.length; i++) {
    acc = pointAdd(acc, hexToPoint(commitmentHexList[i]));
  }
  return pointToHex(acc);
}

export function sumBlindings(blindingHexList: string[]): string {
  let acc = 0n;
  for (const b of blindingHexList) {
    acc = modN(acc + hexToScalar(b));
  }
  return scalarToHex(acc);
}
