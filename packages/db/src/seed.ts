import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  deriveElGamalKeypairFromSeed,
  deriveDeterministicVaultId,
  deriveSmartWalletAddress,
  encryptSalaryText,
  generateClaimToken,
  generateConfidentialPayrollItem,
  generateDek,
  hashClaimToken,
  hashEmailBytes,
  hexToBytes,
  serializeCiphertext,
  sha256Hex,
  sumCommitments,
  wrapDekWithMasterKey,
} from '@envel/crypto';
import { getPool, closePool } from './index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../../../.env') });

const MASTER_KEY = process.env.KMS_MASTER_KEY || '0'.repeat(64);

const DEMO_MEMBERS = [
  { email: 'linh.nguyen@envel.io', name: 'Linh Nguyen', role: 'OWNER', dept: 'Executive', salaryCents: 950000n, splitBps: 3000, status: 'ACTIVE' },
  { email: 'minh.tran@envel.io', name: 'Minh Tran', role: 'APPROVER', dept: 'Engineering', salaryCents: 820000n, splitBps: 2000, status: 'ACTIVE' },
  { email: 'anh.pham@envel.io', name: 'Anh Pham', role: 'EMPLOYEE', dept: 'Engineering', salaryCents: 640000n, splitBps: 1500, status: 'INVITED' },
  { email: 'sofia.chen@envel.io', name: 'Sofia Chen', role: 'EMPLOYEE', dept: 'Product Design', salaryCents: 580000n, splitBps: 1500, status: 'ACTIVE' },
  { email: 'david.kim@envel.io', name: 'David Kim', role: 'EMPLOYEE', dept: 'Security & ZK', salaryCents: 710000n, splitBps: 1000, status: 'ACTIVE' },
  { email: 'maria.silva@envel.io', name: 'Maria Silva', role: 'EMPLOYEE', dept: 'Growth', salaryCents: 495000n, splitBps: 1000, status: 'ACTIVE' },
  { email: 'hoang.le@envel.io', name: 'Hoang Le', role: 'ACCOUNTANT', dept: 'Finance & Audit', salaryCents: 420000n, splitBps: 0, status: 'ACTIVE' },
] as const;

// Deterministic demo keys (derived strictly for seed demo workspace so reviewers can test Viewing Key & Employee decrypt instantly)
export const DEMO_AUDITOR_SEED = 'ENVEL_DEMO_AUDITOR_VIEWING_KEY_2026';

async function seed() {
  const pool = getPool();
  const slug = 'envel-labs';

  const existing = await pool.query(`SELECT id FROM workspaces WHERE slug = $1`, [slug]);
  if (existing.rows.length > 0) {
    console.log(`[SEED] Demo workspace "${slug}" already exists (${existing.rows[0].id}). Ensuring relayer pool & indexer state...`);
    await ensureRelayerAndIndexer(pool);
    await closePool();
    return;
  }

  console.log('[SEED] Creating demo workspace "Envel Labs" with real P-256 ZK proofs & KMS envelope encryption...');
  const auditorKp = deriveElGamalKeypairFromSeed(DEMO_AUDITOR_SEED, 'ENVEL_AUDITOR_KEY_V1');
  const dek = await generateDek();
  const wrappedDek = await wrapDekWithMasterKey(MASTER_KEY, dek);
  const vaultContractId =
    process.env.ENVEL_LABS_VAULT_CONTRACT_ID ||
    'CDZYEF32PQSHOFIM2NGILK7KAGNB24Y6VWQLJQJ4B24RT6WIHCGI2FG7';

  const wsRes = await pool.query(
    `INSERT INTO workspaces (name, slug, vault_contract_id, vault_balance_cents, auditor_pubkey, encrypted_dek, multisig_threshold, plan_tier)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      'Envel Labs',
      slug,
      vaultContractId,
      14850000, // $148,500.00 USDC in Vault
      Buffer.from(hexToBytes(auditorKp.publicKeyHex)),
      Buffer.from(wrappedDek),
      2,
      'ENTERPRISE',
    ]
  );
  const workspaceId: string = wsRes.rows[0].id;

  const memberIds: Record<string, string> = {};
  const userIds: Record<string, string> = {};
  const memberPubkeys: Record<string, string> = {};

  for (const m of DEMO_MEMBERS) {
    const emailHash = hashEmailBytes(m.email);
    const kp = deriveElGamalKeypairFromSeed(`ENVEL_DEMO_USER:${m.email}`, 'ENVEL_USER_KEY_V1');
    const walletAddr = deriveSmartWalletAddress(m.email);
    const encSalary = await encryptSalaryText(dek, m.salaryCents.toString());

    const uRes = await pool.query(
      `INSERT INTO users (email, email_hash, display_name, passkey_wallet_id, elgamal_pubkey, credential_id, secp256r1_pubkey, sign_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name
       RETURNING id`,
      [
        m.email,
        Buffer.from(emailHash),
        m.name,
        walletAddr,
        Buffer.from(hexToBytes(kp.publicKeyHex)),
        `cred_${sha256Hex(m.email).slice(0, 20)}`,
        Buffer.from(hexToBytes(kp.publicKeyHex)),
        3,
      ]
    );
    const userId = uRes.rows[0].id;
    userIds[m.email] = userId;
    memberPubkeys[m.email] = kp.publicKeyHex;

    await pool.query(
      `INSERT INTO passkey_credentials (user_id, credential_id, secp256r1_pubkey, device_label, sign_count)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (credential_id) DO NOTHING`,
      [
        userId,
        `cred_${sha256Hex(m.email).slice(0, 20)}`,
        Buffer.from(hexToBytes(kp.publicKeyHex)),
        'TouchID / FaceID Platform Authenticator',
        3,
      ]
    );

    const memRes = await pool.query(
      `INSERT INTO workspace_members (workspace_id, user_id, email, full_name, department, role, encrypted_salary, split_bps, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [workspaceId, userId, m.email, m.name, m.dept, m.role, Buffer.from(encSalary), m.splitBps, m.status]
    );
    memberIds[m.email] = memRes.rows[0].id;
  }

  // Create a settled historical payroll run with real ZK proofs (December 2026)
  const commitments: string[] = [];
  const runRes = await pool.query(
    `INSERT INTO payroll_runs (workspace_id, run_type, period_label, status, required_approvals, item_count, chunk_count, created_by, notes, settled_at)
     VALUES ($1, 'RECURRING', 'December 2026 Payroll', 'CONFIRMED', 2, $2, 1, $3, 'Monthly confidential payroll + revenue share settlement via Soroban Vault', now() - interval '2 days')
     RETURNING id`,
    [workspaceId, DEMO_MEMBERS.length, userIds['linh.nguyen@envel.io']]
  );
  const runId: string = runRes.rows[0].id;

  const batchIdHex = sha256Hex(`ENVEL_BATCH:${runId}:0`);
  const txHash = sha256Hex(`SOROBAN_TX:${runId}:SETTLED`);
  const chunkRes = await pool.query(
    `INSERT INTO payroll_chunks (workspace_id, payroll_run_id, chunk_index, batch_id_hex, tx_hash, ledger_seq, fee_bump_account, status, item_count, confirmed_at)
     VALUES ($1, $2, 0, $3, $4, $5, $6, 'CONFIRMED', $7, now() - interval '2 days')
     RETURNING id`,
    [
      workspaceId,
      runId,
      batchIdHex,
      txHash,
      54289102,
      deriveSmartWalletAddress('relayer-channel-01'),
      DEMO_MEMBERS.length,
    ]
  );
  const chunkId: string = chunkRes.rows[0].id;

  for (const m of DEMO_MEMBERS) {
    const { bundle } = generateConfidentialPayrollItem({
      amountCents: m.salaryCents,
      recipientPubkeyHex: memberPubkeys[m.email],
      auditorPubkeyHex: auditorKp.publicKeyHex,
      bitLength: 32,
    });
    commitments.push(bundle.commitmentHex);

    const claimToken = m.email === 'anh.pham@envel.io' ? 'envel-demo-claim-anh-2026' : generateClaimToken();
    const claimTokenHash = hashClaimToken(claimToken);
    const claimStatus = m.email === 'anh.pham@envel.io' ? 'ESCROWED' : 'CLAIMED';

    const itemRes = await pool.query(
      `INSERT INTO payroll_items (
        workspace_id, payroll_run_id, chunk_id, member_id,
        commitment_hex, recipient_ciphertext, auditor_ciphertext,
        email_hash, claim_token_hash, claim_status, zk_proof_json, proof_verified,
        claimed_at, claimed_by_wallet
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING id`,
      [
        workspaceId,
        runId,
        chunkId,
        memberIds[m.email],
        bundle.commitmentHex,
        Buffer.from(serializeCiphertext(bundle.recipientCiphertext)),
        Buffer.from(serializeCiphertext(bundle.auditorCiphertext)),
        Buffer.from(hashEmailBytes(m.email)),
        Buffer.from(claimTokenHash),
        claimStatus,
        JSON.stringify(bundle),
        true,
        claimStatus === 'CLAIMED' ? new Date(Date.now() - 36 * 3600 * 1000) : null,
        claimStatus === 'CLAIMED' ? deriveSmartWalletAddress(m.email) : null,
      ]
    );

    if (m.email === 'anh.pham@envel.io') {
      await pool.query(
        `INSERT INTO email_invites (workspace_id, payroll_item_id, recipient_email, token_hash, preview_token, subject, status, expires_at, sent_at)
         VALUES ($1,$2,$3,$4,$5,$6,'SENT', now() + interval '30 days', now() - interval '2 days')`,
        [
          workspaceId,
          itemRes.rows[0].id,
          m.email,
          Buffer.from(claimTokenHash),
          claimToken,
          "You've got paid! Claim your confidential December 2026 payroll from Envel Labs",
        ]
      );
    }

    await pool.query(
      `INSERT INTO payslip_artifacts (workspace_id, payroll_item_id, storage_key, sha256_hex, qr_payload_json)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        workspaceId,
        itemRes.rows[0].id,
        `workspaces/${workspaceId}/payslips/${itemRes.rows[0].id}.enc.pdf`,
        bundle.proofHashHex,
        JSON.stringify({
          v: 1,
          network: 'stellar-testnet',
          vault: vaultContractId,
          txHash,
          commitment: bundle.commitmentHex,
          proofHash: bundle.proofHashHex,
          period: 'December 2026 Payroll',
        }),
      ]
    );
  }

  const totalCommitment = sumCommitments(commitments);
  await pool.query(
    `UPDATE payroll_runs SET total_commitment_hex = $1, batch_hash_hex = $2 WHERE id = $3`,
    [totalCommitment, batchIdHex, runId]
  );

  // Multisig approvals for historical run
  for (const approver of ['linh.nguyen@envel.io', 'minh.tran@envel.io']) {
    await pool.query(
      `INSERT INTO multisig_approvals (workspace_id, payroll_run_id, approver_user_id, approver_email, passkey_signature_hex, challenge_hex)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        workspaceId,
        runId,
        userIds[approver],
        approver,
        sha256Hex(`WEBAUTHN_SIG:${approver}:${batchIdHex}`),
        batchIdHex,
      ]
    );
  }

  // Sample SEP-24 Off-Ramp history
  await pool.query(
    `INSERT INTO offramp_sessions (workspace_id, user_id, rail, destination_label, country_code, fiat_currency, amount_usdc, estimated_fiat, fee_usdc, status, reference_code, sep24_tx_id)
     VALUES
       ($1, $2, 'BANK_TRANSFER', 'Vietcombank •••• 8842', 'VN', 'VND', 2500.00, 63475000.00, 0.25, 'COMPLETED', 'ENV-VN-8842', 'sep24_tx_90218a'),
       ($1, $3, 'MONEYGRAM_CASH', 'MoneyGram Pickup (Brazil)', 'BR', 'BRL', 1200.00, 6984.00, 0.50, 'PROCESSING', 'MG-4482-9910', 'sep24_tx_90291c')`,
    [workspaceId, userIds['sofia.chen@envel.io'], userIds['maria.silva@envel.io']]
  );

  // Initial audit trail entries
  await pool.query(
    `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
     VALUES
       ($1, 'linh.nguyen@envel.io', 'VAULT_DEPLOYED', 'workspace', $2, $3),
       ($1, 'linh.nguyen@envel.io', 'CSV_IMPORTED', 'workspace_members', $1, '{"count": 7, "splitBpsTotal": 10000}'::jsonb),
       ($1, 'minh.tran@envel.io', 'MULTISIG_SIGNED', 'payroll_run', $4, '{"threshold": "2-of-2", "scheme": "secp256r1-passkey"}'::jsonb),
       ($1, 'system@envel.io', 'BATCH_SETTLED', 'payroll_run', $4, $5)`,
    [
      workspaceId,
      vaultContractId,
      JSON.stringify({ contract: 'WorkspaceFactoryContract.deploy_v2', network: 'stellar-testnet' }),
      runId,
      JSON.stringify({ txHash, ledgerSeq: 54289102, zkScheme: 'ENVEL_SIGMA_EQ + ENVEL_BIT_RANGE_32' }),
    ]
  );

  await ensureRelayerAndIndexer(pool);

  console.log('[SEED] Done!');
  console.log(`       Workspace ID:        ${workspaceId}`);
  console.log(`       Vault Contract ID:   ${vaultContractId}`);
  console.log(`       Auditor Private Key: ${auditorKp.privateKeyHex}`);
  console.log(`       Demo Claim Link:     /claim/envel-demo-claim-anh-2026`);
  await closePool();
}

async function ensureRelayerAndIndexer(pool: ReturnType<typeof getPool>) {
  // 24 Channel Accounts for Fee-Bump Relayer Pool (blueprint: 20-50 XLM accounts)
  for (let i = 1; i <= 24; i++) {
    const pk = deriveSmartWalletAddress(`envel-relayer-channel-${String(i).padStart(2, '0')}`);
    const balance = (420 + (i % 7) * 35.5).toFixed(4);
    await pool.query(
      `INSERT INTO relayer_accounts (public_key, sequence_number, xlm_balance, status, tx_sponsored_count)
       VALUES ($1, $2, $3, 'IDLE', $4)
       ON CONFLICT (public_key) DO NOTHING`,
      [pk, 1000 + i, balance, (i * 3) % 19]
    );
  }

  await pool.query(
    `INSERT INTO indexer_state (id, last_ledger_seq, events_indexed, last_poll_at, status)
     VALUES ('soroban-testnet-primary', 54289102, 148, now(), 'HEALTHY')
     ON CONFLICT (id) DO NOTHING`
  );
}

seed().catch(async (err) => {
  console.error('[SEED] Failed:', err);
  await closePool();
  process.exit(1);
});
