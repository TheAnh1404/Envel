import assert from 'node:assert/strict';
import test from 'node:test';
import {
  commitPedersen,
  verifyPedersen,
  sumCommitments,
  sumBlindings,
  generateElGamalKeypair,
  encryptElGamal,
  decryptElGamal,
  serializeCiphertext,
  deserializeCiphertext,
  generateConfidentialPayrollItem,
  verifyConfidentialPayrollItem,
  wrapDekWithMasterKey,
  unwrapDekWithMasterKey,
  generateDek,
  encryptSalaryText,
  decryptSalaryText,
  parsePayrollCsv,
  SAMPLE_PAYROLL_CSV,
} from './index.js';

test('Pedersen commitments and homomorphic sum', () => {
  const c1 = commitPedersen(640000n);
  const c2 = commitPedersen(580000n);
  assert.equal(verifyPedersen(c1.commitmentHex, 640000n, c1.blindingHex), true);
  assert.equal(verifyPedersen(c1.commitmentHex, 640001n, c1.blindingHex), false);

  const sumC = sumCommitments([c1.commitmentHex, c2.commitmentHex]);
  const sumR = sumBlindings([c1.blindingHex, c2.blindingHex]);
  assert.equal(verifyPedersen(sumC, 1220000n, sumR), true);
});

test('ElGamal encrypt/decrypt with BSGS and binary serialization', () => {
  const kp = generateElGamalKeypair();
  const amount = 850025n; // $8,500.25
  const { ciphertext } = encryptElGamal(kp.publicKeyHex, amount);
  const serialized = serializeCiphertext(ciphertext);
  assert.equal(serialized.length, 66);
  const decoded = deserializeCiphertext(serialized);
  const recovered = decryptElGamal(kp.privateKeyHex, decoded);
  assert.equal(recovered, amount);
});

test('Full confidential payroll item: Dual ElGamal + Equality ZK + 32-bit Range ZK', () => {
  const recKp = generateElGamalKeypair();
  const audKp = generateElGamalKeypair();
  const amount = 710050n; // $7,100.50

  const start = Date.now();
  const { bundle, blindingHex } = generateConfidentialPayrollItem({
    amountCents: amount,
    recipientPubkeyHex: recKp.publicKeyHex,
    auditorPubkeyHex: audKp.publicKeyHex,
  });
  const proveMs = Date.now() - start;

  const verifyStart = Date.now();
  const res = verifyConfidentialPayrollItem(bundle);
  const verifyMs = Date.now() - verifyStart;

  assert.equal(res.equalityValid, true);
  assert.equal(res.rangeValid, true);
  assert.equal(res.valid, true);
  assert.equal(verifyPedersen(bundle.commitmentHex, amount, blindingHex), true);

  // Recipient and Auditor both decrypt exact same amount
  assert.equal(decryptElGamal(recKp.privateKeyHex, bundle.recipientCiphertext, { hintAmount: amount }), amount);
  assert.equal(decryptElGamal(audKp.privateKeyHex, bundle.auditorCiphertext, { hintAmount: amount }), amount);

  // Tampering with ciphertext MUST break verification
  const tampered = { ...bundle, commitmentHex: commitPedersen(amount + 1n).commitmentHex };
  assert.equal(verifyConfidentialPayrollItem(tampered).valid, false);

  console.log(`ZK Prove: ${proveMs}ms | Verify: ${verifyMs}ms`);
});

test('KMS AES-256-GCM envelope encryption', async () => {
  const kek = '0123456789abcdef'.repeat(4);
  const dek = await generateDek();
  const wrapped = await wrapDekWithMasterKey(kek, dek);
  const unwrapped = await unwrapDekWithMasterKey(kek, wrapped);
  const enc = await encryptSalaryText(unwrapped, '950000');
  const dec = await decryptSalaryText(unwrapped, enc);
  assert.equal(dec, '950000');
});

test('CSV payroll parser', () => {
  const parsed = parsePayrollCsv(SAMPLE_PAYROLL_CSV);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 7);
  assert.equal(parsed.totalSplitBps, 10000);
});
