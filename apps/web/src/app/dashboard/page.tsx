'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Wallet,
  Users,
  Cpu,
  ShieldCheck,
  ArrowUpRight,
  Plus,
  Loader2,
  CheckCircle2,
  Mail,
  Sparkles,
  TrendingDown,
  Lock,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import { apiFetch, formatUsd, getStoredSession, shortHex } from '@/lib/api';

const BAR_COLORS = ['#10b981', '#34d399', '#6366f1', '#8b5cf6', '#22d3ee', '#a78bfa'];

export default function DashboardOverviewPage() {
  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [funding, setFunding] = useState(false);
  const [fundAmount, setFundAmount] = useState('25000');
  const [showFundModal, setShowFundModal] = useState(false);

  async function load() {
    const s = getStoredSession();
    if (!s) return;
    try {
      const [ov, mem] = await Promise.all([
        apiFetch(`/workspaces/${s.workspace.id}/overview`),
        apiFetch(`/workspaces/${s.workspace.id}/members`),
      ]);
      setOverview(ov);
      setMembers(mem);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleFund(e: React.FormEvent) {
    e.preventDefault();
    const s = getStoredSession();
    if (!s) return;
    setFunding(true);
    try {
      await apiFetch(`/workspaces/${s.workspace.id}/fund`, {
        method: 'POST',
        body: JSON.stringify({ amountUsd: Number(fundAmount), actorEmail: s.user.email }),
      });
      setShowFundModal(false);
      await load();
    } finally {
      setFunding(false);
    }
  }

  if (loading || !overview) {
    return (
      <div className="py-24 flex items-center justify-center text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span className="text-sm font-mono">Loading workspace telemetry…</span>
      </div>
    );
  }

  const splitChartData = members
    .filter((m) => m.splitBps > 0)
    .map((m) => ({
      name: m.fullName.split(' ')[0],
      pct: Number((m.splitBps / 100).toFixed(1)),
      bps: m.splitBps,
    }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-1">
            Isolated Non-Custodial Vault
          </div>
          <h1 className="font-display text-3xl font-bold text-white">{overview.workspace.name}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono flex flex-wrap items-center gap-2">
            <span>Contract:</span>
            <a
              href={`https://stellar.expert/explorer/testnet/contract/${overview.workspace.vaultContractId}`}
              target="_blank"
              rel="noreferrer"
              className="text-emerald-300 hover:underline inline-flex items-center gap-1"
            >
              {shortHex(overview.workspace.vaultContractId, 10, 8)}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
            <span>• M-of-N Policy: <span className="text-white">{overview.workspace.multisigThreshold}-of-{overview.stats.approverCount}</span></span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowFundModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-card text-sm font-semibold text-white hover:border-emerald-400/40 transition"
          >
            <Plus className="w-4 h-4 text-emerald-400" /> Deposit USDC
          </button>
          <Link
            href="/dashboard/payroll"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-sm font-semibold hover:brightness-110 transition shadow-lg shadow-emerald-500/20"
          >
            <Cpu className="w-4 h-4" /> Run Confidential Payroll
          </Link>
        </div>
      </div>

      {/* KPI Bento Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
            <span>Vault USDC Balance</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-display text-2xl font-bold text-white sensitive-value">
            {formatUsd(overview.workspace.vaultBalanceUsd)}
          </div>
          <div className="text-[11px] font-mono text-emerald-400 mt-1.5">Non-Custodial Soroban SAC</div>
        </div>

        <div className="glass-card glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
            <span>Monthly Payroll</span>
            <Lock className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="font-display text-2xl font-bold text-white sensitive-value">
            {formatUsd(overview.stats.monthlyPayrollUsd)}
          </div>
          <div className="text-[11px] font-mono text-indigo-300 mt-1.5">
            {overview.stats.memberCount} members • DEK Encrypted
          </div>
        </div>

        <div className="glass-card glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
            <span>Est. FX/Wire Savings</span>
            <TrendingDown className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="font-display text-2xl font-bold text-cyan-300 sensitive-value">
            {formatUsd(overview.stats.estimatedBankSavingsUsd)}/mo
          </div>
          <div className="text-[11px] font-mono text-zinc-400 mt-1.5">vs. SWIFT (~4.2% avg fee)</div>
        </div>

        <div className="glass-card glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
            <span>Escrowed Email Claims</span>
            <Mail className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-display text-2xl font-bold text-white">
            {overview.stats.pendingClaims} Pending
          </div>
          <div className="text-[11px] font-mono text-zinc-400 mt-1.5">
            {overview.stats.sponsoredTxCount} gasless txs sponsored
          </div>
        </div>
      </div>

      {/* Charts + Quick Actions */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-3xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Automated Revenue Split Allocation</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                On-chain <code className="text-emerald-300">split_bps</code> rules totaling{' '}
                <strong className="text-white">{(overview.stats.totalSplitBps / 100).toFixed(1)}%</strong>
              </p>
            </div>
            <Link href="/dashboard/team" className="text-xs font-medium text-emerald-300 hover:underline inline-flex items-center gap-1">
              Edit rules <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={splitChartData}>
                <XAxis dataKey="name" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} unit="%" />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  contentStyle={{
                    backgroundColor: '#0f121b',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '12px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="pct" radius={[8, 8, 0, 0]}>
                  {splitChartData.map((_, i) => (
                    <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Outbox / Magic Links */}
        <div className="glass-card rounded-3xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-white">Email Claim Outbox</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              BullMQ Worker
            </span>
          </div>
          <div className="space-y-3 flex-1">
            {overview.recentInvites.map((inv: any, idx: number) => (
              <div key={idx} className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{inv.recipient_email}</span>
                  <span className="text-[10px] font-mono text-emerald-300">{inv.status}</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 line-clamp-1">{inv.subject}</p>
                {inv.preview_token && (
                  <Link
                    href={`/claim/${inv.preview_token}`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:underline"
                  >
                    <Sparkles className="w-3 h-3" /> Open Magic Claim Link
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Confidential Payroll Runs */}
      <div className="glass-card rounded-3xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-white">Recent Confidential Batches</h2>
          <Link href="/dashboard/audit" className="text-xs font-medium text-indigo-300 hover:underline inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Open Viewing Key Audit
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                <th className="py-3 pr-4">Period</th>
                <th className="py-3 pr-4">Type</th>
                <th className="py-3 pr-4">Items / Chunks</th>
                <th className="py-3 pr-4">Total Pedersen Commit</th>
                <th className="py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-sm">
              {overview.recentRuns.map((run: any) => (
                <tr key={run.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 pr-4 font-medium text-white">{run.period_label}</td>
                  <td className="py-3.5 pr-4 text-xs font-mono text-zinc-400">{run.run_type}</td>
                  <td className="py-3.5 pr-4 font-mono text-xs text-zinc-300">
                    {run.item_count} items / {run.chunk_count} chunk(s)
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-xs text-indigo-300">
                    {shortHex(run.total_commitment_hex, 10, 6)}
                  </td>
                  <td className="py-3.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/12 text-emerald-300 border border-emerald-500/25">
                      <CheckCircle2 className="w-3 h-3" /> {run.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fund Vault Modal */}
      {showFundModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleFund} className="glass-card rounded-3xl p-6 w-full max-w-md space-y-4">
            <h3 className="font-display text-xl font-bold text-white">Deposit USDC into Soroban Vault</h3>
            <p className="text-xs text-zinc-400">
              Credits your isolated non-custodial vault (<code className="text-emerald-300">{shortHex(overview.workspace.vaultContractId)}</code>) via USDC SAC transfer.
            </p>
            <div>
              <label className="block text-xs font-mono text-zinc-400 mb-1.5">Amount (USDC)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-white/[0.05] border border-white/[0.12] text-white font-mono focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button type="button" onClick={() => setShowFundModal(false)} className="px-4 py-2 text-sm text-zinc-400 hover:text-white">
                Cancel
              </button>
              <button
                type="submit"
                disabled={funding}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 text-[#05060a] font-semibold text-sm hover:brightness-110 transition"
              >
                {funding && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirm Deposit
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
