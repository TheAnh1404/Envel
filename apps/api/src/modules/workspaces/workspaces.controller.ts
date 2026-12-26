import { Body, Controller, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { CoreService } from '../../common/core.service';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly core: CoreService) {}

  @Get()
  async listWorkspaces() {
    const res = await this.core.query(`
      SELECT id, name, slug, vault_contract_id, vault_balance_cents, auditor_pubkey, multisig_threshold, plan_tier, currency, network, created_at
      FROM workspaces
      ORDER BY created_at DESC
    `);
    return res.rows.map((w: any) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      vaultContractId: w.vault_contract_id,
      vaultBalanceUsd: Number(w.vault_balance_cents) / 100,
      auditorPubkeyHex: this.core.bytesToHex(w.auditor_pubkey),
      multisigThreshold: w.multisig_threshold,
      planTier: w.plan_tier,
      currency: w.currency,
      network: w.network,
      createdAt: w.created_at,
    }));
  }

  @Get(':id/overview')
  async getOverview(@Param('id') workspaceId: string) {
    const wsRes = await this.core.query(
      `SELECT id, name, slug, vault_contract_id, vault_balance_cents, auditor_pubkey, multisig_threshold, plan_tier, encrypted_dek
       FROM workspaces WHERE id = $1`,
      [workspaceId]
    );
    if (wsRes.rows.length === 0) throw new NotFoundException('Workspace not found');
    const ws = wsRes.rows[0];

    const dek = await this.core.crypto.unwrapDekWithMasterKey(this.core.getMasterKey(), new Uint8Array(ws.encrypted_dek));

    return this.core.withTenant(workspaceId, async (client) => {
      const membersRes = await client.query(`SELECT id, role, status, split_bps, encrypted_salary FROM workspace_members`);
      let monthlyPayrollCents = 0n;
      let totalSplitBps = 0;
      for (const m of membersRes.rows) {
        totalSplitBps += Number(m.split_bps || 0);
        try {
          const dec = await this.core.crypto.decryptSalaryText(dek, new Uint8Array(m.encrypted_salary));
          monthlyPayrollCents += BigInt(dec);
        } catch {
          // ignore corrupted row
        }
      }

      const runsRes = await client.query(
        `SELECT id, run_type, period_label, status, total_commitment_hex, batch_hash_hex, item_count, chunk_count, created_at, settled_at
         FROM payroll_runs ORDER BY created_at DESC LIMIT 6`
      );
      const pendingClaimsRes = await client.query(
        `SELECT count(*)::int AS cnt FROM payroll_items WHERE claim_status = 'ESCROWED'`
      );
      const invitesRes = await client.query(
        `SELECT ei.recipient_email, ei.subject, ei.preview_token, ei.status, ei.sent_at
         FROM email_invites ei ORDER BY ei.created_at DESC LIMIT 5`
      );

      const relayerRes = await this.core.query(
        `SELECT count(*)::int AS pool_size, coalesce(sum(tx_sponsored_count),0)::int AS sponsored FROM relayer_accounts`
      );

      return {
        workspace: {
          id: ws.id,
          name: ws.name,
          slug: ws.slug,
          vaultContractId: ws.vault_contract_id,
          vaultBalanceUsd: Number(ws.vault_balance_cents) / 100,
          auditorPubkeyHex: this.core.bytesToHex(ws.auditor_pubkey),
          multisigThreshold: ws.multisig_threshold,
          planTier: ws.plan_tier,
        },
        stats: {
          memberCount: membersRes.rows.length,
          activeCount: membersRes.rows.filter((m: any) => m.status === 'ACTIVE').length,
          approverCount: membersRes.rows.filter((m: any) => m.role === 'OWNER' || m.role === 'APPROVER').length,
          monthlyPayrollUsd: Number(monthlyPayrollCents) / 100,
          totalSplitBps,
          pendingClaims: pendingClaimsRes.rows[0]?.cnt ?? 0,
          relayerPoolSize: relayerRes.rows[0]?.pool_size ?? 24,
          sponsoredTxCount: relayerRes.rows[0]?.sponsored ?? 0,
          estimatedBankSavingsUsd: Number(((Number(monthlyPayrollCents) / 100) * 0.042).toFixed(2)),
        },
        recentRuns: runsRes.rows,
        recentInvites: invitesRes.rows,
      };
    });
  }

  @Get(':id/members')
  async getMembers(@Param('id') workspaceId: string) {
    const wsRes = await this.core.query(`SELECT encrypted_dek FROM workspaces WHERE id = $1`, [workspaceId]);
    if (wsRes.rows.length === 0) throw new NotFoundException('Workspace not found');
    const dek = await this.core.crypto.unwrapDekWithMasterKey(this.core.getMasterKey(), new Uint8Array(wsRes.rows[0].encrypted_dek));

    return this.core.withTenant(workspaceId, async (client) => {
      const res = await client.query(`
        SELECT wm.id, wm.email, wm.full_name, wm.department, wm.role, wm.split_bps, wm.status,
               wm.encrypted_salary, wm.created_at,
               u.passkey_wallet_id, u.elgamal_pubkey
        FROM workspace_members wm
        LEFT JOIN users u ON u.id = wm.user_id
        ORDER BY
          CASE wm.role WHEN 'OWNER' THEN 0 WHEN 'APPROVER' THEN 1 WHEN 'ACCOUNTANT' THEN 2 ELSE 3 END,
          wm.full_name ASC
      `);

      const members = [];
      for (const row of res.rows) {
        let salaryUsd = 0;
        try {
          const dec = await this.core.crypto.decryptSalaryText(dek, new Uint8Array(row.encrypted_salary));
          salaryUsd = Number(dec) / 100;
        } catch {
          salaryUsd = 0;
        }
        const fallbackKp = this.core.crypto.deriveElGamalKeypairFromSeed(`ENVEL_DEMO_USER:${row.email}`, 'ENVEL_USER_KEY_V1');
        members.push({
          id: row.id,
          email: row.email,
          fullName: row.full_name,
          department: row.department,
          role: row.role,
          splitBps: row.split_bps,
          status: row.status,
          salaryUsd,
          salaryCents: Math.round(salaryUsd * 100).toString(),
          walletAddress: row.passkey_wallet_id ?? this.core.crypto.deriveSmartWalletAddress(row.email),
          elgamalPubkeyHex: row.elgamal_pubkey ? this.core.bytesToHex(row.elgamal_pubkey) : fallbackKp.publicKeyHex,
          createdAt: row.created_at,
        });
      }
      return members;
    });
  }

  @Post(':id/members/import-csv')
  async importCsv(
    @Param('id') workspaceId: string,
    @Body()
    body: {
      actorEmail?: string;
      rows: { email: string; name: string; role: string; amountCents: string; splitBps: number; department?: string }[];
    }
  ) {
    const wsRes = await this.core.query(`SELECT encrypted_dek FROM workspaces WHERE id = $1`, [workspaceId]);
    if (wsRes.rows.length === 0) throw new NotFoundException('Workspace not found');
    const dek = await this.core.crypto.unwrapDekWithMasterKey(this.core.getMasterKey(), new Uint8Array(wsRes.rows[0].encrypted_dek));

    const imported = await this.core.withTenant(workspaceId, async (client) => {
      let count = 0;
      for (const r of body.rows) {
        const email = r.email.trim().toLowerCase();
        const emailHash = this.core.crypto.hashEmailBytes(email);
        const kp = this.core.crypto.deriveElGamalKeypairFromSeed(`ENVEL_DEMO_USER:${email}`, 'ENVEL_USER_KEY_V1');
        const walletAddr = this.core.crypto.deriveSmartWalletAddress(email);

        const uRes = await client.query(
          `INSERT INTO users (email, email_hash, display_name, passkey_wallet_id, elgamal_pubkey)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (email) DO UPDATE SET display_name = COALESCE(users.display_name, EXCLUDED.display_name)
           RETURNING id`,
          [email, this.core.toBytea(emailHash), r.name, walletAddr, this.core.toBytea(this.core.crypto.hexToBytes(kp.publicKeyHex))]
        );

        const encSalary = await this.core.crypto.encryptSalaryText(dek, String(r.amountCents));
        await client.query(
          `INSERT INTO workspace_members (workspace_id, user_id, email, full_name, department, role, encrypted_salary, split_bps, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE')
           ON CONFLICT (workspace_id, email) DO UPDATE SET
             full_name = EXCLUDED.full_name,
             department = EXCLUDED.department,
             role = EXCLUDED.role,
             encrypted_salary = EXCLUDED.encrypted_salary,
             split_bps = EXCLUDED.split_bps`,
          [
            workspaceId,
            uRes.rows[0].id,
            email,
            r.name,
            r.department || 'Core Team',
            r.role || 'EMPLOYEE',
            this.core.toBytea(encSalary),
            r.splitBps ?? 0,
          ]
        );
        count++;
      }

      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'CSV_IMPORTED', 'workspace_members', $1, $3)`,
        [workspaceId, body.actorEmail ?? 'admin@envel.io', JSON.stringify({ count, encryptedAtRest: 'AES-256-GCM DEK' })]
      );
      return count;
    });

    return { ok: true, importedCount: imported };
  }

  @Patch(':id/members/:memberId')
  async updateMember(
    @Param('id') workspaceId: string,
    @Param('memberId') memberId: string,
    @Body() body: { role?: string; splitBps?: number; salaryUsd?: number; status?: string }
  ) {
    const wsRes = await this.core.query(`SELECT encrypted_dek FROM workspaces WHERE id = $1`, [workspaceId]);
    if (wsRes.rows.length === 0) throw new NotFoundException('Workspace not found');
    const dek = await this.core.crypto.unwrapDekWithMasterKey(this.core.getMasterKey(), new Uint8Array(wsRes.rows[0].encrypted_dek));

    return this.core.withTenant(workspaceId, async (client) => {
      let encSalary: Buffer | null = null;
      if (body.salaryUsd !== undefined && body.salaryUsd > 0) {
        encSalary = this.core.toBytea(await this.core.crypto.encryptSalaryText(dek, String(Math.round(body.salaryUsd * 100))));
      }
      await client.query(
        `UPDATE workspace_members
         SET role = COALESCE($1, role),
             split_bps = COALESCE($2, split_bps),
             status = COALESCE($3, status),
             encrypted_salary = COALESCE($4, encrypted_salary)
         WHERE id = $5 AND workspace_id = $6`,
        [body.role ?? null, body.splitBps ?? null, body.status ?? null, encSalary, memberId, workspaceId]
      );
      return { ok: true };
    });
  }

  @Post(':id/fund')
  async fundVault(@Param('id') workspaceId: string, @Body() body: { amountUsd: number; actorEmail?: string }) {
    const cents = Math.round(Number(body.amountUsd || 0) * 100);
    if (cents <= 0) return { ok: false, error: 'Amount must be positive' };

    const res = await this.core.query(
      `UPDATE workspaces SET vault_balance_cents = vault_balance_cents + $1 WHERE id = $2 RETURNING vault_balance_cents, vault_contract_id`,
      [cents, workspaceId]
    );
    if (res.rows.length === 0) throw new NotFoundException('Workspace not found');

    const txHash = this.core.crypto.sha256Hex(`USDC_SAC_DEPOSIT:${workspaceId}:${cents}:${Date.now()}`);
    await this.core.withTenant(workspaceId, async (client) => {
      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'VAULT_FUNDED', 'workspace', $3, $4)`,
        [workspaceId, body.actorEmail ?? 'admin@envel.io', res.rows[0].vault_contract_id, JSON.stringify({ amountUsd: body.amountUsd, txHash })]
      );
    });

    return {
      ok: true,
      vaultBalanceUsd: Number(res.rows[0].vault_balance_cents) / 100,
      txHash,
    };
  }

  @Patch(':id/settings')
  async updateSettings(@Param('id') workspaceId: string, @Body() body: { multisigThreshold?: number; name?: string }) {
    await this.core.query(
      `UPDATE workspaces
       SET multisig_threshold = COALESCE($1, multisig_threshold),
           name = COALESCE($2, name)
       WHERE id = $3`,
      [body.multisigThreshold ?? null, body.name ?? null, workspaceId]
    );
    return { ok: true };
  }
}
