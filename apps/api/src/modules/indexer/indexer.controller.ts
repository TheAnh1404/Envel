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

    const factoryId = process.env.WORKSPACE_FACTORY_CONTRACT_ID || 'CB6E23F32JWBDT2NWREKP3BKZIL7ACDK4NJ3UWG5QKQP74XIOJDSRE5R';
    const vaultId = process.env.ENVEL_LABS_VAULT_CONTRACT_ID || 'CDZYEF32PQSHOFIM2NGILK7KAGNB24Y6VWQLJQJ4B24RT6WIHCGI2FG7';
    const passkeyId = process.env.PASSKEY_ACCOUNT_CONTRACT_ID || 'CCOLJPQQUQIX6SUK373BHNJLPZ74HQN3PNQI5BGQLDXEW2RMWQBRGRU4';
    const escrowId = process.env.EMAIL_CLAIM_ESCROW_CONTRACT_ID || 'CDOGOSZ6T53HTEIIU4QO73PIJAQXB6OFKDRJKK4WCFRIA5YFTGI4T5TQ';
    const usdcSacId = process.env.USDC_SAC_CONTRACT_ID || 'CDQMPRISMMN5HABV7AJEDXK3BGO5TPCWXWUARNDBBKCG6NOZFFNPUID5';
    const exp = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;

    return {
      indexer: dbState.rows[0] ?? null,
      sorobanTestnetRpc: this.lastRpcCheck,
      contracts: [
        { name: 'WorkspaceFactoryContract', role: 'deploy_v2 isolated company vault factory', status: 'DEPLOYED', contractId: factoryId, explorerUrl: exp(factoryId) },
        { name: 'PayrollVaultContract (Envel Labs)', role: 'Confidential balance, M-of-N multisig, batch ZK verifier', status: 'DEPLOYED', contractId: vaultId, explorerUrl: exp(vaultId) },
        { name: 'PasskeyAccountContract', role: 'Custom __check_auth secp256r1 + 48h guardian recovery', status: 'DEPLOYED', contractId: passkeyId, explorerUrl: exp(passkeyId) },
        { name: 'EmailClaimEscrowContract', role: 'sha256(email_hash) zero-wallet onboarding escrow', status: 'DEPLOYED', contractId: escrowId, explorerUrl: exp(escrowId) },
        { name: 'Test USDC SAC', role: 'Soroban Asset Contract for confidential vault deposits', status: 'DEPLOYED', contractId: usdcSacId, explorerUrl: exp(usdcSacId) },
      ],
    };
  }
}
