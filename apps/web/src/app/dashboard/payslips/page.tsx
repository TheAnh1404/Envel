'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Download, Unlock, ShieldCheck, Loader2, Lock, Wallet, Landmark, ArrowRight } from 'lucide-react';
import { decryptElGamal, deriveElGamalKeypairFromSeed } from '@envel/crypto';
import { apiFetch, formatUsd, getStoredSession, shortHex, type SessionData } from '@/lib/api';
import { downloadCryptographicPayslipPdf } from '@/lib/pdf-payslip';

export default function PayslipsPage() {
  const [session, setSession] = useState<SessionData | null>(null);
  const [data, setData] = useState<any>(null);
  const [walletSummary, setWalletSummary] = useState<any>(null);
  const [scope, setScope] = useState<'MINE' | 'ALL'>('MINE');
  const [decrypted, setDecrypted] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const s = getStoredSession();
    if (!s) return;
    setSession(s);
    setScope(s.user.role === 'EMPLOYEE' ? 'MINE' : 'ALL');

    Promise.all([
      apiFetch(`/audit/records?workspaceId=${s.workspace.id}`),
      apiFetch(`/workspaces/${s.workspace.id}/wallet-summary?email=${encodeURIComponent(s.user.email)}`),
    ])
      .then(([res, ws]) => {
        setData(res);
        setWalletSummary(ws);
      })
      .finally(() => setLoading(false));
  }, []);

  async function decryptAndMaybePdf(rec: any, makePdf: boolean) {
    setBusyId(rec.id);
    await new Promise((r) => setTimeout(r, 15));
    try {
      let amountUsd = decrypted[rec.id];
      if (amountUsd === undefined) {
        const kp = deriveElGamalKeypairFromSeed(`ENVEL_DEMO_USER:${rec.email}`, 'ENVEL_USER_KEY_V1');
        const cents = decryptElGamal(kp.privateKeyHex, rec.recipientCiphertext, { maxAmount: 25_000_000n });
        if (cents === null) return;
        amountUsd = Number(cents) / 100;
        setDecrypted((prev) => ({ ...prev, [rec.id]: amountUsd }));
      }
      if (makePdf) {
        await downloadCryptographicPayslipPdf({
          workspaceName: data.workspace.name,
          vaultContractId: data.workspace.vaultContractId,
          periodLabel: rec.periodLabel,
          recipientName: rec.fullName,
          recipientEmail: rec.email,
          role: rec.role,
          department: rec.department,
          amountUsd,
          commitmentHex: rec.commitmentHex,
          proofHashHex: rec.proofHashHex || rec.commitmentHex,
          txHash: rec.txHash,
          ledgerSeq: rec.ledgerSeq,
        });
      }
    } finally {
      setBusyId(null);
    }
  }

  if (loading || !session) {
    return (
      <div className="py-24 flex items-center justify-center text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" /> Loading encrypted payslips…
      </div>
    );
  }

  const isEmployee = session.user.role === 'EMPLOYEE';
  const records = (data?.records || []).filter((r: any) =>
    isEmployee || scope === 'MINE' ? r.email.toLowerCase() === session.user.email.toLowerCase() : true
  );

  const myDecryptedTotal = (data?.records || [])
    .filter((r: any) => r.email.toLowerCase() === session.user.email.toLowerCase())
    .reduce((sum: number, r: any) => sum + (decrypted[r.id] ?? 0), 0);

  const withdrawn = Number(walletSummary?.withdrawnUsdc || 0);
  const available = Math.max(0, myDecryptedTotal - withdrawn);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-1">
            {isEmployee ? 'Role-Scoped Private Wallet • Zero Colleague Leakage' : 'Offline Verifiable Cryptographic Artifacts'}
          </div>
          <h1 className="font-display text-3xl font-bold text-white">
            {isEmployee ? 'My Private Wallet & Payslips' : 'Private Payslip Vault'}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Decrypt your personal ElGamal ciphertext locally in browser RAM and export a signed PDF payslip with embedded QR proof.
          </p>
        </div>

        {!isEmployee && (
          <div className="flex items-center gap-1.5 bg-white/[0.04] p-1 rounded-xl border border-white/[0.08]">
            <button
              onClick={() => setScope('MINE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                scope === 'MINE' ? 'bg-white text-[#05060a]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              My Payslips
            </button>
            <button
              onClick={() => setScope('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                scope === 'ALL' ? 'bg-white text-[#05060a]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              All Records ({data?.records?.length || 0})
            </button>
          </div>
        )}
      </div>

      {/* Personal Passkey Wallet Summary Bar */}
      <div className="glass-card rounded-3xl p-6 bg-gradient-to-br from-emerald-500/10 via-transparent to-indigo-500/10 border-emerald-500/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
              <Wallet className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <div className="text-xs font-mono text-emerald-300">PASSKEY SMART WALLET • {session.user.email}</div>
              <div className="font-mono text-xs text-zinc-400 mt-0.5">{shortHex(session.user.walletAddress, 12, 8)}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-6">
            <div>
              <div className="text-[10px] font-mono uppercase text-zinc-500">Decrypted Earned</div>
              <div className="font-display text-lg font-bold text-white sensitive-value">
                {myDecryptedTotal > 0 ? formatUsd(myDecryptedTotal) : 'Locked'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-zinc-500">Withdrawn (SEP-24)</div>
              <div className="font-display text-lg font-bold text-cyan-300 sensitive-value">
                {formatUsd(withdrawn)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-zinc-500">Available</div>
              <div className="font-display text-lg font-bold text-emerald-300 sensitive-value">
                {myDecryptedTotal > 0 ? formatUsd(available) : 'Decrypt below'}
              </div>
            </div>
          </div>

          <Link
            href="/dashboard/offramp"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-[#05060a] text-sm font-bold hover:bg-emerald-300 transition shrink-0"
          >
            <Landmark className="w-4 h-4" /> Cash-Out <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Payslip Cards */}
      <div className="grid md:grid-cols-2 gap-5">
        {records.map((rec: any) => {
          const val = decrypted[rec.id];
          return (
            <div key={rec.id} className="glass-card glass-card-hover rounded-3xl p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center">
                      <FileText className="w-5 h-5 text-emerald-400" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-white">{rec.fullName}</div>
                      <div className="text-xs text-zinc-500">{rec.periodLabel} • {rec.role}</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    {rec.claimStatus}
                  </span>
                </div>

                <div className="mt-5 p-4 rounded-2xl bg-black/30 border border-white/[0.06] flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Confidential Payout</div>
                    {val !== undefined ? (
                      <div className="font-display text-2xl font-bold text-emerald-300 mt-0.5 sensitive-value">
                        {formatUsd(val)} <span className="text-xs text-zinc-400 font-normal">USDC</span>
                      </div>
                    ) : (
                      <div className="font-mono text-lg text-zinc-600 mt-0.5 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" /> ••••••.•• USDC
                      </div>
                    )}
                  </div>
                  <ShieldCheck className="w-5 h-5 text-indigo-400" />
                </div>

                <div className="mt-3 text-[11px] font-mono text-zinc-500 space-y-1">
                  <div>Commit: <span className="text-indigo-300">{shortHex(rec.commitmentHex, 12, 8)}</span></div>
                  <div>Stellar Tx: <span className="text-zinc-300">{shortHex(rec.txHash, 12, 8)}</span></div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => decryptAndMaybePdf(rec, false)}
                  disabled={busyId === rec.id}
                  className="py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition"
                >
                  {busyId === rec.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlock className="w-3.5 h-3.5 text-emerald-400" />}
                  {val !== undefined ? 'Decrypted' : 'Decrypt in RAM'}
                </button>
                <button
                  onClick={() => decryptAndMaybePdf(rec, true)}
                  disabled={busyId === rec.id}
                  className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition"
                >
                  <Download className="w-3.5 h-3.5" /> PDF + QR Code
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
