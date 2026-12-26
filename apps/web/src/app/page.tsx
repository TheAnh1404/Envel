'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  Fingerprint,
  Mail,
  Landmark,
  Cpu,
  Layers,
  CheckCircle2,
  Sparkles,
  Globe2,
  FileCheck2,
  Zap,
  ChevronRight,
} from 'lucide-react';

const MOCK_ROWS = [
  { name: 'Linh Nguyen', role: 'Founder / OWNER', usd: '$9,500.00', commit: '02a8f4c1…9d1e', ct: '037bc2…f81a ‖ 024e8d…31b2' },
  { name: 'Minh Tran', role: 'Lead Eng / APPROVER', usd: '$8,200.00', commit: '03c17e92…4b0a', ct: '0291aa…6c20 ‖ 03e4d1…88f4' },
  { name: 'Anh Pham', role: 'Core Dev / ESCROWED', usd: '$6,400.00', commit: '029f53d0…7a11', ct: '0342f8…19c3 ‖ 02aa71…50d9' },
  { name: 'Sofia Chen', role: 'Design / CLAIMED', usd: '$5,800.00', commit: '0311d2b4…e882', ct: '02f09c…aa12 ‖ 037b01…9e4c' },
];

export default function LandingPage() {
  const [xrayPrivate, setXrayPrivate] = useState(true);

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#05060a]">
      {/* Ambient Aurora Lighting */}
      <div className="pointer-events-none fixed inset-0 bg-grid opacity-70" />
      <div className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[520px] rounded-full bg-gradient-to-tr from-indigo-600/20 via-emerald-500/15 to-cyan-500/10 blur-[130px]" />
      <div className="pointer-events-none fixed bottom-0 right-0 w-[600px] h-[400px] rounded-full bg-violet-600/12 blur-[120px]" />

      {/* Glass Floating Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#05060a]/75 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-indigo-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Lock className="w-4 h-4 text-[#05060a]" strokeWidth={2.5} />
            </div>
            <span className="font-display text-xl font-bold tracking-tight">envel</span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              Stellar Soroban
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-zinc-400">
            <a href="#xray" className="hover:text-white transition">Privacy X-Ray</a>
            <a href="#architecture" className="hover:text-white transition">4-Layer Blueprint</a>
            <a href="#flow" className="hover:text-white transition">How it works</a>
            <Link href="/claim/envel-demo-claim-anh-2026" className="hover:text-emerald-300 transition flex items-center gap-1">
              <Mail className="w-3.5 h-3.5" /> Try Claim Link
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 text-sm font-medium text-zinc-300 hover:text-white transition"
            >
              Sign in
            </Link>
            <Link
              href="/login?demo=1"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold bg-white text-[#05060a] hover:bg-emerald-300 transition shadow-lg shadow-white/10"
            >
              Launch App <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-6 pt-20 pb-16">
        <div className="max-w-4xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/[0.04] border border-white/[0.1] text-zinc-300 mb-8"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Non-Custodial • Zero-Knowledge Proofs in Browser • Gasless Fee-Bump Relayer
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 }}
            className="font-display text-5xl sm:text-7xl font-bold tracking-tight leading-[1.04]"
          >
            Pay globally in{' '}
            <span className="text-gradient">total privacy</span>
            <br />
            without touching Web3.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 }}
            className="mt-6 text-lg sm:text-xl text-zinc-400 max-w-2xl mx-auto leading-relaxed"
          >
            Upload a CSV, approve with FaceID, settle on <span className="text-white font-medium">Stellar Soroban</span>.
            Every salary is encrypted client-side with Dual ElGamal &amp; Pedersen ZK proofs —
            invisible on-chain, instantly auditable with a Viewing Key.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18 }}
            className="mt-10 flex flex-wrap items-center justify-center gap-4"
          >
            <Link
              href="/login?demo=1"
              className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] font-semibold text-sm hover:brightness-110 transition shadow-xl shadow-emerald-500/25"
            >
              <Sparkles className="w-4 h-4" /> Explore Live Envel Labs Demo
            </Link>
            <Link
              href="/claim/envel-demo-claim-anh-2026"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full glass-card text-sm font-medium text-white hover:border-white/25 transition"
            >
              <Mail className="w-4 h-4 text-emerald-400" /> Open Employee Magic Claim
            </Link>
          </motion.div>

          {/* Metrics Row */}
          <div className="mt-14 grid grid-cols-2 md:grid-cols-4 gap-4 max-w-3xl mx-auto">
            {[
              { label: 'Plaintext On-Chain', value: '0 Bytes', sub: 'Dual ElGamal + Pedersen' },
              { label: 'Employee Gas Fee', value: '$0.00', sub: 'Fee-Bump Relayer Pool' },
              { label: 'Settlement Speed', value: '~5 sec', sub: 'Stellar Soroban Finality' },
              { label: 'Global Cash-Out', value: '170+ Countries', sub: 'SEP-24 & MoneyGram' },
            ].map((stat) => (
              <div key={stat.label} className="glass-card rounded-2xl p-4 text-left">
                <div className="font-display text-2xl font-bold text-white">{stat.value}</div>
                <div className="text-xs font-medium text-emerald-300 mt-0.5">{stat.label}</div>
                <div className="text-[11px] text-zinc-500 mt-1">{stat.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Privacy X-Ray Section */}
      <section id="xray" className="relative z-10 max-w-6xl mx-auto px-6 py-16">
        <div className="glass-card rounded-3xl p-6 sm:p-8 border-white/[0.1] shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
            <div>
              <div className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-1">
                Interactive Trust Boundary Demo
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold">
                What the blockchain sees vs. what <span className="text-emerald-300">your browser</span> sees
              </h2>
            </div>

            <button
              onClick={() => setXrayPrivate((v) => !v)}
              className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full text-sm font-semibold transition border ${
                xrayPrivate
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300'
              }`}
            >
              {xrayPrivate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {xrayPrivate ? 'Public Ledger View (Encrypted)' : 'Viewing Key Active (Decrypted RAM)'}
            </button>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                  <th className="py-3 pr-4">Team Member</th>
                  <th className="py-3 pr-4">Role / Status</th>
                  <th className="py-3 pr-4">Salary Amount</th>
                  <th className="py-3 pr-4">Pedersen Commitment</th>
                  <th className="py-3">Dual ElGamal Ciphertext</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-sm">
                {MOCK_ROWS.map((row) => (
                  <tr key={row.name} className="hover:bg-white/[0.02] transition">
                    <td className="py-4 pr-4 font-medium text-white">{row.name}</td>
                    <td className="py-4 pr-4">
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-white/[0.05] text-zinc-300 border border-white/[0.08]">
                        {row.role}
                      </span>
                    </td>
                    <td className="py-4 pr-4 font-mono">
                      {xrayPrivate ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-400">
                          <Lock className="w-3.5 h-3.5" /> ENCRYPTED
                        </span>
                      ) : (
                        <span className="text-white font-semibold">{row.usd}</span>
                      )}
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs text-indigo-300">{row.commit}</td>
                    <td className="py-4 font-mono text-xs text-zinc-400">{row.ct}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Curve: <code className="text-zinc-300">secp256r1</code> • Equality Sigma Proof + 32-bit Schnorr OR-Proof Range
            </span>
            <Link href="/dashboard/audit" className="text-emerald-300 hover:underline inline-flex items-center gap-1">
              Test real Viewing Key decryption <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* 4-Layer Architectural Blueprint Bento Grid */}
      <section id="architecture" className="relative z-10 max-w-7xl mx-auto px-6 py-16">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="text-xs font-mono uppercase tracking-widest text-indigo-400 mb-2">
            Engineered From Blueprint
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold">
            Four cryptographically isolated layers
          </h2>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          {[
            {
              layer: 'LAYER 1',
              title: 'Client & Crypto Edge',
              badge: 'Browser RAM Only',
              color: 'from-emerald-500/20 to-cyan-500/10 border-emerald-500/25',
              icon: Cpu,
              points: [
                'WebAuthn Passkey Manager (FaceID / TouchID secp256r1)',
                'Dedicated Web Worker ZK Prover (non-blocking UI thread)',
                'Dual ElGamal encryption for Recipient & Auditor Viewing Key',
                'Client-side PDF Payslip generator with offline QR proof',
              ],
            },
            {
              layer: 'LAYER 2',
              title: 'Off-Chain Services',
              badge: 'NestJS Modular Monolith',
              color: 'from-indigo-500/20 to-violet-500/10 border-indigo-500/25',
              icon: Zap,
              points: [
                'Multi-tenant RBAC + WebAuthn challenge-response auth',
                'Payroll Chunking Orchestrator (auto-split 10–15 items/chunk)',
                'Gasless Fee-Bump Relayer + 24 Channel Account Pool',
                'Soroban RPC Event Indexer & SEP-24 Webhook Async Workers',
              ],
            },
            {
              layer: 'LAYER 3',
              title: 'Data & Audit Storage',
              badge: 'Neon PostgreSQL + RLS',
              color: 'from-cyan-500/20 to-blue-500/10 border-cyan-500/25',
              icon: Layers,
              points: [
                'Row-Level Security strictly isolated by workspace_id',
                'KMS AES-256-GCM Envelope Encryption (per-tenant DEK)',
                'Encrypted PDF Payslip & ZK proof artifact object storage',
                'Zero plaintext salary columns anywhere on-chain or logs',
              ],
            },
            {
              layer: 'LAYER 4',
              title: 'Stellar Soroban On-Chain',
              badge: 'Non-Custodial Rust Contracts',
              color: 'from-violet-500/20 to-fuchsia-500/10 border-violet-500/25',
              icon: ShieldCheck,
              points: [
                'WorkspaceFactoryContract — deploy_v2 isolated company vaults',
                'PayrollVaultContract — M-of-N multisig & revenue split_bps',
                'PasskeyAccountContract — custom __check_auth + 48h recovery',
                'EmailClaimEscrowContract — locked by sha256(email_hash)',
              ],
            },
          ].map((card) => (
            <div key={card.layer} className={`glass-card glass-card-hover rounded-3xl p-7 bg-gradient-to-br ${card.color}`}>
              <div className="flex items-start justify-between mb-5">
                <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center">
                  <card.icon className="w-5 h-5 text-white" />
                </div>
                <span className="text-[11px] font-mono px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.1] text-zinc-300">
                  {card.layer} • {card.badge}
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-white mb-4">{card.title}</h3>
              <ul className="space-y-2.5 text-sm text-zinc-300">
                {card.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Dual Track User Flow */}
      <section id="flow" className="relative z-10 max-w-7xl mx-auto px-6 py-16">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="glass-card rounded-3xl p-7">
            <div className="text-xs font-mono uppercase tracking-widest text-indigo-400 mb-2">Track 1 • Employer</div>
            <h3 className="font-display text-2xl font-bold mb-6">Run confidential payroll in 60 seconds</h3>
            <div className="space-y-4">
              {[
                { icon: Fingerprint, t: 'Create Workspace with Passkey', d: 'Zero passwords. Deploys your isolated Soroban Company Vault.' },
                { icon: FileCheck2, t: 'Upload CSV & Revenue Split', d: 'Salaries & split_bps stay in browser RAM and DEK-encrypted.' },
                { icon: Cpu, t: 'Prove ZK in Browser Workers', d: 'Dual ElGamal + Sigma Equality + 32-bit Range proofs generated locally.' },
                { icon: ShieldCheck, t: 'M-of-N Passkey Approve & Settle', d: 'Co-founders tap FaceID; Fee-Bump relayer settles gaslessly in ~5s.' },
              ].map((step, idx) => (
                <div key={step.t} className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-xs font-mono text-indigo-300 shrink-0">
                    {idx + 1}
                  </div>
                  <div>
                    <div className="font-semibold text-white">{step.t}</div>
                    <div className="text-sm text-zinc-400">{step.d}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-3xl p-7">
            <div className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-2">Track 2 • Employee</div>
            <h3 className="font-display text-2xl font-bold mb-6">Get paid by Email. Cash out anywhere.</h3>
            <div className="space-y-4">
              {[
                { icon: Mail, t: 'Receive Tamper-Proof Email Alert', d: 'Click your short-lived magic link — no seed phrases, no wallets.' },
                { icon: Fingerprint, t: 'One-Click FaceID / TouchID Onboarding', d: 'PasskeyAccountContract deploys gaslessly via our relayer.' },
                { icon: Lock, t: 'Unlock Escrow & Decrypt Locally', d: 'sha256(email_hash) unlocks funds; download QR-verified PDF payslip.' },
                { icon: Landmark, t: 'SEP-24 Bank or MoneyGram Cash-Out', d: 'Withdraw directly to local bank or cash in 170+ countries.' },
              ].map((step, idx) => (
                <div key={step.t} className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xs font-mono text-emerald-300 shrink-0">
                    {idx + 1}
                  </div>
                  <div>
                    <div className="font-semibold text-white">{step.t}</div>
                    <div className="text-sm text-zinc-400">{step.d}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Footer CTA */}
      <footer className="relative z-10 border-t border-white/[0.06] mt-10">
        <div className="max-w-7xl mx-auto px-6 py-12 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <Globe2 className="w-5 h-5 text-emerald-400" />
            <span className="text-sm text-zinc-400">
              Envel Confidential Payroll SaaS • Built on <strong className="text-white">Stellar Soroban</strong> &amp; <strong className="text-white">Neon PostgreSQL RLS</strong>
            </span>
          </div>
          <Link
            href="/login?demo=1"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#05060a] text-sm font-semibold hover:bg-emerald-300 transition"
          >
            Enter Dashboard <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
