# Envel — Confidential Non-Custodial Payroll SaaS on Stellar Soroban

Envel is a full-stack confidential payroll and revenue-split platform engineered around a 4-layer zero-knowledge architecture on Stellar Soroban and Neon PostgreSQL with Row-Level Security (RLS).

## Architecture Overview

1. **Layer 1 — Client & Crypto Edge (`apps/web`, `packages/crypto`)**
   - Next.js 15 App Router dashboard with dark obsidian + emerald/indigo SaaS aesthetic.
   - Real WebAuthn Passkey manager (`secp256r1` FaceID/TouchID with local secure-enclave fallback).
   - Dedicated Web Worker ZK Prover running **real `secp256r1` cryptography**:
     - Pedersen Commitments (`C = a·G + r·H`) & homomorphic sum check
     - Dual Exponential ElGamal Encryption (Recipient + Auditor Viewing Key) with BSGS decryption
     - Chaum-Pedersen / Fiat-Shamir Sigma Ciphertext Equality Proof
     - 32-bit Bit-Decomposition 1-out-of-2 Schnorr OR-Proof Range Proof
   - Client-side cryptographic PDF payslip generator with embedded verifiable QR code (`jspdf` + `qrcode`).

2. **Layer 2 — Off-Chain Services (`apps/api`)**
   - Modular monolith built with **NestJS 11**.
   - Multi-tenant RBAC, WebAuthn challenge-response auth & JWT sessions.
   - Payroll Chunking Orchestrator (auto-splits batches into 12-item chunks & verifies every ZK proof server-side with zero plaintext).
   - Gasless Fee-Bump Relayer Service with a 24-account channel pool.
   - Soroban RPC Event Indexer & Async Queue service (email magic-link outbox + encrypted artifact storage).
   - Interactive SEP-24 Anchor & MoneyGram Cash-Out / Local Bank off-ramp engine with webhook state progression.

3. **Layer 3 — Data & Audit Storage (`packages/db`)**
   - Neon PostgreSQL with **Row-Level Security (RLS)** enabled across all tenant tables (`app.current_workspace_id`).
   - Per-tenant KMS AES-256-GCM Envelope Encryption (`encrypted_dek` wrapping `workspace_members.encrypted_salary`).
   - Full schema covering: `workspaces`, `users`, `passkey_credentials`, `workspace_members`, `payroll_runs`, `payroll_chunks`, `payroll_items`, `multisig_approvals`, `email_invites`, `payslip_artifacts`, `offramp_sessions`, `relayer_accounts`, `audit_logs`, `webauthn_challenges`, `indexer_state`.

4. **Layer 4 — On-Chain Smart Contracts (`contracts/`)**
   - Rust `#![no_std]` Soroban SDK 22 contracts targeting `wasm32v1-none`:
     - `workspace_factory` (`WorkspaceFactoryContract` — `deploy_v2` isolated vault per tenant)
     - `payroll_vault` (`PayrollVaultContract` — M-of-N multisig, `split_bps`, Dual ElGamal & commitment storage)
     - `passkey_account` (`PasskeyAccountContract` — custom `__check_auth` with `secp256r1_verify` + 48h guardian recovery)
     - `email_claim_escrow` (`EmailClaimEscrowContract` — locked by `sha256(email || ":" || salt)`)

## Quick Start

```bash
# 1. Install / build shared packages & run real ZK crypto tests
npm run build:crypto
npm --workspace=@envel/crypto test

# 2. Migrate & seed Neon PostgreSQL (already executed!)
npm run build:db
npm run db:migrate
npm run db:seed

# 3. Start Backend API (port 4000)
npm run build:api
npm --workspace=@envel/api run start

# 4. Start Trendy Frontend (port 3000)
npm run build:web
npm --workspace=@envel/web run start
```

### Demo Credentials & Links (Seeded Workspace: `Envel Labs`)
- **Dashboard / Instant Role Switcher:** `http://localhost:3000/login?demo=1`
- **Employee Zero-Wallet Magic Claim Link:** `http://localhost:3000/claim/envel-demo-claim-anh-2026`
- **Accountant Viewing Key:** Click **"Load Envel Labs Demo Key"** inside `/dashboard/audit`

### Deployed Stellar Soroban Testnet Contracts (Live & Verified)
Manifest: [`deployments/testnet.json`](deployments/testnet.json)

| Contract | Address | Stellar Expert |
| :--- | :--- | :--- |
| **Envel Labs Vault (`PayrollVaultContract`)** | `CDZYEF32PQSHOFIM2NGILK7KAGNB24Y6VWQLJQJ4B24RT6WIHCGI2FG7` | [View](https://stellar.expert/explorer/testnet/contract/CDZYEF32PQSHOFIM2NGILK7KAGNB24Y6VWQLJQJ4B24RT6WIHCGI2FG7) |
| **Workspace Factory (`WorkspaceFactoryContract`)** | `CB6E23F32JWBDT2NWREKP3BKZIL7ACDK4NJ3UWG5QKQP74XIOJDSRE5R` | [View](https://stellar.expert/explorer/testnet/contract/CB6E23F32JWBDT2NWREKP3BKZIL7ACDK4NJ3UWG5QKQP74XIOJDSRE5R) |
| **Email Claim Escrow (`EmailClaimEscrowContract`)** | `CDOGOSZ6T53HTEIIU4QO73PIJAQXB6OFKDRJKK4WCFRIA5YFTGI4T5TQ` | [View](https://stellar.expert/explorer/testnet/contract/CDOGOSZ6T53HTEIIU4QO73PIJAQXB6OFKDRJKK4WCFRIA5YFTGI4T5TQ) |
| **Passkey Account Ref (`PasskeyAccountContract`)** | `CCOLJPQQUQIX6SUK373BHNJLPZ74HQN3PNQI5BGQLDXEW2RMWQBRGRU4` | [View](https://stellar.expert/explorer/testnet/contract/CCOLJPQQUQIX6SUK373BHNJLPZ74HQN3PNQI5BGQLDXEW2RMWQBRGRU4) |
| **Test USDC SAC** | `CDQMPRISMMN5HABV7AJEDXK3BGO5TPCWXWUARNDBBKCG6NOZFFNPUID5` | [View](https://stellar.expert/explorer/testnet/contract/CDQMPRISMMN5HABV7AJEDXK3BGO5TPCWXWUARNDBBKCG6NOZFFNPUID5) |

### Building Soroban WASM Contracts
This Windows machine does not have MSVC `link.exe` Build Tools installed, so host proc-macro scripts cannot compile locally. To build the `.wasm` artifacts, install Visual Studio Build Tools (C++ workload) or run in Linux / WSL / CI:
```bash
cargo build --manifest-path contracts/Cargo.toml --target wasm32v1-none --release
```

## Docker & CI/CD

### Run with Docker Compose (using Neon Cloud `.env`)
```bash
docker compose up --build -d
```

### Run with Docker Compose (offline local PostgreSQL 16)
```bash
docker compose --profile local-db up --build -d
```

### Automated GitHub Actions Pipelines
- **CI (`.github/workflows/ci.yml`)**: On every push & PR to `main`:
  1. Builds `@envel/crypto` & `@envel/db` and runs the real `secp256r1` ZK + KMS unit test suite.
  2. Builds `@envel/api` (NestJS 11) and `@envel/web` (Next.js 15 standalone).
  3. Compiles all 4 **Stellar Soroban Rust smart contracts** to release `.wasm` (`wasm32v1-none`) and uploads artifacts.
  4. Validates `docker-compose.yml`, builds both Docker images, and smoke-tests live container healthchecks.
- **CD (`.github/workflows/cd.yml`)**: On push to `main` or version tags (`v*`), builds and publishes `envel-api` and `envel-web` images to GitHub Container Registry (`ghcr.io`).
