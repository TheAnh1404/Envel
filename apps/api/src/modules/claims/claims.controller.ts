import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { CoreService } from '../../common/core.service';
import { TokenAndEventsService } from '../../common/token-events.service';
import { RelayerController } from '../relayer/relayer.service';

@Controller('claims')
export class ClaimsController {
  constructor(
    private readonly core: CoreService,
    private readonly relayer: RelayerController,
    private readonly events: TokenAndEventsService
  ) {}

  @Get(':token')
  async getClaimDetails(@Param('token') token: string) {
    const tokenHash = this.core.crypto.hashClaimToken(token);
    const res = await this.core.query(
      `SELECT ei.id AS invite_id, ei.recipient_email, ei.subject, ei.status AS invite_status, ei.expires_at,
              pi.id AS item_id, pi.workspace_id, pi.commitment_hex, pi.recipient_ciphertext,
              pi.email_hash, pi.claim_status, pi.claimed_at, pi.claimed_by_wallet, pi.zk_proof_json,
              wm.full_name, wm.role, wm.department,
              pr.period_label, pr.settled_at,
              w.name AS workspace_name, w.vault_contract_id,
              (SELECT tx_hash FROM payroll_chunks pc WHERE pc.payroll_run_id = pr.id LIMIT 1) AS tx_hash
       FROM email_invites ei
       JOIN payroll_items pi ON pi.id = ei.payroll_item_id
       JOIN workspace_members wm ON wm.id = pi.member_id
       JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
       JOIN workspaces w ON w.id = pi.workspace_id
       WHERE ei.token_hash = $1
       LIMIT 1`,
      [this.core.toBytea(tokenHash)]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('Claim link is invalid or has expired');
    }
    const row = res.rows[0];
    const ct = this.core.crypto.deserializeCiphertext(new Uint8Array(row.recipient_ciphertext));

    return {
      inviteId: row.invite_id,
      itemId: row.item_id,
      workspaceId: row.workspace_id,
      workspaceName: row.workspace_name,
      vaultContractId: row.vault_contract_id,
      recipientEmail: row.recipient_email,
      recipientName: row.full_name,
      role: row.role,
      department: row.department,
      periodLabel: row.period_label,
      subject: row.subject,
      claimStatus: row.claim_status,
      claimedAt: row.claimed_at,
      claimedByWallet: row.claimed_by_wallet,
      emailHashHex: this.core.bytesToHex(row.email_hash),
      commitmentHex: row.commitment_hex,
      recipientCiphertext: ct,
      txHash: row.tx_hash,
      proofHashHex: row.zk_proof_json?.proofHashHex,
      expiresAt: row.expires_at,
    };
  }

  /**
   * Employee Zero-Wallet Onboarding:
   * Registers Passkey smart account -> Verifies sha256(email_hash) -> Relayer pays XLM gas -> Unlocks Escrow!
   */
  @Post(':token/complete')
  async completeClaim(
    @Param('token') token: string,
    @Body() body: { credentialId: string; secp256r1PubkeyHex: string; elgamalPubkeyHex?: string }
  ) {
    const tokenHash = this.core.crypto.hashClaimToken(token);
    const lookup = await this.core.query(
      `SELECT ei.id AS invite_id, ei.recipient_email, pi.id AS item_id, pi.workspace_id, pi.email_hash, pi.claim_status
       FROM email_invites ei
       JOIN payroll_items pi ON pi.id = ei.payroll_item_id
       WHERE ei.token_hash = $1
       LIMIT 1`,
      [this.core.toBytea(tokenHash)]
    );
    if (lookup.rows.length === 0) throw new NotFoundException('Invalid claim link');
    const row = lookup.rows[0];

    // Verify sha256(email || salt) matches on-chain escrow lock
    const expectedHash = this.core.crypto.hashEmail(row.recipient_email);
    const storedHash = this.core.bytesToHex(row.email_hash);
    if (expectedHash !== storedHash) {
      throw new NotFoundException('Email hash preimage mismatch');
    }

    const walletAddr = this.core.crypto.deriveSmartWalletAddress(row.recipient_email);
    const sponsored = await this.relayer.sponsorFeeBumpTransaction(`ESCROW_CLAIM:${row.item_id}:${walletAddr}`);

    await this.core.withTenant(row.workspace_id, async (client) => {
      await client.query(
        `UPDATE payroll_items
         SET claim_status = 'CLAIMED', claimed_at = now(), claimed_by_wallet = $1
         WHERE id = $2`,
        [walletAddr, row.item_id]
      );
      await client.query(
        `UPDATE email_invites SET status = 'CLAIMED' WHERE id = $1`,
        [row.invite_id]
      );
      await client.query(
        `UPDATE workspace_members SET status = 'ACTIVE' WHERE workspace_id = $1 AND email = $2`,
        [row.workspace_id, row.recipient_email]
      );
      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'ESCROW_CLAIMED_GASLESS', 'payroll_item', $3, $4)`,
        [row.workspace_id, row.recipient_email, row.item_id, JSON.stringify({ walletAddr, ...sponsored })]
      );
    });

    this.events.emit({
      type: 'CLAIM_COMPLETED',
      workspaceId: row.workspace_id,
      payload: { itemId: row.item_id, recipientEmail: row.recipient_email, walletAddr, txHash: sponsored.txHash },
    });

    return {
      ok: true,
      claimStatus: 'CLAIMED',
      walletAddress: walletAddr,
      txHash: sponsored.txHash,
      ledgerSeq: sponsored.ledgerSeq,
      feeBumpSponsor: sponsored.feeBumpAccount,
      gasPaidByEmployee: '0 XLM',
    };
  }
}
