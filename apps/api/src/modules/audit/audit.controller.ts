import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CoreService } from '../../common/core.service';

@Controller('audit')
export class AuditController {
  constructor(private readonly core: CoreService) {}

  /**
   * Returns strictly encrypted payroll audit records (ZERO plaintext amounts!).
   * Accountants decrypt `auditorCiphertext` locally in the browser using their Viewing Key (sk_auditor).
   */
  @Get('records')
  async getRecords(@Query('workspaceId') workspaceId: string) {
    if (!workspaceId) throw new BadRequestException('workspaceId is required');
    const wsRes = await this.core.query(
      `SELECT id, name, slug, vault_contract_id, auditor_pubkey FROM workspaces WHERE id = $1`,
      [workspaceId]
    );
    const ws = wsRes.rows[0];

    return this.core.withTenant(workspaceId, async (client) => {
      const res = await client.query(`
        SELECT pi.id, pi.commitment_hex, pi.recipient_ciphertext, pi.auditor_ciphertext,
               pi.claim_status, pi.proof_verified, pi.zk_proof_json, pi.created_at,
               wm.full_name, wm.email, wm.role, wm.department, wm.split_bps,
               pr.id AS run_id, pr.period_label, pr.run_type, pr.status AS run_status,
               pc.tx_hash, pc.ledger_seq,
               pa.qr_payload_json, pa.storage_key
        FROM payroll_items pi
        JOIN workspace_members wm ON wm.id = pi.member_id
        JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
        LEFT JOIN payroll_chunks pc ON pc.id = pi.chunk_id
        LEFT JOIN payslip_artifacts pa ON pa.payroll_item_id = pi.id
        ORDER BY pi.created_at DESC
      `);

      return {
        workspace: ws
          ? {
              id: ws.id,
              name: ws.name,
              slug: ws.slug,
              vaultContractId: ws.vault_contract_id,
              auditorPubkeyHex: this.core.bytesToHex(ws.auditor_pubkey),
            }
          : null,
        records: res.rows.map((r: any) => ({
          id: r.id,
          runId: r.run_id,
          periodLabel: r.period_label,
          runType: r.run_type,
          runStatus: r.run_status,
          fullName: r.full_name,
          email: r.email,
          role: r.role,
          department: r.department,
          splitBps: r.split_bps,
          commitmentHex: r.commitment_hex,
          recipientCiphertext: this.core.crypto.deserializeCiphertext(new Uint8Array(r.recipient_ciphertext)),
          auditorCiphertext: this.core.crypto.deserializeCiphertext(new Uint8Array(r.auditor_ciphertext)),
          claimStatus: r.claim_status,
          proofVerified: r.proof_verified,
          proofHashHex: r.zk_proof_json?.proofHashHex,
          zkBundle: r.zk_proof_json,
          txHash: r.tx_hash,
          ledgerSeq: r.ledger_seq ? Number(r.ledger_seq) : null,
          qrPayload: r.qr_payload_json,
          storageKey: r.storage_key,
          createdAt: r.created_at,
        })),
      };
    });
  }

  /**
   * Returns deterministic Viewing Key strictly for the seeded demo workspace `envel-labs`
   * so evaluators can test real in-browser ElGamal decryption + Pedersen verification with 1 click.
   */
  @Get('demo-viewing-key')
  getDemoViewingKey() {
    const auditorKp = this.core.crypto.deriveElGamalKeypairFromSeed(
      'ENVEL_DEMO_AUDITOR_VIEWING_KEY_2026',
      'ENVEL_AUDITOR_KEY_V1'
    );
    return {
      workspaceSlug: 'envel-labs',
      auditorPrivateKeyHex: auditorKp.privateKeyHex,
      auditorPublicKeyHex: auditorKp.publicKeyHex,
      note: 'Demo workspace Viewing Key only. Production Viewing Keys never leave the auditor device.',
    };
  }

  @Post('verify-proof')
  verifyProof(@Body() body: { bundle: any }) {
    const result = this.core.crypto.verifyConfidentialPayrollItem(body.bundle);
    return { ...result, verifiedAt: new Date().toISOString() };
  }

  /**
   * Offline QR Payslip Verifier: matches scanned/pasted QR JSON against immutable
   * Pedersen commitment & ZK proof hash anchored in PostgreSQL/Soroban ledger.
   */
  @Post('verify-qr')
  async verifyQrPayload(
    @Body()
    body: {
      workspaceId: string;
      qr: { commitment?: string; proofHash?: string; vault?: string; period?: string; txHash?: string };
    }
  ) {
    const commitment = body.qr?.commitment?.trim();
    const proofHash = body.qr?.proofHash?.trim();
    if (!body.workspaceId || !commitment) {
      throw new BadRequestException('workspaceId and qr.commitment are required');
    }

    return this.core.withTenant(body.workspaceId, async (client) => {
      const res = await client.query(
        `SELECT pi.id, pi.commitment_hex, pi.claim_status, pi.proof_verified, pi.zk_proof_json,
                wm.full_name, wm.role, wm.department,
                pr.period_label, pr.status AS run_status,
                pc.tx_hash, pc.ledger_seq,
                w.vault_contract_id, w.name AS workspace_name
         FROM payroll_items pi
         JOIN workspace_members wm ON wm.id = pi.member_id
         JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
         JOIN workspaces w ON w.id = pi.workspace_id
         LEFT JOIN payroll_chunks pc ON pc.id = pi.chunk_id
         WHERE pi.commitment_hex = $1
         LIMIT 1`,
        [commitment]
      );

      if (res.rows.length === 0) {
        return {
          verified: false,
          reason: 'No anchored Pedersen commitment matches this QR payload.',
          checkedAt: new Date().toISOString(),
        };
      }

      const row = res.rows[0];
      const storedProofHash = row.zk_proof_json?.proofHashHex;
      const proofHashMatch = !proofHash || proofHash === storedProofHash;
      const vaultMatch = !body.qr.vault || body.qr.vault === row.vault_contract_id;
      const zkCheck = this.core.crypto.verifyConfidentialPayrollItem(row.zk_proof_json);

      return {
        verified: proofHashMatch && vaultMatch && zkCheck.valid,
        proofHashMatch,
        vaultMatch,
        zkMathValid: zkCheck.valid,
        record: {
          workspaceName: row.workspace_name,
          vaultContractId: row.vault_contract_id,
          recipientName: row.full_name,
          role: row.role,
          department: row.department,
          periodLabel: row.period_label,
          claimStatus: row.claim_status,
          runStatus: row.run_status,
          txHash: row.tx_hash,
          ledgerSeq: row.ledger_seq ? Number(row.ledger_seq) : null,
          commitmentHex: row.commitment_hex,
          proofHashHex: storedProofHash,
        },
        checkedAt: new Date().toISOString(),
      };
    });
  }

  @Get('logs')
  async getLogs(@Query('workspaceId') workspaceId: string) {
    if (!workspaceId) throw new BadRequestException('workspaceId is required');
    return this.core.withTenant(workspaceId, async (client) => {
      const res = await client.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40`);
      return res.rows;
    });
  }
}
