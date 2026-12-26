import {
  G,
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

export interface ElGamalKeypair {
  publicKeyHex: string;
  privateKeyHex: string;
}

export interface ElGamalCiphertext {
  c1Hex: string; // r * G
  c2Hex: string; // amount * G + r * PK
}

export interface DualElGamalCiphertext {
  recipient: ElGamalCiphertext;
  auditor: ElGamalCiphertext;
}

export function generateElGamalKeypair(): ElGamalKeypair {
  const sk = randomScalar();
  const pk = scalarMul(G, sk);
  return {
    privateKeyHex: scalarToHex(sk),
    publicKeyHex: pointToHex(pk),
  };
}

export function deriveElGamalKeypairFromSeed(seed: Uint8Array | string, domain = 'ENVEL_ELGAMAL_V1'): ElGamalKeypair {
  const sk = hashToScalar(domain, seed);
  const pk = scalarMul(G, sk);
  return {
    privateKeyHex: scalarToHex(sk),
    publicKeyHex: pointToHex(pk),
  };
}

export function getPublicKeyFromPrivate(privateKeyHex: string): string {
  return pointToHex(scalarMul(G, hexToScalar(privateKeyHex)));
}

/**
 * Exponential ElGamal encryption over secp256r1:
 * C1 = r * G, C2 = amount * G + r * PK
 */
export function encryptElGamal(
  publicKeyHex: string,
  amount: bigint,
  randomness?: bigint
): { ciphertext: ElGamalCiphertext; randomness: bigint } {
  const r = randomness !== undefined ? modN(randomness) : randomScalar();
  const pk = hexToPoint(publicKeyHex);
  const c1 = scalarMul(G, r);
  const msgPoint = amount === 0n ? ZERO_POINT : scalarMul(G, amount);
  const c2 = pointAdd(msgPoint, scalarMul(pk, r));
  return {
    ciphertext: {
      c1Hex: pointToHex(c1),
      c2Hex: pointToHex(c2),
    },
    randomness: r,
  };
}

export function addElGamalCiphertexts(a: ElGamalCiphertext, b: ElGamalCiphertext): ElGamalCiphertext {
  return {
    c1Hex: pointToHex(pointAdd(hexToPoint(a.c1Hex), hexToPoint(b.c1Hex))),
    c2Hex: pointToHex(pointAdd(hexToPoint(a.c2Hex), hexToPoint(b.c2Hex))),
  };
}

// Lazy BSGS baby-step cache (step = 1024 points -> handles up to 50M cents = $500k smoothly)
let babyTable: Map<string, bigint> | null = null;
let babyStepSize = 1024n;
let giantStepPoint = ZERO_POINT;

function ensureBabyTable() {
  if (babyTable) return;
  const table = new Map<string, bigint>();
  let cur = ZERO_POINT;
  for (let i = 0n; i < babyStepSize; i++) {
    table.set(pointToHex(cur), i);
    cur = pointAdd(cur, G);
  }
  giantStepPoint = cur.negate(); // -m * G
  babyTable = table;
}

/**
 * Decrypts exponential ElGamal ciphertext using secret key and BSGS discrete log.
 * Pass optional hintAmount for instant O(1) verification.
 */
export function decryptElGamal(
  privateKeyHex: string,
  ciphertext: ElGamalCiphertext,
  options?: { maxAmount?: bigint; hintAmount?: bigint }
): bigint | null {
  const sk = hexToScalar(privateKeyHex);
  const c1 = hexToPoint(ciphertext.c1Hex);
  const c2 = hexToPoint(ciphertext.c2Hex);
  const msgPoint = pointSub(c2, scalarMul(c1, sk));

  if (msgPoint.equals(ZERO_POINT)) return 0n;

  if (options?.hintAmount !== undefined && options.hintAmount >= 0n) {
    if (scalarMul(G, options.hintAmount).equals(msgPoint)) {
      return options.hintAmount;
    }
  }

  ensureBabyTable();
  const maxAmount = options?.maxAmount ?? 50_000_000n; // $500,000.00 in cents
  const maxGiants = maxAmount / babyStepSize + 1n;

  let gamma = msgPoint;
  for (let j = 0n; j <= maxGiants; j++) {
    const key = pointToHex(gamma);
    const hit = babyTable!.get(key);
    if (hit !== undefined) {
      const value = j * babyStepSize + hit;
      if (value <= maxAmount) return value;
      return null;
    }
    gamma = pointAdd(gamma, giantStepPoint);
  }
  return null;
}

/**
 * Encodes/decodes ElGamal ciphertext to compact 66-byte Uint8Array for DB bytea storage.
 */
export function serializeCiphertext(ct: ElGamalCiphertext): Uint8Array {
  const out = new Uint8Array(66);
  const c1 = ct.c1Hex;
  const c2 = ct.c2Hex;
  for (let i = 0; i < 33; i++) {
    out[i] = parseInt(c1.slice(i * 2, i * 2 + 2), 16);
    out[33 + i] = parseInt(c2.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function deserializeCiphertext(bytes: Uint8Array): ElGamalCiphertext {
  if (bytes.length !== 66) {
    throw new Error(`Invalid ciphertext length: expected 66 bytes, got ${bytes.length}`);
  }
  const toHex = (arr: Uint8Array) =>
    Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  return {
    c1Hex: toHex(bytes.slice(0, 33)),
    c2Hex: toHex(bytes.slice(33, 66)),
  };
}
