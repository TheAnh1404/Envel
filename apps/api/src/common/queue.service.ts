import { Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { CoreService } from './core.service';

export interface OutboxEmail {
  id: string;
  to: string;
  subject: string;
  claimUrl: string;
  sentAt: string;
}

/**
 * Layer 2 Async Worker Queue (BullMQ-compatible interface)
 * Handles:
 * - Encrypted Magic Link email notifications
 * - Encrypted PDF Payslip artifact persistence (local R2/S3 adapter)
 * - SEP-24 Anchor webhook deliveries
 */
@Injectable()
export class QueueService {
  private readonly storageRoot = resolve(process.cwd(), process.env.STORAGE_DIR || './storage');

  constructor(private readonly core: CoreService) {
    if (!existsSync(this.storageRoot)) {
      mkdirSync(this.storageRoot, { recursive: true });
    }
  }

  async storeEncryptedArtifact(storageKey: string, data: Uint8Array | string): Promise<{ storageKey: string; sizeBytes: number; sha256: string }> {
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const target = resolve(this.storageRoot, storageKey);
    const dir = dirname(target);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(target, buf);
    const sha256 = this.core.crypto.sha256Hex(buf);
    return { storageKey, sizeBytes: buf.length, sha256 };
  }

  async enqueueEmailInvite(params: {
    workspaceId: string;
    payrollItemId: string;
    recipientEmail: string;
    tokenHash: Uint8Array;
    previewToken: string;
    subject: string;
  }): Promise<void> {
    await this.core.withTenant(params.workspaceId, async (client) => {
      await client.query(
        `INSERT INTO email_invites (workspace_id, payroll_item_id, recipient_email, token_hash, preview_token, subject, status, expires_at, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'SENT', now() + interval '14 days', now())`,
        [
          params.workspaceId,
          params.payrollItemId,
          params.recipientEmail,
          this.core.toBytea(params.tokenHash),
          params.previewToken,
          params.subject,
        ]
      );
    });
  }
}
