import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

// Dynamic ESM bridge for @envel/db & @envel/crypto under Node 24
export type DbModule = typeof import('@envel/db');
export type CryptoModule = typeof import('@envel/crypto');

const importDynamic = new Function('specifier', 'return import(specifier)') as <T>(s: string) => Promise<T>;

@Injectable()
export class CoreService implements OnModuleInit, OnModuleDestroy {
  public db!: DbModule;
  public crypto!: CryptoModule;
  public pool!: Pool;

  async onModuleInit() {
    this.db = await importDynamic<DbModule>('@envel/db');
    this.crypto = await importDynamic<CryptoModule>('@envel/crypto');
    this.pool = this.db.getPool(process.env.DATABASE_URL);
  }

  async onModuleDestroy() {
    if (this.db) {
      await this.db.closePool();
    }
  }

  async withTenant<T>(workspaceId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.db.withTenant(this.pool, workspaceId, fn);
  }

  async query(text: string, params?: unknown[]) {
    return this.pool.query(text, params);
  }

  getMasterKey(): string {
    const key = process.env.KMS_MASTER_KEY;
    if (!key || key.length !== 64) {
      throw new Error('KMS_MASTER_KEY must be a 64-char hex string');
    }
    return key;
  }

  toBytea(bytes: Uint8Array): Buffer {
    return Buffer.from(bytes);
  }

  bytesToHex(buf: Buffer | Uint8Array | null | undefined): string {
    if (!buf) return '';
    return Buffer.from(buf).toString('hex');
  }
}
