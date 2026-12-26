import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { getPool, closePool } from './index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../../../.env') });

async function migrate() {
  const schemaPath = resolve(__dirname, '../schema.sql');
  const sql = readFileSync(schemaPath, 'utf8');
  const pool = getPool();

  console.log('[DB] Connecting to PostgreSQL (Neon)...');
  const ping = await pool.query('SELECT current_database() AS db, version() AS ver');
  console.log(`[DB] Connected to "${ping.rows[0].db}"`);

  console.log('[DB] Applying schema.sql with Row-Level Security...');
  await pool.query(sql);

  const tables = await pool.query(`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);
  console.log(`[DB] Migration complete! Active tables (${tables.rows.length}):`);
  console.log('     ' + tables.rows.map((r: { tablename: string }) => r.tablename).join(', '));
  await closePool();
}

migrate().catch(async (err) => {
  console.error('[DB] Migration failed:', err);
  await closePool();
  process.exit(1);
});
