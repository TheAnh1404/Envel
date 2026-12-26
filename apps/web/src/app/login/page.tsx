'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Fingerprint,
  Lock,
  Sparkles,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  UserCheck,
  KeyRound,
  Copy,
  Download,
  Check,
} from 'lucide-react';
import { generateElGamalKeypair } from '@envel/crypto';
import { apiFetch, saveSession } from '@/lib/api';
import { createOrDerivePasskey } from '@/lib/passkey';

interface BackupKeyData {
  workspaceName: string;
  vaultContractId: string;
  auditorPublicKeyHex: string;
  auditorPrivateKeyHex: string;
}

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backupKey, setBackupKey] = useState<BackupKeyData | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleDemoRole(role: 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE', redirect = '/dashboard') {
    setError(null);
    setLoading(role);
    try {
      const res = await apiFetch('/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      saveSession(res);
      router.push(redirect);
    } catch (e: any) {
      setError(e.message || 'Could not start demo session');
    } finally {
      setLoading(null);
    }
  }

  async function handlePasskeyRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes('@')) {
      setError('Please enter a valid work email address');
      return;
    }
    setError(null);
    setLoading('PASSKEY');
    try {
      const ch = await apiFetch('/auth/challenge', {
        method: 'POST',
        body: JSON.stringify({ email, purpose: 'REGISTER_OR_LOGIN' }),
      });
      const pk = await createOrDerivePasskey(email, ch.challenge);
      // Generate dedicated Auditor Viewing Keypair in browser RAM (private key never leaves device!)
      const auditorKp = generateElGamalKeypair();

      const res = await apiFetch('/auth/register-passkey', {
        method: 'POST',
        body: JSON.stringify({
          email,
          displayName: email.split('@')[0],
          workspaceName: workspaceName || undefined,
          credentialId: pk.credentialId,
          secp256r1PubkeyHex: pk.secp256r1PubkeyHex,
          elgamalPubkeyHex: pk.elgamalPubkeyHex,
          auditorPubkeyHex: auditorKp.publicKeyHex,
        }),
      });
      saveSession(res);

      // Prompt user to back up their newly generated Viewing Key if new workspace created
      if (workspaceName.trim().length > 0) {
        setBackupKey({
          workspaceName: res.workspace.name,
          vaultContractId: res.workspace.vaultContractId,
          auditorPublicKeyHex: auditorKp.publicKeyHex,
          auditorPrivateKeyHex: auditorKp.privateKeyHex,
        });
      } else {
        router.push('/dashboard');
      }
    } catch (err: any) {
      setError(err.message || 'Passkey setup failed');
    } finally {
      setLoading(null);
    }
  }

  function handleCopyKey() {
    if (!backupKey) return;
    navigator.clipboard.writeText(backupKey.auditorPrivateKeyHex);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadKeyfile() {
    if (!backupKey) return;
    const blob = new Blob([JSON.stringify({ ...backupKey, createdAt: new Date().toISOString(), warning: 'Keep secret! Never share on-chain or with unauthorized staff.' }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `envel-viewing-key-${backupKey.workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-[#05060a] bg-grid flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <div className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[700px] h-[420px] rounded-full bg-emerald-500/12 blur-[120px]" />

      <div className="w-full max-w-4xl relative z-10">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white mb-6 transition">
          <ArrowLeft className="w-4 h-4" /> Back to Envel
        </Link>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Passwordless Passkey Sign Up / Login */}
          <div className="glass-card rounded-3xl p-8">
            <div className="flex items-center gap-2.5 mb-6">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-indigo-500 flex items-center justify-center">
                <Lock className="w-4 h-4 text-[#05060a]" strokeWidth={2.5} />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold leading-none">envel</h1>
                <p className="text-[11px] font-mono text-emerald-400 mt-0.5">PASSWORDLESS WEBAUTHN</p>
              </div>
            </div>

            <h2 className="font-display text-xl font-semibold text-white">Create or unlock workspace</h2>
            <p className="text-sm text-zinc-400 mt-1 mb-6">
              Uses FaceID / TouchID (secp256r1 Passkey) to deploy your isolated Soroban Company Vault.
            </p>

            <form onSubmit={handlePasskeyRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founder@company.io"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-400/60 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
                  Workspace Name (new tenants)
                </label>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Global Ltd"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-400/60 transition"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading !== null}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] font-semibold text-sm hover:brightness-110 transition disabled:opacity-60"
              >
                {loading === 'PASSKEY' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Fingerprint className="w-4 h-4" />
                )}
                Continue with FaceID / Passkey
              </button>
            </form>

            <div className="mt-5 flex items-center gap-2 text-xs text-zinc-500">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Private keys &amp; Auditor Viewing Keys stay strictly in your browser RAM.</span>
            </div>
          </div>

          {/* Instant Seeded Demo Workspace Switcher */}
          <div className={`glass-card rounded-3xl p-8 flex flex-col justify-between ${params.get('demo') ? 'ring-1 ring-emerald-400/50' : ''}`}>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 mb-4">
                <Sparkles className="w-3 h-3" /> Instant Live Demo • Envel Labs
              </div>
              <h2 className="font-display text-xl font-semibold text-white">Switch into a live role</h2>
              <p className="text-sm text-zinc-400 mt-1 mb-6">
                Backed by real Neon PostgreSQL RLS, real P-256 ZK proofs, 24 Relayer accounts &amp; $148.5k Vault balance.
              </p>

              <div className="space-y-3">
                {[
                  { role: 'OWNER' as const, name: 'Linh Nguyen (OWNER / Admin)', desc: 'Upload CSV, run ZK payroll prover, fund vault', to: '/dashboard' },
                  { role: 'APPROVER' as const, name: 'Minh Tran (APPROVER / Co-Founder)', desc: 'Review batches & cast M-of-N Passkey signature', to: '/dashboard/payroll' },
                  { role: 'ACCOUNTANT' as const, name: 'Hoang Le (ACCOUNTANT / Auditor)', desc: 'Paste Viewing Key, decrypt & verify PDF QR', to: '/dashboard/audit' },
                  { role: 'EMPLOYEE' as const, name: 'Sofia Chen (EMPLOYEE)', desc: 'View own private wallet, PDF/QR & SEP-24 cash-out', to: '/dashboard/payslips' },
                ].map((item) => (
                  <button
                    key={item.role}
                    disabled={loading !== null}
                    onClick={() => handleDemoRole(item.role, item.to)}
                    className="w-full text-left p-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] hover:border-emerald-400/40 transition flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-white/[0.05] flex items-center justify-center">
                        <UserCheck className="w-4 h-4 text-emerald-400" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">{item.name}</div>
                        <div className="text-xs text-zinc-400">{item.desc}</div>
                      </div>
                    </div>
                    {loading === item.role && <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-white/[0.08] text-xs text-zinc-400 flex items-center justify-between">
              <span>Testing Zero-Wallet Onboarding?</span>
              <Link href="/claim/envel-demo-claim-anh-2026" className="text-emerald-300 font-semibold hover:underline">
                Open Anh&apos;s Claim Link →
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Auditor Viewing Key Backup Modal */}
      {backupKey && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-card rounded-3xl p-7 w-full max-w-lg border-emerald-400/40 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
                <KeyRound className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-white">Back up your Auditor Viewing Key</h3>
                <p className="text-xs text-zinc-400">Workspace: {backupKey.workspaceName}</p>
              </div>
            </div>

            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 leading-relaxed">
              This <strong>ElGamal Viewing Key (`sk_auditor`)</strong> was generated strictly inside your browser and was <strong>never sent to our server</strong>. Save it safely to let your accountant decrypt tax &amp; audit records later.
            </p>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5">
                Viewing Private Key (Hex)
              </div>
              <div className="p-3 rounded-xl bg-black/50 border border-white/[0.1] font-mono text-[11px] text-emerald-300 break-all">
                {backupKey.auditorPrivateKeyHex}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={handleCopyKey}
                className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy Key'}
              </button>
              <button
                onClick={handleDownloadKeyfile}
                className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-emerald-300 inline-flex items-center justify-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" /> Download JSON Keyfile
              </button>
            </div>

            <button
              onClick={() => router.push('/dashboard')}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] font-bold text-sm hover:brightness-110 transition"
            >
              I&apos;ve saved my Viewing Key — Enter Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#05060a]" />}>
      <LoginInner />
    </Suspense>
  );
}
