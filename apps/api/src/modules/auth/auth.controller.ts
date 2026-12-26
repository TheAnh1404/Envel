import { Body, Controller, Get, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { CoreService } from '../../common/core.service';
import { TokenAndEventsService } from '../../common/token-events.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly core: CoreService,
    private readonly tokens: TokenAndEventsService
  ) {}

  @Post('challenge')
  async createChallenge(@Body() body: { email?: string; purpose?: string }) {
    const challengeBytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(challengeBytes);
    const challenge = Buffer.from(challengeBytes).toString('base64url');

    await this.core.query(
      `INSERT INTO webauthn_challenges (email, challenge, purpose, expires_at)
       VALUES ($1, $2, $3, now() + interval '5 minutes')`,
      [body.email?.toLowerCase() ?? null, challenge, body.purpose ?? 'AUTH']
    );

    return {
      challenge,
      rp: { name: 'Envel Confidential Payroll', id: 'localhost' },
      timeout: 60000,
    };
  }

  @Post('demo-session')
  async createDemoSession(@Body() body: { email?: string; role?: 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE' }) {
    const wsRes = await this.core.query(`SELECT id, name, slug, vault_contract_id, multisig_threshold FROM workspaces WHERE slug = 'envel-labs' LIMIT 1`);
    if (wsRes.rows.length === 0) {
      throw new UnauthorizedException('Demo workspace not seeded. Run npm run db:seed');
    }
    const ws = wsRes.rows[0];

    const emailByRole: Record<string, string> = {
      OWNER: 'linh.nguyen@envel.io',
      APPROVER: 'minh.tran@envel.io',
      ACCOUNTANT: 'hoang.le@envel.io',
      EMPLOYEE: 'sofia.chen@envel.io',
    };
    const targetEmail = (body.email ?? emailByRole[body.role ?? 'OWNER'] ?? 'linh.nguyen@envel.io').toLowerCase();

    const userRes = await this.core.query(
      `SELECT u.id, u.email, u.display_name, u.passkey_wallet_id, u.elgamal_pubkey, wm.role
       FROM users u
       LEFT JOIN workspace_members wm ON wm.user_id = u.id AND wm.workspace_id = $2
       WHERE u.email = $1
       LIMIT 1`,
      [targetEmail, ws.id]
    );
    if (userRes.rows.length === 0) {
      throw new UnauthorizedException(`Demo user ${targetEmail} not found`);
    }
    const u = userRes.rows[0];
    const role = (u.role ?? body.role ?? 'OWNER') as 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE';
    const token = this.tokens.signToken({
      sub: u.id,
      email: u.email,
      displayName: u.display_name || u.email.split('@')[0],
      workspaceId: ws.id,
      role,
      walletAddress: u.passkey_wallet_id,
    });

    return {
      token,
      user: {
        id: u.id,
        email: u.email,
        displayName: u.display_name,
        role,
        walletAddress: u.passkey_wallet_id,
        elgamalPubkeyHex: this.core.bytesToHex(u.elgamal_pubkey),
      },
      workspace: {
        id: ws.id,
        name: ws.name,
        slug: ws.slug,
        vaultContractId: ws.vault_contract_id,
        multisigThreshold: ws.multisig_threshold,
      },
    };
  }

  @Post('register-passkey')
  async registerPasskey(
    @Body()
    body: {
      email: string;
      displayName?: string;
      workspaceName?: string;
      credentialId: string;
      secp256r1PubkeyHex: string;
      elgamalPubkeyHex: string;
      auditorPubkeyHex?: string;
    }
  ) {
    const email = body.email.trim().toLowerCase();
    const emailHash = this.core.crypto.hashEmailBytes(email);
    const walletAddr = this.core.crypto.deriveSmartWalletAddress(email + ':' + body.credentialId);

    const userRes = await this.core.query(
      `INSERT INTO users (email, email_hash, display_name, passkey_wallet_id, elgamal_pubkey, credential_id, secp256r1_pubkey, sign_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
       ON CONFLICT (email) DO UPDATE SET
         display_name = COALESCE(EXCLUDED.display_name, users.display_name),
         elgamal_pubkey = EXCLUDED.elgamal_pubkey,
         credential_id = EXCLUDED.credential_id,
         secp256r1_pubkey = EXCLUDED.secp256r1_pubkey,
         sign_count = users.sign_count + 1
       RETURNING id, email, display_name, passkey_wallet_id`,
      [
        email,
        this.core.toBytea(emailHash),
        body.displayName || email.split('@')[0],
        walletAddr,
        this.core.toBytea(this.core.crypto.hexToBytes(body.elgamalPubkeyHex)),
        body.credentialId,
        this.core.toBytea(this.core.crypto.hexToBytes(body.secp256r1PubkeyHex)),
      ]
    );
    const user = userRes.rows[0];

    await this.core.query(
      `INSERT INTO passkey_credentials (user_id, credential_id, secp256r1_pubkey, device_label, sign_count)
       VALUES ($1, $2, $3, 'WebAuthn Passkey', 1)
       ON CONFLICT (credential_id) DO UPDATE SET sign_count = passkey_credentials.sign_count + 1`,
      [user.id, body.credentialId, this.core.toBytea(this.core.crypto.hexToBytes(body.secp256r1PubkeyHex))]
    );

    // Check existing workspace membership, otherwise auto-create isolated workspace vault
    let wsRes = await this.core.query(
      `SELECT w.id, w.name, w.slug, w.vault_contract_id, w.multisig_threshold, wm.role
       FROM workspaces w
       JOIN workspace_members wm ON wm.workspace_id = w.id
       WHERE wm.user_id = $1 OR wm.email = $2
       LIMIT 1`,
      [user.id, email]
    );

    let workspace: any;
    let role: 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE' = 'OWNER';

    if (wsRes.rows.length > 0) {
      workspace = wsRes.rows[0];
      role = wsRes.rows[0].role;
    } else {
      const name = body.workspaceName?.trim() || `${user.display_name}'s Team`;
      const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now().toString(36).slice(-4)}`;
      const dek = await this.core.crypto.generateDek();
      const wrappedDek = await this.core.crypto.wrapDekWithMasterKey(this.core.getMasterKey(), dek);
      const vaultId = this.core.crypto.deriveDeterministicVaultId(slug, body.credentialId);
      const audPub = body.auditorPubkeyHex || body.elgamalPubkeyHex;

      const created = await this.core.query(
        `INSERT INTO workspaces (name, slug, vault_contract_id, vault_balance_cents, auditor_pubkey, encrypted_dek, multisig_threshold, plan_tier)
         VALUES ($1, $2, $3, $4, $5, $6, 1, 'GROWTH')
         RETURNING id, name, slug, vault_contract_id, multisig_threshold`,
        [
          name,
          slug,
          vaultId,
          10000000, // $100,000 demo vault credit
          this.core.toBytea(this.core.crypto.hexToBytes(audPub)),
          this.core.toBytea(wrappedDek),
        ]
      );
      workspace = created.rows[0];

      const encSalary = await this.core.crypto.encryptSalaryText(dek, '500000');
      await this.core.withTenant(workspace.id, async (client) => {
        await client.query(
          `INSERT INTO workspace_members (workspace_id, user_id, email, full_name, department, role, encrypted_salary, split_bps, status)
           VALUES ($1, $2, $3, $4, 'Executive', 'OWNER', $5, 10000, 'ACTIVE')`,
          [workspace.id, user.id, email, user.display_name, this.core.toBytea(encSalary)]
        );
        await client.query(
          `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
           VALUES ($1, $2, 'VAULT_DEPLOYED', 'workspace', $3, $4)`,
          [workspace.id, email, vaultId, JSON.stringify({ contract: 'WorkspaceFactoryContract.deploy_v2', zeroPassword: true })]
        );
      });
    }

    const token = this.tokens.signToken({
      sub: user.id,
      email: user.email,
      displayName: user.display_name,
      workspaceId: workspace.id,
      role,
      walletAddress: user.passkey_wallet_id,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        role,
        walletAddress: user.passkey_wallet_id,
        elgamalPubkeyHex: body.elgamalPubkeyHex,
      },
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        vaultContractId: workspace.vault_contract_id,
        multisigThreshold: workspace.multisig_threshold,
      },
    };
  }

  @Get('me')
  async me(@Headers('authorization') authHeader?: string) {
    const token = authHeader?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('Missing session token');
    const session = this.tokens.verifyToken(token);
    if (!session) throw new UnauthorizedException('Invalid or expired session token');

    const wsRes = await this.core.query(
      `SELECT id, name, slug, vault_contract_id, vault_balance_cents, auditor_pubkey, multisig_threshold, plan_tier
       FROM workspaces WHERE id = $1`,
      [session.workspaceId]
    );
    const ws = wsRes.rows[0];
    return {
      session,
      workspace: ws
        ? {
            id: ws.id,
            name: ws.name,
            slug: ws.slug,
            vaultContractId: ws.vault_contract_id,
            vaultBalanceUsd: Number(ws.vault_balance_cents) / 100,
            auditorPubkeyHex: this.core.bytesToHex(ws.auditor_pubkey),
            multisigThreshold: ws.multisig_threshold,
            planTier: ws.plan_tier,
          }
        : null,
    };
  }
}
