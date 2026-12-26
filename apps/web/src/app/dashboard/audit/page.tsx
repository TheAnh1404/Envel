'use client';

import { useEffect, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Unlock,
  Loader2,
  History,
  FileCheck2,
  QrCode,
  AlertTriangle,
} from 'lucide-react';
import { decryptElGamal, verifyConfidentialPayrollItem } from '@envel/crypto';
import { apiFetch, formatUsd, getStoredSession, shortHex } from '@/lib/api';

export default function AuditPortalPage() {
  const [data, setData] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [viewingKey, setViewingKey] = useState('');
  const [decryptedMap, setDecryptedMap] = useState<Record<string, number | null>>({});
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});
  const [decrypting, setDecrypting] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [tab, setTab] = useState<'RECORDS' | 'QR' | 'LOGS'>('RECORDS');
  const [message, setMessage] = useState<string | null>(null);

  // Offline QR Verifier state
  const [qrText, setQrText] = useState('');
  const [qrChecking, setQrChecking] = useState(false);
  const [qrResult, setQrResult] = useState<any>(null);

  useEffect(() => {
    const s = getStoredSession();
    if (!s) return;
    Promise.all([
      apiFetch(`/audit/records?workspaceId=${s.workspace.id}`),
      apiFetch(`/audit/logs?workspaceId=${s.workspace.id}`),
    ]).then(([rec, l]) => {
      setData(rec);
      setLogs(l);
    });
  }, []);

  async function handleLoadDemoKey() {
    const res = await apiFetch('/audit/demo-viewing-key');
    setViewingKey(res.auditorPrivateKeyHex);
    setMessage('Loaded demo Viewing Key (sk_auditor) into browser memory. Key is never transmitted back to server.');
  }

  async function handleDecryptAll() {
    if (!data?.records?.length || viewingKey.trim().length !== 64) {
      setMessage('Enter a valid 64-character hex Viewing Key (sk_auditor).');
      return;
    }
    setDecrypting(true);
    setMessage(null);
    await new Promise((r) => setTimeout(r, 20));
    try {
      const next: Record<string, number | null> = {};
      let okCount = 0;
      for (const r of data.records) {
        const cents = decryptElGamal(viewingKey.trim(), r.auditorCiphertext, { maxAmount: 25_000_000n });
        if (cents !== null) {
          next[r.id] = Number(cents) / 100;
          okCount++;
        } else {
          next[r.id] = null;
        }
      }
      setDecryptedMap(next);
      setMessage(`Decrypted ${okCount}/${data.records.length} auditor ElGamal ciphertexts locally in browser RAM!`);
    } finally {
      setDecrypting(false);
    }
  }

  async function handleVerifyProof(rec: any) {
    setVerifyingId(rec.id);
    await new Promise((r) => setTimeout(r, 15));
    try {
      const res = verifyConfidentialPayrollItem(rec.zkBundle);
      setVerifiedMap((prev) => ({ ...prev, [rec.id]: res.valid }));
    } finally {
      setVerifyingId(null);
    }
  }

  function loadSampleQr() {
    const first = data?.records?.[0];
    if (!first) return;
    setQrText(
      JSON.stringify(
        {
          v: 1,
          app: 'ENVEL',
          network: 'stellar-testnet',
          vault: data.workspace.vaultContractId,
          period: first.periodLabel,
          commitment: first.commitmentHex,
          proofHash: first.proofHashHex,
          txHash: first.txHash,
        },
        null,
        2
      )
    );
    setQrResult(null);
  }

  async function handleVerifyQr() {
    const s = getStoredSession();
    if (!s) return;
    setQrChecking(true);
    setQrResult(null);
    try {
      const parsed = JSON.parse(qrText);
      const res = await apiFetch('/audit/verify-qr', {
        method: 'POST',
        body: JSON.stringify({ workspaceId: s.workspace.id, qr: parsed }),
      });
      setQrResult(res);
    } catch (e: any) {
      setQrResult({ verified: false, reason: e.message || 'Invalid JSON QR payload' });
    } finally {
      setQrChecking(false);
    }
  }

  const decryptedTotal = Object.values(decryptedMap).reduce<number>((sum, v) => sum + (v ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-widest text-indigo-400 mb-1">
            Layer 3 Cryptographic Audit Flow • Selective Disclosure
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Accountant Viewing Key Portal</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Decrypt <code className="text-indigo-300">auditor_ciphertext</code> locally in RAM or verify offline PDF payslip QR codes against the ledger.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white/[0.04] p-1 rounded-xl border border-white/[0.08]">
          <button
            onClick={() => setTab('RECORDS')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              tab === 'RECORDS' ? 'bg-white text-[#05060a]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Encrypted Records
          </button>
          <button
            onClick={() => setTab('QR')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
              tab === 'QR' ? 'bg-white text-[#05060a]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" /> Verify PDF QR
          </button>
          <button
            onClick={() => setTab('LOGS')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
              tab === 'LOGS' ? 'bg-white text-[#05060a]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" /> Audit Trail ({logs.length})
          </button>
        </div>
      </div>

      {/* Viewing Key Control Bar */}
      {tab === 'RECORDS' && (
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              ElGamal Viewing Key (<span className="font-mono text-emerald-300">sk_auditor</span>)
            </div>
            <button
              onClick={handleLoadDemoKey}
              className="text-xs font-semibold px-3 py-1.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 hover:bg-indigo-500/25 transition"
            >
              Load Envel Labs Demo Key
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={viewingKey}
              onChange={(e) => setViewingKey(e.target.value)}
              placeholder="64-character hex ElGamal secret key (never sent to server)…"
              className="flex-1 px-4 py-3 rounded-xl bg-black/40 border border-white/[0.1] font-mono text-xs text-emerald-300 placeholder-zinc-600 focus:outline-none focus:border-emerald-400/60"
            />
            <button
              onClick={handleDecryptAll}
              disabled={decrypting || !viewingKey}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-sm font-bold hover:brightness-110 transition disabled:opacity-50"
            >
              {decrypting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
              Decrypt in Browser
            </button>
          </div>

          {message && (
            <div className="text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
            </div>
          )}

          {Object.keys(decryptedMap).length > 0 && (
            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-sm">
              <span className="text-zinc-400">Reconciled Audit Total (Client RAM):</span>
              <span className="font-display text-xl font-bold text-emerald-300 sensitive-value">
                {formatUsd(decryptedTotal)} USDC
              </span>
            </div>
          )}
        </div>
      )}

      {tab === 'RECORDS' && (
        <div className="glass-card rounded-3xl p-6 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                <th className="py-3 pr-4">Recipient / Period</th>
                <th className="py-3 pr-4">Decrypted Amount</th>
                <th className="py-3 pr-4">Pedersen Commitment</th>
                <th className="py-3 pr-4">Auditor Ciphertext</th>
                <th className="py-3">ZK Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-sm">
              {data?.records?.map((r: any) => {
                const dec = decryptedMap[r.id];
                const ver = verifiedMap[r.id];
                return (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 pr-4">
                      <div className="font-semibold text-white">{r.fullName}</div>
                      <div className="text-xs text-zinc-500">{r.periodLabel}</div>
                    </td>
                    <td className="py-3.5 pr-4 font-mono">
                      {dec !== undefined && dec !== null ? (
                        <span className="text-emerald-300 font-semibold sensitive-value">{formatUsd(dec)}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-zinc-500 text-xs">
                          <Lock className="w-3.5 h-3.5" /> Encrypted
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-xs text-indigo-300">{shortHex(r.commitmentHex, 10, 6)}</td>
                    <td className="py-3.5 pr-4 font-mono text-[11px] text-zinc-500">
                      {shortHex(r.auditorCiphertext?.c1Hex, 6, 4)} ‖ {shortHex(r.auditorCiphertext?.c2Hex, 6, 4)}
                    </td>
                    <td className="py-3.5">
                      {ver === true ? (
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-emerald-300">
                          <ShieldCheck className="w-4 h-4" /> Math Valid
                        </span>
                      ) : (
                        <button
                          onClick={() => handleVerifyProof(r)}
                          disabled={verifyingId === r.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-zinc-200 transition"
                        >
                          {verifyingId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileCheck2 className="w-3 h-3 text-emerald-400" />}
                          Re-verify ZK
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'QR' && (
        <div className="glass-card rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <QrCode className="w-5 h-5 text-emerald-400" /> Offline PDF Payslip QR Verifier
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Paste the JSON decoded from any Envel PDF payslip QR code to verify its Pedersen commitment &amp; ZK proof hash against the ledger.
              </p>
            </div>
            <button
              onClick={loadSampleQr}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-emerald-300 transition"
            >
              Load Sample QR Payload
            </button>
          </div>

          <textarea
            rows={7}
            value={qrText}
            onChange={(e) => setQrText(e.target.value)}
            placeholder='{"v":1,"app":"ENVEL","commitment":"02...","proofHash":"...","vault":"C..."}'
            className="w-full rounded-2xl bg-black/40 border border-white/[0.1] p-4 font-mono text-xs text-emerald-300 placeholder-zinc-600 focus:outline-none focus:border-emerald-400/50"
          />

          <button
            onClick={handleVerifyQr}
            disabled={qrChecking || !qrText.trim()}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-sm font-bold hover:brightness-110 transition disabled:opacity-50"
          >
            {qrChecking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            Verify Against Immutable Ledger
          </button>

          {qrResult && (
            <div className={`p-5 rounded-2xl border ${
              qrResult.verified
                ? 'bg-emerald-500/10 border-emerald-400/40'
                : 'bg-rose-500/10 border-rose-400/40'
            }`}>
              <div className="flex items-center gap-2.5 font-display text-lg font-bold">
                {qrResult.verified ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span className="text-emerald-200">CRYPTOGRAPHICALLY VERIFIED ON LEDGER</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-5 h-5 text-rose-400" />
                    <span className="text-rose-200">VERIFICATION FAILED</span>
                  </>
                )}
              </div>
              {qrResult.record ? (
                <div className="mt-4 grid sm:grid-cols-2 gap-3 text-xs font-mono text-zinc-300">
                  <div>Recipient: <strong className="text-white">{qrResult.record.recipientName}</strong> ({qrResult.record.role})</div>
                  <div>Period: <strong className="text-white">{qrResult.record.periodLabel}</strong></div>
                  <div>Vault Match: <strong className={qrResult.vaultMatch ? 'text-emerald-300' : 'text-rose-400'}>{String(qrResult.vaultMatch)}</strong></div>
                  <div>Proof Hash Match: <strong className={qrResult.proofHashMatch ? 'text-emerald-300' : 'text-rose-400'}>{String(qrResult.proofHashMatch)}</strong></div>
                  <div>ZK Math Soundness: <strong className={qrResult.zkMathValid ? 'text-emerald-300' : 'text-rose-400'}>{String(qrResult.zkMathValid)}</strong></div>
                  <div>Ledger Seq: <strong className="text-indigo-300">#{qrResult.record.ledgerSeq || '—'}</strong></div>
                </div>
              ) : (
                <p className="text-xs text-rose-300 mt-2">{qrResult.reason}</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'LOGS' && (
        <div className="glass-card rounded-3xl p-6 space-y-3">
          {logs.map((l) => (
            <div key={l.id} className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono text-[11px]">{l.action}</span>
                  <span className="text-xs text-zinc-400">{l.actor_email}</span>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 mt-1 truncate max-w-2xl">
                  {JSON.stringify(l.metadata)}
                </div>
              </div>
              <div className="text-[11px] font-mono text-zinc-500 shrink-0">
                {new Date(l.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
