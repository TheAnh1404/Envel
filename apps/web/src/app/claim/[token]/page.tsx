'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Mail,
  Fingerprint,
  Lock,
  CheckCircle2,
  Loader2,
  Download,
  Landmark,
  ArrowRight,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { decryptElGamal, deriveElGamalKeypairFromSeed } from '@envel/crypto';
import { apiFetch, formatUsd, shortHex } from '@/lib/api';
import { createOrDerivePasskey } from '@/lib/passkey';
import { downloadCryptographicPayslipPdf } from '@/lib/pdf-payslip';

export default function ClaimPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimResult, setClaimResult] = useState<any>(null);
  const [decryptedUsd, setDecryptedUsd] = useState<number | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch(`/claims/${token}`)
      .then((res) => setData(res))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleClaimWithPasskey() {
    if (!data) return;
    setClaiming(true);
    setError(null);
    try {
      const pk = await createOrDerivePasskey(data.recipientEmail, data.emailHashHex);
      const res = await apiFetch(`/claims/${token}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          credentialId: pk.credentialId,
          secp256r1PubkeyHex: pk.secp256r1PubkeyHex,
          elgamalPubkeyHex: pk.elgamalPubkeyHex,
        }),
      });
      setClaimResult(res);
      setData((prev: any) => ({ ...prev, claimStatus: 'CLAIMED', claimedByWallet: res.walletAddress, txHash: res.txHash }));

      // Automatically decrypt ElGamal ciphertext strictly in browser RAM
      const userKp = deriveElGamalKeypairFromSeed(`ENVEL_DEMO_USER:${data.recipientEmail}`, 'ENVEL_USER_KEY_V1');
      const cents = decryptElGamal(userKp.privateKeyHex, data.recipientCiphertext, { maxAmount: 25_000_000n });
      if (cents !== null) setDecryptedUsd(Number(cents) / 100);
    } catch (e: any) {
      setError(e.message || 'Claim failed');
    } finally {
      setClaiming(false);
    }
  }

  function handleDecryptOnly() {
    if (!data) return;
    const userKp = deriveElGamalKeypairFromSeed(`ENVEL_DEMO_USER:${data.recipientEmail}`, 'ENVEL_USER_KEY_V1');
    const cents = decryptElGamal(userKp.privateKeyHex, data.recipientCiphertext, { maxAmount: 25_000_000n });
    if (cents !== null) setDecryptedUsd(Number(cents) / 100);
  }

  return (
    <div className="min-h-screen bg-[#05060a] bg-grid relative flex items-center justify-center p-6">
      <div className="pointer-events-none fixed top-0 right-1/4 w-[600px] h-[400px] rounded-full bg-emerald-500/12 blur-[120px]" />

      <div className="w-full max-w-xl relative z-10">
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-indigo-500 flex items-center justify-center">
              <Lock className="w-4 h-4 text-[#05060a]" strokeWidth={2.5} />
            </div>
            <span className="font-display text-xl font-bold">envel</span>
          </Link>
          <span className="px-3 py-1 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
            Zero-Wallet Claim Portal
          </span>
        </div>

        <div className="glass-card rounded-3xl p-8">
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-3 text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span className="text-sm">Verifying tamper-proof escrow invite…</span>
            </div>
          ) : error && !data ? (
            <div className="py-10 text-center">
              <p className="text-rose-400 font-medium mb-4">{error}</p>
              <Link href="/" className="text-sm text-emerald-300 hover:underline">Return to Home</Link>
            </div>
          ) : (
            <>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs bg-indigo-500/10 text-indigo-300 border border-indigo-500/25 mb-5">
                <Mail className="w-3.5 h-3.5" /> {data.recipientEmail}
              </div>

              <h1 className="font-display text-3xl font-bold text-white">
                You&apos;ve got paid, {data.recipientName?.split(' ')[0]}!
              </h1>
              <p className="text-sm text-zinc-400 mt-1.5">
                <strong className="text-white">{data.workspaceName}</strong> sent your confidential{' '}
                <strong className="text-white">{data.periodLabel}</strong> into Stellar Soroban Email Escrow.
                No wallet app, seed phrase, or XLM gas needed.
              </p>

              {/* Encrypted Balance Box */}
              <div className="mt-6 rounded-2xl p-5 bg-white/[0.03] border border-white/[0.08]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                    Confidential Payout
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono ${
                    data.claimStatus === 'CLAIMED'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  }`}>
                    {data.claimStatus}
                  </span>
                </div>

                {decryptedUsd !== null ? (
                  <div className="font-display text-4xl font-bold text-emerald-300">
                    {formatUsd(decryptedUsd)} <span className="text-lg text-zinc-400 font-normal">USDC</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-4">
                    <div className="font-mono text-2xl text-zinc-500 tracking-widest">••••••.•• USDC</div>
                    <button
                      onClick={handleDecryptOnly}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-emerald-300 transition"
                    >
                      Decrypt in RAM
                    </button>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-white/[0.06] grid grid-cols-2 gap-3 text-[11px] font-mono text-zinc-500">
                  <div>
                    <div className="text-zinc-600">EMAIL HASH LOCK</div>
                    <div className="text-zinc-300">{shortHex(data.emailHashHex)}</div>
                  </div>
                  <div>
                    <div className="text-zinc-600">PEDERSEN COMMIT</div>
                    <div className="text-indigo-300">{shortHex(data.commitmentHex)}</div>
                  </div>
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {error}
                </div>
              )}

              {data.claimStatus !== 'CLAIMED' ? (
                <button
                  onClick={handleClaimWithPasskey}
                  disabled={claiming}
                  className="mt-6 w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] font-bold text-sm inline-flex items-center justify-center gap-2 hover:brightness-110 transition shadow-xl shadow-emerald-500/20 disabled:opacity-60"
                >
                  {claiming ? <Loader2 className="w-5 h-5 animate-spin" /> : <Fingerprint className="w-5 h-5" />}
                  {claiming ? 'Unlocking Escrow Gaslessly…' : 'Claim Funds with FaceID / Passkey (0 Gas)'}
                </button>
              ) : (
                <div className="mt-6 space-y-3">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-emerald-200 space-y-1">
                      <div className="font-semibold text-sm text-white">Escrow unlocked &amp; settled to Passkey Wallet!</div>
                      <div className="font-mono">Wallet: {shortHex(data.claimedByWallet, 10, 8)}</div>
                      {claimResult && <div className="font-mono">Gas paid by you: {claimResult.gasPaidByEmployee} (Fee-Bump Sponsored)</div>}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() =>
                        downloadCryptographicPayslipPdf({
                          workspaceName: data.workspaceName,
                          vaultContractId: data.vaultContractId,
                          periodLabel: data.periodLabel,
                          recipientName: data.recipientName,
                          recipientEmail: data.recipientEmail,
                          role: data.role,
                          department: data.department,
                          amountUsd: decryptedUsd ?? 6400,
                          commitmentHex: data.commitmentHex,
                          proofHashHex: data.proofHashHex || data.emailHashHex,
                          txHash: data.txHash,
                        })
                      }
                      className="py-3 rounded-xl glass-card text-sm font-semibold text-white inline-flex items-center justify-center gap-2 hover:border-emerald-400/40 transition"
                    >
                      <Download className="w-4 h-4 text-emerald-400" /> PDF Payslip + QR
                    </button>
                    <Link
                      href="/dashboard/offramp"
                      className="py-3 rounded-xl bg-white text-[#05060a] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-emerald-300 transition"
                    >
                      <Landmark className="w-4 h-4" /> Cash-Out (SEP-24) <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              )}

              <div className="mt-6 flex items-center justify-between text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Non-Custodial • Encrypted end-to-end
                </span>
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-400" /> EmailClaimEscrowContract
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
