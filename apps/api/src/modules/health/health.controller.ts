import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { CoreService } from '../../common/core.service';

@Controller('health')
export class HealthController {
  constructor(private readonly core: CoreService) {}

  @Get()
  async getHealth() {
    try {
      const dbCheck = await this.core.query(`SELECT current_database() AS db, now() AS ts`);
      const counts = await this.core.query(`
        SELECT
          (SELECT count(*)::int FROM workspaces) AS workspaces,
          (SELECT count(*)::int FROM workspace_members) AS members,
          (SELECT count(*)::int FROM payroll_runs) AS payroll_runs,
          (SELECT count(*)::int FROM payroll_items) AS payroll_items,
          (SELECT count(*)::int FROM relayer_accounts) AS relayer_accounts,
          (SELECT count(*)::int FROM offramp_sessions) AS offramp_sessions,
          (SELECT count(*)::int FROM email_invites) AS email_invites
      `);
      const indexer = await this.core.query(`SELECT * FROM indexer_state WHERE id = 'soroban-testnet-primary'`);

      return {
        status: 'HEALTHY',
        service: 'envel-api-modular-monolith',
        timestamp: dbCheck.rows[0].ts,
        layers: {
          layer1_client: { zkCurve: 'secp256r1', prover: 'WebWorker Dual-ElGamal + Sigma Equality + 32-bit Range' },
          layer2_api: { status: 'UP', modularMonolith: 'NestJS 11' },
          layer3_database: { status: 'CONNECTED', database: dbCheck.rows[0].db, rlsEnabled: true },
          layer4_stellar: {
            network: process.env.STELLAR_NETWORK || 'testnet',
            rpcUrl: process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org',
            contracts: ['WorkspaceFactoryContract', 'PayrollVaultContract', 'PasskeyAccountContract', 'EmailClaimEscrowContract'],
            indexer: indexer.rows[0] ?? null,
          },
        },
        metrics: counts.rows[0],
      };
    } catch (err: any) {
      throw new ServiceUnavailableException({
        status: 'DEGRADED',
        service: 'envel-api-modular-monolith',
        database: 'UNREACHABLE',
        error: err?.message || 'Database health check failed',
      });
    }
  }

  @Get('live')
  getLiveness() {
    return { status: 'ALIVE', uptimeSeconds: Math.floor(process.uptime()) };
  }
}
