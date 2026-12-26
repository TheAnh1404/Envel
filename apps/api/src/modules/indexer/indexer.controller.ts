import { Controller, Get } from '@nestjs/common';
import { CoreService } from '../../common/core.service';

@Controller('indexer')
export class IndexerController {
  private lastRpcCheck: { ok: boolean; latestLedger?: number; checkedAt: string; latencyMs?: number } = {
    ok: false,
    checkedAt: new Date().toISOString(),
  };

  constructor(private readonly core: CoreService) {}

  @Get('status')
  async getStatus() {
    const dbState = await this.core.query(`SELECT * FROM indexer_state WHERE id = 'soroban-testnet-primary'`);

    // Best-effort lightweight live ping to Soroban Testnet RPC (short timeout so UI is instant)
    const now = Date.now();
    if (!this.lastRpcCheck.checkedAt || now - new Date(this.lastRpcCheck.checkedAt).getTime() > 30_000) {
      const start = Date.now();
      try {
        const rpcUrl = process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const resp = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestLedger' }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (resp.ok) {
          const json: any = await resp.json();
          this.lastRpcCheck = {
            ok: true,
            latestLedger: json?.result?.sequence,
            checkedAt: new Date().toISOString(),
            latencyMs: Date.now() - start,
          };
        }
      } catch {
        this.lastRpcCheck = { ok: false, checkedAt: new Date().toISOString(), latencyMs: Date.now() - start };
      }
    }

    return {
      indexer: dbState.rows[0] ?? null,
      sorobanTestnetRpc: this.lastRpcCheck,
      contracts: [
        { name: 'WorkspaceFactoryContract', role: 'deploy_v2 isolated company vault factory', status: 'READY' },
        { name: 'PayrollVaultContract', role: 'Confidential balance, M-of-N multisig, batch ZK verifier', status: 'READY' },
        { name: 'PasskeyAccountContract', role: 'Custom __check_auth secp256r1 + 48h guardian recovery', status: 'READY' },
        { name: 'EmailClaimEscrowContract', role: 'sha256(email_hash) zero-wallet onboarding escrow', status: 'READY' },
      ],
    };
  }
}
