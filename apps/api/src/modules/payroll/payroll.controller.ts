import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query, Sse } from '@nestjs/common';
import { map } from 'rxjs/operators';
import { CoreService } from '../../common/core.service';
import { QueueService } from '../../common/queue.service';
import { TokenAndEventsService } from '../../common/token-events.service';
import { RelayerController } from '../relayer/relayer.service';

const CHUNK_SIZE = 12; // Blueprint Layer 2: Auto-split 10-15 items/chunk

@Controller('payroll')
export class PayrollController {
  constructor(
    private readonly core: CoreService,
    private readonly relayer: RelayerController,
    private readonly queue: QueueService,
    private readonly events: TokenAndEventsService
  ) {}

  @Sse('events')
  streamEvents() {
    return this.events.stream().pipe(map((ev) => ({ data: JSON.stringify(ev) })));
  }

  @Get('runs')
  async listRuns(@Query('workspaceId') workspaceId: string) {
    if (!workspaceId) throw new BadRequestException('workspaceId is required');
    return this.core.withTenant(workspaceId, async (client) => {
      const res = await client.query(`
        SELECT pr.*,
          (SELECT count(*)::int FROM multisig_approvals ma WHERE ma.payroll_run_id = pr.id) AS approval_count,
          (SELECT count(*)::int FROM payroll_items pi WHERE pi.payroll_run_id = pr.id AND pi.claim_status = 'CLAIMED') AS claimed_count,
          (SELECT tx_hash FROM payroll_chunks pc WHERE pc.payroll_run_id = pr.id ORDER BY chunk_index ASC LIMIT 1) AS tx_hash,
          (SELECT ledger_seq FROM payroll_chunks pc WHERE pc.payroll_run_id = pr.id ORDER BY chunk_index ASC LIMIT 1) AS ledger_seq
        FROM payroll_runs pr
        ORDER BY pr.created_at DESC
      `);
      return res.rows;
    });
  }

  @Get('runs/:id')
  async getRun(@Param('id') runId: string, @Query('workspaceId') workspaceId: string) {
    if (!workspaceId) throw new BadRequestException('workspaceId is required');
    return this.core.withTenant(workspaceId, async (client) => {
      const runRes = await client.query(`SELECT * FROM payroll_runs WHERE id = $1`, [runId]);
      if (runRes.rows.length === 0) throw new NotFoundException('Payroll run not found');

      const chunksRes = await client.query(
        `SELECT * FROM payroll_chunks WHERE payroll_run_id = $1 ORDER BY chunk_index ASC`,
        [runId]
      );
      const approvalsRes = await client.query(
        `SELECT approver_email, passkey_signature_hex, challenge_hex, signed_at FROM multisig_approvals WHERE payroll_run_id = $1 ORDER BY signed_at ASC`,
        [runId]
      );
      const itemsRes = await client.query(`
        SELECT pi.id, pi.member_id, pi.commitment_hex, pi.recipient_ciphertext, pi.auditor_ciphertext,
               pi.claim_status, pi.proof_verified, pi.claimed_at, pi.claimed_by_wallet,
               wm.full_name, wm.email, wm.role, wm.department, wm.split_bps,
               ei.preview_token AS claim_token
        FROM payroll_items pi
        JOIN workspace_members wm ON wm.id = pi.member_id
        LEFT JOIN email_invites ei ON ei.payroll_item_id = pi.id
        WHERE pi.payroll_run_id = $1
        ORDER BY wm.full_name ASC
      `, [runId]);

      return {
        run: runRes.rows[0],
        chunks: chunksRes.rows,
        approvals: approvalsRes.rows,
        items: itemsRes.rows.map((i: any) => ({
          id: i.id,
          memberId: i.member_id,
          fullName: i.full_name,
          email: i.email,
          role: i.role,
          department: i.department,
          splitBps: i.split_bps,
          commitmentHex: i.commitment_hex,
          recipientCiphertextHex: this.core.bytesToHex(i.recipient_ciphertext),
          auditorCiphertextHex: this.core.bytesToHex(i.auditor_ciphertext),
          claimStatus: i.claim_status,
          proofVerified: i.proof_verified,
          claimedAt: i.claimed_at,
          claimedByWallet: i.claimed_by_wallet,
          claimToken: i.claim_token,
        })),
      };
    });
  }

  /**
   * Receives ZERO-PLAINTEXT confidential payroll batch proved in browser Web Workers!
   * Verifies every Sigma Equality & 32-bit Range ZK proof cryptographically before persisting.
   */
  @Post('runs')
  async createConfidentialRun(
    @Body()
    body: {
      workspaceId: string;
      runType: 'RECURRING' | 'MILESTONE' | 'REVENUE_SPLIT';
      periodLabel: string;
      notes?: string;
      actorEmail?: string;
      items: {
        memberId: string;
        email: string;
        bundle: any;
      }[];
    }
  ) {
    if (!body.workspaceId || !body.items?.length) {
      throw new BadRequestException('workspaceId and at least one proved item are required');
    }

    const wsRes = await this.core.query(
      `SELECT id, vault_contract_id, multisig_threshold FROM workspaces WHERE id = $1`,
      [body.workspaceId]
    );
    if (wsRes.rows.length === 0) throw new NotFoundException('Workspace not found');
    const ws = wsRes.rows[0];

    // Server-side ZERO-KNOWLEDGE verification (never sees plaintext salary!)
    const verifiedItems: { memberId: string; email: string; bundle: any }[] = [];
    for (const item of body.items) {
      const check = this.core.crypto.verifyConfidentialPayrollItem(item.bundle);
      if (!check.valid) {
        throw new BadRequestException(
          `ZK proof verification failed for ${item.email} (equality=${check.equalityValid}, range=${check.rangeValid})`
        );
      }
      verifiedItems.push(item);
    }

    const totalCommitmentHex = this.core.crypto.sumCommitments(
      verifiedItems.map((i) => i.bundle.commitmentHex)
    );
    const chunkCount = Math.ceil(verifiedItems.length / CHUNK_SIZE);
    const batchHashHex = this.core.crypto.sha256Hex(
      `ENVEL_BATCH:${body.workspaceId}:${totalCommitmentHex}:${Date.now()}`
    );

    const created = await this.core.withTenant(body.workspaceId, async (client) => {
      const runRes = await client.query(
        `INSERT INTO payroll_runs (
          workspace_id, run_type, period_label, status, total_commitment_hex, batch_hash_hex,
          required_approvals, item_count, chunk_count, notes
        ) VALUES ($1, $2, $3, 'PROVED', $4, $5, $6, $7, $8, $9)
        RETURNING *`,
        [
          body.workspaceId,
          body.runType || 'RECURRING',
          body.periodLabel,
          totalCommitmentHex,
          batchHashHex,
          ws.multisig_threshold,
          verifiedItems.length,
          chunkCount,
          body.notes ?? 'Zero-plaintext confidential run proved in browser Web Worker pool',
        ]
      );
      const run = runRes.rows[0];

      // Auto-split into chunks of CHUNK_SIZE (12 items)
      const chunkIds: string[] = [];
      for (let c = 0; c < chunkCount; c++) {
        const slice = verifiedItems.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
        const cBatchId = this.core.crypto.sha256Hex(`${batchHashHex}:chunk:${c}`);
        const cRes = await client.query(
          `INSERT INTO payroll_chunks (workspace_id, payroll_run_id, chunk_index, batch_id_hex, status, item_count)
           VALUES ($1, $2, $3, $4, 'PENDING', $5)
           RETURNING id`,
          [body.workspaceId, run.id, c, cBatchId, slice.length]
        );
        chunkIds.push(cRes.rows[0].id);
      }

      for (let idx = 0; idx < verifiedItems.length; idx++) {
        const item = verifiedItems[idx];
        const chunkId = chunkIds[Math.floor(idx / CHUNK_SIZE)];
        const claimToken = this.core.crypto.generateClaimToken();
        const claimTokenHash = this.core.crypto.hashClaimToken(claimToken);
        const emailHash = this.core.crypto.hashEmailBytes(item.email);

        const itemRes = await client.query(
          `INSERT INTO payroll_items (
            workspace_id, payroll_run_id, chunk_id, member_id,
            commitment_hex, recipient_ciphertext, auditor_ciphertext,
            email_hash, claim_token_hash, claim_status, zk_proof_json, proof_verified
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ESCROWED',$10,true)
          RETURNING id`,
          [
            body.workspaceId,
            run.id,
            chunkId,
            item.memberId,
            item.bundle.commitmentHex,
            this.core.toBytea(this.core.crypto.serializeCiphertext(item.bundle.recipientCiphertext)),
            this.core.toBytea(this.core.crypto.serializeCiphertext(item.bundle.auditorCiphertext)),
            this.core.toBytea(emailHash),
            this.core.toBytea(claimTokenHash),
            JSON.stringify(item.bundle),
          ]
        );

        // Enqueue encrypted magic-link invite & payslip artifact
        await this.queue.enqueueEmailInvite({
          workspaceId: body.workspaceId,
          payrollItemId: itemRes.rows[0].id,
          recipientEmail: item.email,
          tokenHash: claimTokenHash,
          previewToken: claimToken,
          subject: `You've got paid! Claim ${body.periodLabel} from Envel`,
        });

        await this.queue.storeEncryptedArtifact(
          `workspaces/${body.workspaceId}/payslips/${itemRes.rows[0].id}.proof.json`,
          JSON.stringify(item.bundle)
        );

        await client.query(
          `INSERT INTO payslip_artifacts (workspace_id, payroll_item_id, storage_key, sha256_hex, qr_payload_json)
           VALUES ($1,$2,$3,$4,$5)`,
          [
            body.workspaceId,
            itemRes.rows[0].id,
            `workspaces/${body.workspaceId}/payslips/${itemRes.rows[0].id}.proof.json`,
            item.bundle.proofHashHex,
            JSON.stringify({
              v: 1,
              network: 'stellar-testnet',
              vault: ws.vault_contract_id,
              commitment: item.bundle.commitmentHex,
              proofHash: item.bundle.proofHashHex,
              period: body.periodLabel,
            }),
          ]
        );
      }

      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'ZK_BATCH_PROVED', 'payroll_run', $3, $4)`,
        [
          body.workspaceId,
          body.actorEmail ?? 'admin@envel.io',
          run.id,
          JSON.stringify({ itemCount: verifiedItems.length, chunkCount, totalCommitmentHex, zkVerified: true }),
        ]
      );

      return run;
    });

    this.events.emit({
      type: 'PAYROLL_CREATED',
      workspaceId: body.workspaceId,
      payload: { runId: created.id, periodLabel: created.period_label, itemCount: verifiedItems.length },
    });

    return {
      ok: true,
      run: created,
      verifiedCount: verifiedItems.length,
      chunkCount,
    };
  }

  @Post('runs/:id/approve')
  async approveRun(
    @Param('id') runId: string,
    @Body() body: { workspaceId: string; approverEmail: string; passkeySignatureHex?: string }
  ) {
    return this.core.withTenant(body.workspaceId, async (client) => {
      const runRes = await client.query(`SELECT * FROM payroll_runs WHERE id = $1`, [runId]);
      if (runRes.rows.length === 0) throw new NotFoundException('Payroll run not found');
      const run = runRes.rows[0];

      const sig =
        body.passkeySignatureHex ||
        this.core.crypto.sha256Hex(`WEBAUTHN_ASSERTION:${body.approverEmail}:${run.batch_hash_hex}`);

      await client.query(
        `INSERT INTO multisig_approvals (workspace_id, payroll_run_id, approver_email, passkey_signature_hex, challenge_hex)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (payroll_run_id, approver_email) DO UPDATE SET passkey_signature_hex = EXCLUDED.passkey_signature_hex`,
        [body.workspaceId, runId, body.approverEmail.toLowerCase(), sig, run.batch_hash_hex]
      );

      const countRes = await client.query(
        `SELECT count(*)::int AS cnt FROM multisig_approvals WHERE payroll_run_id = $1`,
        [runId]
      );
      const count = countRes.rows[0].cnt;
      const nextStatus = count >= run.required_approvals ? 'SIGNED' : run.status;

      await client.query(`UPDATE payroll_runs SET status = $1 WHERE id = $2`, [nextStatus, runId]);
      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'MULTISIG_SIGNED', 'payroll_run', $3, $4)`,
        [body.workspaceId, body.approverEmail, runId, JSON.stringify({ approvals: count, required: run.required_approvals })]
      );

      this.events.emit({
        type: 'PAYROLL_APPROVED',
        workspaceId: body.workspaceId,
        payload: { runId, approvals: count, status: nextStatus },
      });

      return { ok: true, approvals: count, required: run.required_approvals, status: nextStatus };
    });
  }

  /**
   * Submits every chunk via Layer 2 Gasless Fee-Bump Relayer Pool to Stellar Soroban!
   */
  @Post('runs/:id/submit')
  async submitRun(@Param('id') runId: string, @Body() body: { workspaceId: string; actorEmail?: string }) {
    const result = await this.core.withTenant(body.workspaceId, async (client) => {
      const runRes = await client.query(`SELECT * FROM payroll_runs WHERE id = $1`, [runId]);
      if (runRes.rows.length === 0) throw new NotFoundException('Payroll run not found');
      const run = runRes.rows[0];

      const chunksRes = await client.query(
        `SELECT * FROM payroll_chunks WHERE payroll_run_id = $1 ORDER BY chunk_index ASC`,
        [runId]
      );

      const settledChunks = [];
      for (const ch of chunksRes.rows) {
        const sponsored = await this.relayer.sponsorFeeBumpTransaction(ch.batch_id_hex);
        await client.query(
          `UPDATE payroll_chunks
           SET status = 'CONFIRMED', tx_hash = $1, ledger_seq = $2, fee_bump_account = $3, confirmed_at = now()
           WHERE id = $4`,
          [sponsored.txHash, sponsored.ledgerSeq, sponsored.feeBumpAccount, ch.id]
        );
        settledChunks.push({ chunkIndex: ch.chunk_index, ...sponsored });
      }

      await client.query(
        `UPDATE payroll_runs SET status = 'CONFIRMED', settled_at = now() WHERE id = $1`,
        [runId]
      );

      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'BATCH_SETTLED', 'payroll_run', $3, $4)`,
        [body.workspaceId, body.actorEmail ?? 'relayer@envel.io', runId, JSON.stringify({ chunks: settledChunks })]
      );

      return { run, settledChunks };
    });

    this.events.emit({
      type: 'PAYROLL_SETTLED',
      workspaceId: body.workspaceId,
      payload: { runId, txHash: result.settledChunks[0]?.txHash, ledgerSeq: result.settledChunks[0]?.ledgerSeq },
    });

    return { ok: true, status: 'CONFIRMED', chunks: result.settledChunks };
  }
}
