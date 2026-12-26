import {
  G,
  H,
  ZERO_POINT,
  hashToScalar,
  hexToPoint,
  hexToScalar,
  modN,
  pointAdd,
  pointSub,
  pointToHex,
  randomScalar,
  scalarMul,
  scalarToHex,
} from './field.js';
import { commitPedersen, commitPedersenPoint } from './pedersen.js';
import { ElGamalCiphertext, encryptElGamal } from './elgamal.js';

/**
 * Non-interactive Sigma Proof proving that:
 * - C = a*G + r_p*H (Pedersen commitment)
 * - (C1_r, C2_r) = (r1*G, a*G + r1*PK_r) (Recipient ElGamal)
 * - (C1_a, C2_a) = (r2*G, a*G + r2*PK_a) (Auditor ElGamal)
 * all bind to the EXACT same secret amount `a`.
 */
export interface CiphertextEqualityProof {
  scheme: 'ENVEL_SIGMA_EQ_P256_V1';
  tPedersenHex: string;
  tRecC1Hex: string;
  tRecC2Hex: string;
  tAudC1Hex: string;
  tAudC2Hex: string;
  zAHex: string;
  zRpHex: string;
  zR1Hex: string;
  zR2Hex: string;
}

/**
 * 1-out-of-2 Schnorr OR-Proof for a single bit commitment B = b*G + s*H with b in {0, 1}.
 */
export interface BitOrProof {
  bitCommitmentHex: string;
  e0Hex: string;
  e1Hex: string;
  z0Hex: string;
  z1Hex: string;
}

/**
 * Real bit-decomposition range proof proving 0 <= amount < 2^bitLength
 * and sum(2^i * B_i) == C (with blinding matching C).
 */
export interface RangeProof {
  scheme: 'ENVEL_BIT_RANGE_P256_V1';
  bitLength: number;
  bits: BitOrProof[];
  challengeHex: string;
}

export interface ConfidentialPayrollProofBundle {
  version: '1.0';
  curve: 'secp256r1';
  commitmentHex: string;
  recipientPubkeyHex: string;
  auditorPubkeyHex: string;
  recipientCiphertext: ElGamalCiphertext;
  auditorCiphertext: ElGamalCiphertext;
  equalityProof: CiphertextEqualityProof;
  rangeProof: RangeProof;
  proofHashHex: string;
  generatedAt: string;
}

export function proveCiphertextEquality(params: {
  amount: bigint;
  blinding: bigint;
  r1: bigint;
  r2: bigint;
  recipientPubkeyHex: string;
  auditorPubkeyHex: string;
  commitmentHex: string;
  recipientCiphertext: ElGamalCiphertext;
  auditorCiphertext: ElGamalCiphertext;
}): CiphertextEqualityProof {
  const pkR = hexToPoint(params.recipientPubkeyHex);
  const pkA = hexToPoint(params.auditorPubkeyHex);

  const wA = randomScalar();
  const wRp = randomScalar();
  const wR1 = randomScalar();
  const wR2 = randomScalar();

  const tP = pointAdd(scalarMul(G, wA), scalarMul(H, wRp));
  const tR1 = scalarMul(G, wR1);
  const tR2 = pointAdd(scalarMul(G, wA), scalarMul(pkR, wR1));
  const tA1 = scalarMul(G, wR2);
  const tA2 = pointAdd(scalarMul(G, wA), scalarMul(pkA, wR2));

  const tPedersenHex = pointToHex(tP);
  const tRecC1Hex = pointToHex(tR1);
  const tRecC2Hex = pointToHex(tR2);
  const tAudC1Hex = pointToHex(tA1);
  const tAudC2Hex = pointToHex(tA2);

  const e = hashToScalar(
    'ENVEL_SIGMA_EQ_P256_V1',
    params.commitmentHex,
    params.recipientPubkeyHex,
    params.auditorPubkeyHex,
    params.recipientCiphertext.c1Hex,
    params.recipientCiphertext.c2Hex,
    params.auditorCiphertext.c1Hex,
    params.auditorCiphertext.c2Hex,
    tPedersenHex,
    tRecC1Hex,
    tRecC2Hex,
    tAudC1Hex,
    tAudC2Hex
  );

  return {
    scheme: 'ENVEL_SIGMA_EQ_P256_V1',
    tPedersenHex,
    tRecC1Hex,
    tRecC2Hex,
    tAudC1Hex,
    tAudC2Hex,
    zAHex: scalarToHex(modN(wA + e * params.amount)),
    zRpHex: scalarToHex(modN(wRp + e * params.blinding)),
    zR1Hex: scalarToHex(modN(wR1 + e * params.r1)),
    zR2Hex: scalarToHex(modN(wR2 + e * params.r2)),
  };
}

export function verifyCiphertextEquality(params: {
  commitmentHex: string;
  recipientPubkeyHex: string;
  auditorPubkeyHex: string;
  recipientCiphertext: ElGamalCiphertext;
  auditorCiphertext: ElGamalCiphertext;
  proof: CiphertextEqualityProof;
}): boolean {
  try {
    const p = params.proof;
    const C = hexToPoint(params.commitmentHex);
    const pkR = hexToPoint(params.recipientPubkeyHex);
    const pkA = hexToPoint(params.auditorPubkeyHex);
    const rC1 = hexToPoint(params.recipientCiphertext.c1Hex);
    const rC2 = hexToPoint(params.recipientCiphertext.c2Hex);
    const aC1 = hexToPoint(params.auditorCiphertext.c1Hex);
    const aC2 = hexToPoint(params.auditorCiphertext.c2Hex);

    const e = hashToScalar(
      'ENVEL_SIGMA_EQ_P256_V1',
      params.commitmentHex,
      params.recipientPubkeyHex,
      params.auditorPubkeyHex,
      params.recipientCiphertext.c1Hex,
      params.recipientCiphertext.c2Hex,
      params.auditorCiphertext.c1Hex,
      params.auditorCiphertext.c2Hex,
      p.tPedersenHex,
      p.tRecC1Hex,
      p.tRecC2Hex,
      p.tAudC1Hex,
      p.tAudC2Hex
    );

    const zA = hexToScalar(p.zAHex);
    const zRp = hexToScalar(p.zRpHex);
    const zR1 = hexToScalar(p.zR1Hex);
    const zR2 = hexToScalar(p.zR2Hex);

    const checkP = pointAdd(scalarMul(G, zA), scalarMul(H, zRp)).equals(
      pointAdd(hexToPoint(p.tPedersenHex), scalarMul(C, e))
    );
    const checkR1 = scalarMul(G, zR1).equals(
      pointAdd(hexToPoint(p.tRecC1Hex), scalarMul(rC1, e))
    );
    const checkR2 = pointAdd(scalarMul(G, zA), scalarMul(pkR, zR1)).equals(
      pointAdd(hexToPoint(p.tRecC2Hex), scalarMul(rC2, e))
    );
    const checkA1 = scalarMul(G, zR2).equals(
      pointAdd(hexToPoint(p.tAudC1Hex), scalarMul(aC1, e))
    );
    const checkA2 = pointAdd(scalarMul(G, zA), scalarMul(pkA, zR2)).equals(
      pointAdd(hexToPoint(p.tAudC2Hex), scalarMul(aC2, e))
    );

    return checkP && checkR1 && checkR2 && checkA1 && checkA2;
  } catch {
    return false;
  }
}

/**
 * Proves 0 <= amount < 2^bitLength (default 32 bits => up to $42,949,672.95 in cents)
 * using real Pedersen bit commitments and 1-out-of-2 Schnorr OR-proofs.
 */
export function proveRange(amount: bigint, blinding: bigint, bitLength = 32): RangeProof {
  if (amount < 0n || amount >= 1n << BigInt(bitLength)) {
    throw new Error(`Amount ${amount} out of range [0, 2^${bitLength})`);
  }

  // Choose bit blindings s_0..s_{n-1} such that sum(2^i * s_i) == blinding (mod n)
  const bitBlindings: bigint[] = [];
  let weightedSum = 0n;
  for (let i = 0; i < bitLength - 1; i++) {
    const s = randomScalar();
    bitBlindings.push(s);
    weightedSum = modN(weightedSum + s * (1n << BigInt(i)));
  }
  const invLast = modPowInv(1n << BigInt(bitLength - 1));
  const sLast = modN((blinding - weightedSum) * invLast);
  bitBlindings.push(sLast);

  const bits: BitOrProof[] = [];
  const transcriptParts: string[] = ['ENVEL_BIT_RANGE_P256_V1', String(bitLength)];

  for (let i = 0; i < bitLength; i++) {
    const bit = (amount >> BigInt(i)) & 1n;
    const s = bitBlindings[i];
    const B = commitPedersenPoint(bit, s);
    const bHex = pointToHex(B);
    transcriptParts.push(bHex);

    const k = randomScalar();
    let e0: bigint;
    let e1: bigint;
    let z0: bigint;
    let z1: bigint;
    let A0Hex: string;
    let A1Hex: string;

    if (bit === 0n) {
      // Simulate branch 1: B - G = s*H
      e1 = randomScalar();
      z1 = randomScalar();
      const BMinusG = pointSub(B, G);
      const A1 = pointSub(scalarMul(H, z1), scalarMul(BMinusG, e1));
      const A0 = scalarMul(H, k);
      A0Hex = pointToHex(A0);
      A1Hex = pointToHex(A1);
      const e = hashToScalar('ENVEL_BIT_OR', String(i), bHex, A0Hex, A1Hex);
      e0 = modN(e - e1);
      z0 = modN(k + e0 * s);
    } else {
      // Simulate branch 0: B = s*H
      e0 = randomScalar();
      z0 = randomScalar();
      const A0 = pointSub(scalarMul(H, z0), scalarMul(B, e0));
      const A1 = scalarMul(H, k);
      A0Hex = pointToHex(A0);
      A1Hex = pointToHex(A1);
      const e = hashToScalar('ENVEL_BIT_OR', String(i), bHex, A0Hex, A1Hex);
      e1 = modN(e - e0);
      z1 = modN(k + e1 * s);
    }

    bits.push({
      bitCommitmentHex: bHex,
      e0Hex: scalarToHex(e0),
      e1Hex: scalarToHex(e1),
      z0Hex: scalarToHex(z0),
      z1Hex: scalarToHex(z1),
    });
  }

  const challengeHex = scalarToHex(hashToScalar(...transcriptParts));
  return {
    scheme: 'ENVEL_BIT_RANGE_P256_V1',
    bitLength,
    bits,
    challengeHex,
  };
}

export function verifyRange(commitmentHex: string, proof: RangeProof): boolean {
  try {
    if (proof.bits.length !== proof.bitLength) return false;

    let acc = ZERO_POINT;
    const transcriptParts: string[] = ['ENVEL_BIT_RANGE_P256_V1', String(proof.bitLength)];

    for (let i = 0; i < proof.bitLength; i++) {
      const bit = proof.bits[i];
      const B = hexToPoint(bit.bitCommitmentHex);
      transcriptParts.push(bit.bitCommitmentHex);

      // Sound 1-out-of-2 Schnorr OR-proof verification:
      // Branch 0 proves knowledge of s s.t. B = s*H (bit = 0)
      // Branch 1 proves knowledge of s s.t. B - G = s*H (bit = 1)
      const e0 = hexToScalar(bit.e0Hex);
      const e1 = hexToScalar(bit.e1Hex);
      const z0 = hexToScalar(bit.z0Hex);
      const z1 = hexToScalar(bit.z1Hex);

      const BMinusG = pointSub(B, G);
      const A0 = pointSub(scalarMul(H, z0), scalarMul(B, e0));
      const A1 = pointSub(scalarMul(H, z1), scalarMul(BMinusG, e1));

      const expectedE = hashToScalar(
        'ENVEL_BIT_OR',
        String(i),
        bit.bitCommitmentHex,
        pointToHex(A0),
        pointToHex(A1)
      );
      if (modN(e0 + e1) !== expectedE) {
        return false;
      }

      const weight = 1n << BigInt(i);
      acc = pointAdd(acc, scalarMul(B, weight));
    }

    const expectedChallenge = scalarToHex(hashToScalar(...transcriptParts));
    if (expectedChallenge !== proof.challengeHex) return false;

    return acc.equals(hexToPoint(commitmentHex));
  } catch {
    return false;
  }
}

// Helper: modular inverse mod CURVE_ORDER via Fermat's Little Theorem
import { CURVE_ORDER } from './field.js';
function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = modN(base);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}
function modPowInv(a: bigint): bigint {
  return modPow(a, CURVE_ORDER - 2n, CURVE_ORDER);
}

/**
 * Generates a complete confidential payroll item proof bundle inside browser / Web Worker.
 * Plaintext `amountCents` NEVER leaves this function output!
 */
export function generateConfidentialPayrollItem(params: {
  amountCents: bigint;
  recipientPubkeyHex: string;
  auditorPubkeyHex: string;
  bitLength?: number;
}): {
  bundle: ConfidentialPayrollProofBundle;
  blindingHex: string;
} {
  const pedersen = commitPedersen(params.amountCents);
  const blinding = hexToScalar(pedersen.blindingHex);

  const recEnc = encryptElGamal(params.recipientPubkeyHex, params.amountCents);
  const audEnc = encryptElGamal(params.auditorPubkeyHex, params.amountCents);

  const equalityProof = proveCiphertextEquality({
    amount: params.amountCents,
    blinding,
    r1: recEnc.randomness,
    r2: audEnc.randomness,
    recipientPubkeyHex: params.recipientPubkeyHex,
    auditorPubkeyHex: params.auditorPubkeyHex,
    commitmentHex: pedersen.commitmentHex,
    recipientCiphertext: recEnc.ciphertext,
    auditorCiphertext: audEnc.ciphertext,
  });

  const rangeProof = proveRange(params.amountCents, blinding, params.bitLength ?? 32);

  const proofHashHex = scalarToHex(
    hashToScalar(
      pedersen.commitmentHex,
      recEnc.ciphertext.c1Hex,
      recEnc.ciphertext.c2Hex,
      audEnc.ciphertext.c1Hex,
      audEnc.ciphertext.c2Hex,
      equalityProof.zAHex,
      rangeProof.challengeHex
    )
  );

  return {
    blindingHex: pedersen.blindingHex,
    bundle: {
      version: '1.0',
      curve: 'secp256r1',
      commitmentHex: pedersen.commitmentHex,
      recipientPubkeyHex: params.recipientPubkeyHex,
      auditorPubkeyHex: params.auditorPubkeyHex,
      recipientCiphertext: recEnc.ciphertext,
      auditorCiphertext: audEnc.ciphertext,
      equalityProof,
      rangeProof,
      proofHashHex,
      generatedAt: new Date().toISOString(),
    },
  };
}

export function verifyConfidentialPayrollItem(bundle: ConfidentialPayrollProofBundle): {
  valid: boolean;
  equalityValid: boolean;
  rangeValid: boolean;
} {
  const equalityValid = verifyCiphertextEquality({
    commitmentHex: bundle.commitmentHex,
    recipientPubkeyHex: bundle.recipientPubkeyHex,
    auditorPubkeyHex: bundle.auditorPubkeyHex,
    recipientCiphertext: bundle.recipientCiphertext,
    auditorCiphertext: bundle.auditorCiphertext,
    proof: bundle.equalityProof,
  });
  const rangeValid = verifyRange(bundle.commitmentHex, bundle.rangeProof);
  return {
    valid: equalityValid && rangeValid,
    equalityValid,
    rangeValid,
  };
}
