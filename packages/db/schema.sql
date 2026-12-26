-- Envel Multi-Tenant Confidential Payroll SaaS Schema (Layer 3)
-- Enforces Row-Level Security (RLS) by workspace_id = current_setting('app.current_workspace_id', true)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enum types
DO $$ BEGIN
  CREATE TYPE member_role AS ENUM ('OWNER', 'APPROVER', 'ACCOUNTANT', 'EMPLOYEE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE payroll_run_type AS ENUM ('RECURRING', 'MILESTONE', 'REVENUE_SPLIT');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 1. workspaces (Tenant Root)
CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  vault_contract_id text NOT NULL,
  vault_balance_cents bigint NOT NULL DEFAULT 0,
  auditor_pubkey bytea NOT NULL,
  encrypted_dek bytea NOT NULL,
  multisig_threshold smallint NOT NULL DEFAULT 1,
  plan_tier text NOT NULL DEFAULT 'GROWTH',
  currency text NOT NULL DEFAULT 'USDC',
  network text NOT NULL DEFAULT 'testnet',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. users (Identity & Passkey Wallets)
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  email_hash bytea NOT NULL UNIQUE,
  display_name text,
  passkey_wallet_id text,
  elgamal_pubkey bytea,
  credential_id text,
  secp256r1_pubkey bytea,
  sign_count bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2b. passkey_credentials (multi-device WebAuthn Passkeys per user)
CREATE TABLE IF NOT EXISTS passkey_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,
  secp256r1_pubkey bytea NOT NULL,
  transports text[] DEFAULT ARRAY['internal']::text[],
  device_label text DEFAULT 'Passkey Device',
  sign_count bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. workspace_members (Junction / RLS-Scoped)
CREATE TABLE IF NOT EXISTS workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  email text NOT NULL,
  full_name text NOT NULL,
  department text NOT NULL DEFAULT 'Core Team',
  role member_role NOT NULL DEFAULT 'EMPLOYEE',
  encrypted_salary bytea NOT NULL,
  split_bps integer NOT NULL DEFAULT 0 CHECK (split_bps >= 0 AND split_bps <= 10000),
  status text NOT NULL DEFAULT 'ACTIVE',
  elgamal_pubkey_override bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, email)
);

-- 4. payroll_runs (Batch Root)
CREATE TABLE IF NOT EXISTS payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_type payroll_run_type NOT NULL DEFAULT 'RECURRING',
  period_label text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT', -- DRAFT -> PENDING_APPROVAL -> SIGNED -> PROVED -> SUBMITTED -> CONFIRMED
  total_commitment_hex text,
  batch_hash_hex text,
  required_approvals smallint NOT NULL DEFAULT 1,
  item_count integer NOT NULL DEFAULT 0,
  chunk_count integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);

-- 5. payroll_chunks (Auto-split 10-15 items/chunk for Soroban budget)
CREATE TABLE IF NOT EXISTS payroll_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payroll_run_id uuid NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL,
  batch_id_hex text NOT NULL,
  tx_hash text,
  ledger_seq bigint,
  fee_bump_account text,
  status text NOT NULL DEFAULT 'PENDING', -- PENDING -> SUBMITTED -> CONFIRMED -> FAILED
  item_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);

-- 6. payroll_items (Zero Plaintext On-Chain Items — Ciphertexts & Commitments Only!)
CREATE TABLE IF NOT EXISTS payroll_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payroll_run_id uuid NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  chunk_id uuid REFERENCES payroll_chunks(id) ON DELETE SET NULL,
  member_id uuid NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE,
  commitment_hex text NOT NULL,
  recipient_ciphertext bytea NOT NULL,
  auditor_ciphertext bytea NOT NULL,
  email_hash bytea NOT NULL,
  claim_token_hash bytea,
  claim_status text NOT NULL DEFAULT 'ESCROWED', -- ESCROWED -> CLAIMED -> SETTLED
  zk_proof_json jsonb NOT NULL,
  proof_verified boolean NOT NULL DEFAULT false,
  claimed_at timestamptz,
  claimed_by_wallet text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. multisig_approvals (M-of-N Passkey Signatures)
CREATE TABLE IF NOT EXISTS multisig_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payroll_run_id uuid NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  approver_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  approver_email text NOT NULL,
  passkey_signature_hex text NOT NULL,
  challenge_hex text NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payroll_run_id, approver_email)
);

-- 8. email_invites (Encrypted Magic Link Outbox)
CREATE TABLE IF NOT EXISTS email_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payroll_item_id uuid REFERENCES payroll_items(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  preview_token text, -- demo preview token so user can test claim link immediately without SMTP
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'QUEUED', -- QUEUED -> SENT -> CLAIMED -> EXPIRED
  expires_at timestamptz NOT NULL,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. payslip_artifacts (S3/R2 Encrypted PDF Payslips & Audit Proof Metadata)
CREATE TABLE IF NOT EXISTS payslip_artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payroll_item_id uuid NOT NULL REFERENCES payroll_items(id) ON DELETE CASCADE,
  storage_key text NOT NULL,
  sha256_hex text NOT NULL,
  qr_payload_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. offramp_sessions (SEP-24 Anchor & MoneyGram Cash-Out / Bank)
CREATE TABLE IF NOT EXISTS offramp_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  payroll_item_id uuid REFERENCES payroll_items(id) ON DELETE SET NULL,
  anchor_domain text NOT NULL DEFAULT 'testanchor.stellar.org',
  rail text NOT NULL, -- BANK_TRANSFER | MONEYGRAM_CASH | HOLD_USDC
  destination_label text NOT NULL,
  country_code text NOT NULL DEFAULT 'VN',
  fiat_currency text NOT NULL DEFAULT 'VND',
  amount_usdc numeric(18, 2) NOT NULL,
  estimated_fiat numeric(18, 2) NOT NULL,
  fee_usdc numeric(18, 2) NOT NULL DEFAULT 0.25,
  status text NOT NULL DEFAULT 'INTERACTIVE_READY', -- INTERACTIVE_READY -> PENDING_ANCHOR -> PROCESSING -> COMPLETED
  reference_code text NOT NULL,
  sep24_tx_id text NOT NULL,
  webhook_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 11. relayer_accounts (Channel Account Pool for Gasless Fee-Bump Relayer)
CREATE TABLE IF NOT EXISTS relayer_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_key text NOT NULL UNIQUE,
  sequence_number bigint NOT NULL DEFAULT 1,
  xlm_balance numeric(18, 4) NOT NULL DEFAULT 500.0000,
  status text NOT NULL DEFAULT 'IDLE', -- IDLE | LOCKED | LOW_BALANCE
  tx_sponsored_count integer NOT NULL DEFAULT 0,
  last_used_at timestamptz
);

-- 12. audit_logs (Immutable Audit Trail)
CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 13. webauthn_challenges
CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  challenge text NOT NULL UNIQUE,
  purpose text NOT NULL DEFAULT 'AUTH',
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 14. indexer_state (Stellar Soroban Event Indexer Cursor)
CREATE TABLE IF NOT EXISTS indexer_state (
  id text PRIMARY KEY,
  last_ledger_seq bigint NOT NULL DEFAULT 0,
  events_indexed bigint NOT NULL DEFAULT 0,
  last_poll_at timestamptz,
  status text NOT NULL DEFAULT 'HEALTHY'
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_members_ws ON workspace_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_runs_ws ON payroll_runs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chunks_run ON payroll_chunks(payroll_run_id);
CREATE INDEX IF NOT EXISTS idx_items_ws_run ON payroll_items(workspace_id, payroll_run_id);
CREATE INDEX IF NOT EXISTS idx_items_email_hash ON payroll_items(email_hash);
CREATE INDEX IF NOT EXISTS idx_audit_ws ON audit_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_offramp_ws ON offramp_sessions(workspace_id, created_at DESC);

-- Enable Row-Level Security (RLS) on tenant-scoped tables
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE multisig_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE payslip_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE offramp_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Policies (allow access matching app.current_workspace_id; when unset for system/migration queries, owner bypasses unless FORCE RLS)
DO $$
DECLARE
  tbl text;
  tbls text[] := ARRAY[
    'workspace_members', 'payroll_runs', 'payroll_chunks', 'payroll_items',
    'multisig_approvals', 'email_invites', 'payslip_artifacts',
    'offramp_sessions', 'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tbls LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON %I USING (current_setting(''app.current_workspace_id'', true) IS NULL OR current_setting(''app.current_workspace_id'', true) = '''' OR workspace_id = NULLIF(current_setting(''app.current_workspace_id'', true), '''')::uuid)',
      tbl, tbl
    );
  END LOOP;
END $$;
