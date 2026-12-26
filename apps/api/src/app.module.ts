import { Module } from '@nestjs/common';
import { CoreService } from './common/core.service';
import { QueueService } from './common/queue.service';
import { TokenAndEventsService } from './common/token-events.service';
import { HealthController } from './modules/health/health.controller';
import { AuthController } from './modules/auth/auth.controller';
import { WorkspacesController } from './modules/workspaces/workspaces.controller';
import { PayrollController } from './modules/payroll/payroll.controller';
import { ClaimsController } from './modules/claims/claims.controller';
import { AuditController } from './modules/audit/audit.controller';
import { RelayerController } from './modules/relayer/relayer.service';
import { IndexerController } from './modules/indexer/indexer.controller';
import { RampController } from './modules/ramp/ramp.controller';

@Module({
  controllers: [
    HealthController,
    AuthController,
    WorkspacesController,
    PayrollController,
    ClaimsController,
    AuditController,
    RelayerController,
    IndexerController,
    RampController,
  ],
  providers: [CoreService, QueueService, TokenAndEventsService, RelayerController],
})
export class AppModule {}
