'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Fingerprint, Lock, Sparkles, ArrowLeft, ShieldCheck, Loader2, UserCheck } from 'lucide-react';
import { apiFetch, saveSession } from '@/lib/api';
import { createOrDerivePasskey } from '@/lib/passkey';

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      const res = await apiFetch('/auth/register-passkey', {
        method: 'POST',
        body: JSON.stringify({
          email,
          displayName: email.split('@')[0],
          workspaceName: workspaceName || undefined,
          credentialId: pk.credentialId,
          secp256r1PubkeyHex: pk.secp256r1PubkeyHex,
          elgamalPubkeyHex: pk.elgamalPubkeyHex,
        }),
      });
      saveSession(res);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Passkey setup failed');
    } finally {
      setLoading(null);
    }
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
              <span>Private keys derived via WebAuthn PRF stay strictly in your browser RAM.</span>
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
                  { role: 'ACCOUNTANT' as const, name: 'Hoang Le (ACCOUNTANT / Auditor)', desc: 'Paste Viewing Key & decrypt ciphertexts in browser', to: '/dashboard/audit' },
                  { role: 'EMPLOYEE' as const, name: 'Sofia Chen (EMPLOYEE)', desc: 'View private payslip PDF/QR & SEP-24 cash-out', to: '/dashboard/payslips' },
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
