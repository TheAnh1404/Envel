'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Cpu,
  Fingerprint,
  Send,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
  Zap,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  ExternalLink,
  PieChart,
} from 'lucide-react';
import { apiFetch, formatUsd, getStoredSession, shortHex } from '@/lib/api';
import { proveBatchInBrowser, type ProveTaskOutput } from '@/lib/zk-client';
import { signWithPasskey } from '@/lib/passkey';

export default function PayrollRunnerPage() {
  const [workspace, setWorkspace] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [periodLabel, setPeriodLabel] = useState('January 2027 Payroll');
  const [runType, setRunType] = useState<'RECURRING' | 'MILESTONE' | 'REVENUE_SPLIT'>('RECURRING');
  const [revenuePoolUsd, setRevenuePoolUsd] = useState('50000');

  // ZK proving progress state
  const [proving, setProving] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, totalMs: 0 });
  const [provedBundles, setProvedBundles] = useState<ProveTaskOutput[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Batch detail drawer state
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [runDetails, setRunDetails] = useState<Record<string, any>>({});
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  async function load() {
    const s = getStoredSession();
    if (!s) return;
    const [ov, mem, rns] = await Promise.all([
      apiFetch(`/workspaces/${s.workspace.id}/overview`),
      apiFetch(`/workspaces/${s.workspace.id}/members`),
      apiFetch(`/payroll/runs?workspaceId=${s.workspace.id}`),
    ]);
    setWorkspace(ov.workspace);
    setMembers(mem);
    setRuns(rns);
    if (Object.keys(selectedIds).length === 0) {
      const sel: Record<string, boolean> = {};
      mem.forEach((m: any) => (sel[m.id] = true));
      setSelectedIds(sel);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // Compute effective payout per member (fixed salary vs automated split_bps revenue share!)
  function getEffectiveCents(m: any): bigint {
    if (runType === 'REVENUE_SPLIT') {
      const poolCents = Math.max(0, Math.round(Number(revenuePoolUsd || 0) * 100));
      return BigInt(Math.round((poolCents * Number(m.splitBps || 0)) / 10000));
    }
    return BigInt(m.salaryCents);
  }

  const selectedMembers = members.filter((m) => {
    if (!selectedIds[m.id]) return false;
    return runType === 'REVENUE_SPLIT' ? getEffectiveCents(m) > 0n : true;
  });

  const selectedTotalUsd = selectedMembers.reduce(
    (sum, m) => sum + Number(getEffectiveCents(m)) / 100,
    0
  );

  async function handleProveInBrowser() {
    if (!workspace || selectedMembers.length === 0) return;
    setError(null);
    setMessage(null);
    setProving(true);
    setProvedBundles(null);
    setProgress({ done: 0, total: selectedMembers.length, totalMs: 0 });

    const startAll = performance.now();
    try {
      const outputs = await proveBatchInBrowser(
        selectedMembers.map((m) => ({
          id: m.id,
          amountCents: getEffectiveCents(m).toString(),
          recipientPubkeyHex: m.elgamalPubkeyHex,
          auditorPubkeyHex: workspace.auditorPubkeyHex,
        })),
        (done, total) => {
          setProgress({ done, total, totalMs: Math.round(performance.now() - startAll) });
        }
      );
      setProvedBundles(outputs);
      setMessage(
        `Generated ${outputs.length} real secp256r1 Dual-ElGamal + Sigma Equality + 32-bit Range ZK proofs in browser RAM (${Math.round(performance.now() - startAll)}ms). Zero plaintext will leave this device!`
      );
    } catch (e: any) {
      setError(e.message || 'ZK proving failed');
    } finally {
      setProving(false);
    }
  }

  async function handleUploadProvedBatch() {
    if (!workspace || !provedBundles) return;
    const s = getStoredSession();
    if (!s) return;
    setSubmitting(true);
    setError(null);
    try {
      const items = provedBundles.map((out) => {
        const m = members.find((x) => x.id === out.id)!;
        return { memberId: m.id, email: m.email, bundle: out.bundle };
      });
      const res = await apiFetch('/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: workspace.id,
          runType,
          periodLabel,
          actorEmail: s.user.email,
          items,
        }),
      });
      setActiveRunId(res.run.id);
      setProvedBundles(null);
      setMessage(`Server cryptographically verified all ${res.verifiedCount} ZK proofs & auto-split into ${res.chunkCount} Soroban chunk(s)!`);
      await load();
      await toggleExpandRun(res.run.id, true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproveRun(runId: string, approverEmail?: string) {
    const s = getStoredSession();
    if (!s || !workspace) return;
    const email = approverEmail || s.user.email;
    const sig = await signWithPasskey(email, runId);
    const res = await apiFetch(`/payroll/runs/${runId}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: workspace.id,
        approverEmail: email,
        passkeySignatureHex: sig.signatureHex,
      }),
    });
    setMessage(`Passkey signature recorded for ${email} (${res.approvals}/${res.required} approvals • Status: ${res.status}).`);
    await load();
  }

  async function handleSettleOnSoroban(runId: string) {
    const s = getStoredSession();
    if (!s || !workspace) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/payroll/runs/${runId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ workspaceId: workspace.id, actorEmail: s.user.email }),
      });
      setMessage(`Batch CONFIRMED gaslessly via Fee-Bump Relayer! Tx: ${shortHex(res.chunks[0]?.txHash, 10, 8)} (Ledger #${res.chunks[0]?.ledgerSeq}). Magic claim links queued!`);
      await load();
      await toggleExpandRun(runId, true);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleExpandRun(runId: string, forceOpen = false) {
    if (!forceOpen && expandedRunId === runId) {
      setExpandedRunId(null);
      return;
    }
    setExpandedRunId(runId);
    const s = getStoredSession();
    if (!s) return;
    const detail = await apiFetch(`/payroll/runs/${runId}?workspaceId=${s.workspace.id}`);
    setRunDetails((prev) => ({ ...prev, [runId]: detail }));
  }

  function copyClaimUrl(token: string) {
    const url = `${window.location.origin}/claim/${token}`;
    navigator.clipboard.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-1">
          Layer 1 Web Worker Prover → Layer 2 Fee-Bump Relayer → Layer 4 Soroban Vault
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Confidential Payroll Runner</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Run fixed monthly payroll or automated <code className="text-emerald-300">split_bps</code> revenue-share batches with browser-side ZK proving.
        </p>
      </div>

      {message && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>
      )}

      {/* Step 1 & 2: Configure & Run Browser ZK Prover */}
      <div className="glass-card rounded-3xl p-6 space-y-5">
        <div className="grid sm:grid-cols-3 gap-4">
          <div className={runType === 'REVENUE_SPLIT' ? 'sm:col-span-1' : 'sm:col-span-2'}>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-400 mb-1.5">Period Label</label>
            <input
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-white text-sm focus:outline-none focus:border-emerald-400/50"
            />
          </div>
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-400 mb-1.5">Run Type</label>
            <select
              value={runType}
              onChange={(e) => {
                const next = e.target.value as any;
                setRunType(next);
                setProvedBundles(null);
                if (next === 'REVENUE_SPLIT') setPeriodLabel('Q4 2026 Revenue Split');
              }}
              className="w-full px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-white text-sm focus:outline-none focus:border-emerald-400/50"
            >
              <option value="RECURRING" className="bg-[#0b0d14]">RECURRING (Monthly)</option>
              <option value="MILESTONE" className="bg-[#0b0d14]">MILESTONE (Contractor)</option>
              <option value="REVENUE_SPLIT" className="bg-[#0b0d14]">REVENUE_SPLIT (split_bps)</option>
            </select>
          </div>

          {runType === 'REVENUE_SPLIT' && (
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-emerald-400 mb-1.5 flex items-center gap-1">
                <PieChart className="w-3.5 h-3.5" /> Revenue Pool (USD)
              </label>
              <input
                type="number"
                min="1"
                step="100"
                value={revenuePoolUsd}
                onChange={(e) => {
                  setRevenuePoolUsd(e.target.value);
                  setProvedBundles(null);
                }}
                className="w-full px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/40 font-mono text-emerald-200 text-sm focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Recipient Selection */}
        <div className="rounded-2xl bg-black/30 border border-white/[0.07] p-4 max-h-60 overflow-y-auto space-y-2">
          {members.map((m) => {
            const effectiveUsd = Number(getEffectiveCents(m)) / 100;
            return (
              <label key={m.id} className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-white/[0.04] cursor-pointer">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={!!selectedIds[m.id]}
                    onChange={(e) => setSelectedIds((prev) => ({ ...prev, [m.id]: e.target.checked }))}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <div>
                    <div className="text-sm font-medium text-white">{m.fullName}</div>
                    <div className="text-xs text-zinc-500">
                      {m.email} • {m.role}
                      {runType === 'REVENUE_SPLIT' && (
                        <span className="text-emerald-400 ml-2 font-mono">({(m.splitBps / 100).toFixed(1)}% split)</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className={`font-mono text-sm sensitive-value ${effectiveUsd > 0 ? 'text-emerald-300' : 'text-zinc-600'}`}>
                  {formatUsd(effectiveUsd)}
                </div>
              </label>
            );
          })}
        </div>

        {proving && (
          <div className="space-y-2 p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30">
            <div className="flex items-center justify-between text-xs font-mono text-indigo-200">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Web Worker ZK Proving (secp256r1)…
              </span>
              <span>{progress.done}/{progress.total} ({progress.totalMs}ms)</span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/[0.07]">
          <div className="text-xs text-zinc-400 font-mono">
            Selected: <strong className="text-white">{selectedMembers.length}</strong> recipients • Total:{' '}
            <strong className="text-emerald-300 sensitive-value">{formatUsd(selectedTotalUsd)}</strong> (stays in RAM)
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleProveInBrowser}
              disabled={proving || selectedMembers.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl glass-card border-indigo-400/40 text-indigo-200 text-sm font-semibold hover:bg-indigo-500/15 transition disabled:opacity-50"
            >
              <Cpu className="w-4 h-4" />
              {provedBundles ? 'Re-Prove Batch' : '1. Generate ZK Proofs in Browser'}
            </button>

            <button
              onClick={handleUploadProvedBatch}
              disabled={!provedBundles || submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-sm font-semibold hover:brightness-110 transition disabled:opacity-40"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              2. Submit Ciphertexts (0 Plaintext)
            </button>
          </div>
        </div>

        {provedBundles && (
          <div className="rounded-2xl bg-[#040509] border border-emerald-500/25 p-4 font-mono text-[11px] text-emerald-300 overflow-x-auto">
            <div className="flex items-center justify-between text-zinc-400 mb-2">
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <Lock className="w-3.5 h-3.5" /> Outgoing Zero-Plaintext Payload Preview (First Item)
              </span>
              <span>NO PLAINTEXT SALARY FIELD</span>
            </div>
            <pre className="text-[10.5px] leading-relaxed text-zinc-300">
{JSON.stringify(
  {
    curve: provedBundles[0].bundle.curve,
    commitmentHex: shortHex(provedBundles[0].bundle.commitmentHex, 16, 12),
    recipientCiphertext: {
      c1Hex: shortHex(provedBundles[0].bundle.recipientCiphertext.c1Hex, 12, 8),
      c2Hex: shortHex(provedBundles[0].bundle.recipientCiphertext.c2Hex, 12, 8),
    },
    auditorCiphertext: {
      c1Hex: shortHex(provedBundles[0].bundle.auditorCiphertext.c1Hex, 12, 8),
      c2Hex: shortHex(provedBundles[0].bundle.auditorCiphertext.c2Hex, 12, 8),
    },
    equalityProof: provedBundles[0].bundle.equalityProof.scheme,
    rangeProof: `${provedBundles[0].bundle.rangeProof.scheme} (${provedBundles[0].bundle.rangeProof.bitLength} bits)`,
    proofHashHex: shortHex(provedBundles[0].bundle.proofHashHex, 16, 10),
  },
  null,
  2
)}
            </pre>
          </div>
        )}
      </div>

      {/* Payroll Runs Lifecycle & Expandable Details */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-indigo-400" /> Batch State Machine &amp; Magic Claim Links
        </h2>

        {runs.map((run) => {
          const canSettle = run.status === 'SIGNED';
          const isOpen = expandedRunId === run.id;
          const detail = runDetails[run.id];

          return (
            <div
              key={run.id}
              className={`glass-card rounded-3xl overflow-hidden transition ${activeRunId === run.id ? 'border-emerald-400/50' : ''}`}
            >
              <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-display text-lg font-bold text-white">{run.period_label}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-white/[0.06] text-zinc-300">
                      {run.run_type}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono border ${
                      run.status === 'CONFIRMED'
                        ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                        : run.status === 'SIGNED'
                        ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-300'
                        : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                    }`}>
                      {run.status}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-zinc-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>{run.item_count} items • {run.chunk_count} chunk(s)</span>
                    <span>Approvals: <strong className="text-white">{run.approval_count}/{run.required_approvals}</strong></span>
                    <span className="text-indigo-300">Commit: {shortHex(run.total_commitment_hex, 8, 6)}</span>
                    {run.tx_hash && <span className="text-emerald-300">Tx: {shortHex(run.tx_hash, 8, 6)}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {run.status !== 'CONFIRMED' && (
                    <>
                      <button
                        onClick={() => handleApproveRun(run.id, 'linh.nguyen@envel.io')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-semibold text-white transition"
                      >
                        <Fingerprint className="w-3.5 h-3.5 text-emerald-400" /> Sign (Linh)
                      </button>
                      <button
                        onClick={() => handleApproveRun(run.id, 'minh.tran@envel.io')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-semibold text-white transition"
                      >
                        <Fingerprint className="w-3.5 h-3.5 text-indigo-400" /> Sign (Minh)
                      </button>
                      <button
                        onClick={() => handleSettleOnSoroban(run.id)}
                        disabled={!canSettle || submitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-400 text-[#05060a] text-xs font-bold hover:brightness-110 transition disabled:opacity-35"
                      >
                        <Zap className="w-3.5 h-3.5" /> Settle Gaslessly
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => toggleExpandRun(run.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.1] hover:bg-white/[0.05] text-xs font-medium text-zinc-200 transition"
                  >
                    {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {isOpen ? 'Hide Details' : 'Items & Claim Links'}
                  </button>
                </div>
              </div>

              {/* Expandable Detail Drawer */}
              {isOpen && (
                <div className="border-t border-white/[0.07] bg-black/30 p-6 space-y-4">
                  {!detail ? (
                    <div className="text-xs font-mono text-zinc-400 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" /> Loading batch items &amp; chunks…
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                        {detail.chunks?.map((c: any) => (
                          <div key={c.id} className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                            Chunk #{c.chunk_index}: <strong className="text-emerald-300">{c.status}</strong> ({c.item_count} items)
                            {c.ledger_seq && <span className="text-zinc-500"> • Ledger #{c.ledger_seq}</span>}
                          </div>
                        ))}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="font-mono uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                              <th className="py-2 pr-3">Recipient</th>
                              <th className="py-2 pr-3">Pedersen Commit</th>
                              <th className="py-2 pr-3">ZK Verified</th>
                              <th className="py-2 pr-3">Escrow Status</th>
                              <th className="py-2 text-right">Magic Claim Link</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.04]">
                            {detail.items?.map((item: any) => (
                              <tr key={item.id}>
                                <td className="py-2.5 pr-3">
                                  <div className="font-medium text-white">{item.fullName}</div>
                                  <div className="text-zinc-500">{item.email}</div>
                                </td>
                                <td className="py-2.5 pr-3 font-mono text-indigo-300">{shortHex(item.commitmentHex, 8, 6)}</td>
                                <td className="py-2.5 pr-3 font-mono text-emerald-300">
                                  {item.proofVerified ? (
                                    <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Valid</span>
                                  ) : 'Pending'}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <span className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
                                    item.claimStatus === 'CLAIMED'
                                      ? 'bg-emerald-500/12 text-emerald-300'
                                      : 'bg-amber-500/12 text-amber-300'
                                  }`}>
                                    {item.claimStatus}
                                  </span>
                                </td>
                                <td className="py-2.5 text-right whitespace-nowrap">
                                  {item.claimToken ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        onClick={() => copyClaimUrl(item.claimToken)}
                                        className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 inline-flex items-center gap-1"
                                      >
                                        {copiedToken === item.claimToken ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                        {copiedToken === item.claimToken ? 'Copied' : 'Copy Link'}
                                      </button>
                                      <Link
                                        href={`/claim/${item.claimToken}`}
                                        className="p-1 rounded-lg bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
                                        title="Open Claim Page"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </Link>
                                    </div>
                                  ) : (
                                    <span className="text-zinc-600">—</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
