'use client';

import { useEffect, useState } from 'react';
import { Layers, Database, Radio, Cpu, ShieldCheck, CheckCircle2, Loader2 } from 'lucide-react';
import { apiFetch, shortHex } from '@/lib/api';

export default function ArchitecturePage() {
  const [health, setHealth] = useState<any>(null);
  const [relayer, setRelayer] = useState<any>(null);
  const [indexer, setIndexer] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch('/health'),
      apiFetch('/relayer/pool'),
      apiFetch('/indexer/status'),
    ])
      .then(([h, r, i]) => {
        setHealth(h);
        setRelayer(r);
        setIndexer(i);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" /> Pinging live 4-layer stack…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-mono uppercase tracking-widest text-violet-400 mb-1">
          Live Blueprint Diagnostics
        </div>
        <h1 className="font-display text-3xl font-bold text-white">4-Layer Live Architecture</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Real-time telemetry from Neon PostgreSQL RLS, NestJS API, 24-Account Relayer Pool &amp; Stellar Soroban Testnet RPC.
        </p>
      </div>

      {/* Live Layer Status Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-5">
          <Cpu className="w-5 h-5 text-emerald-400 mb-3" />
          <div className="text-xs font-mono text-zinc-500">LAYER 1 • CLIENT</div>
          <div className="font-display font-bold text-white mt-0.5">Web Worker ZK</div>
          <div className="text-[11px] font-mono text-emerald-300 mt-1">secp256r1 Dual-ElGamal</div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <Layers className="w-5 h-5 text-indigo-400 mb-3" />
          <div className="text-xs font-mono text-zinc-500">LAYER 2 • API</div>
          <div className="font-display font-bold text-white mt-0.5">{health?.layers?.layer2_api?.modularMonolith}</div>
          <div className="text-[11px] font-mono text-emerald-300 mt-1">STATUS: {health?.layers?.layer2_api?.status}</div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <Database className="w-5 h-5 text-cyan-400 mb-3" />
          <div className="text-xs font-mono text-zinc-500">LAYER 3 • DATABASE</div>
          <div className="font-display font-bold text-white mt-0.5">Neon PostgreSQL</div>
          <div className="text-[11px] font-mono text-emerald-300 mt-1">RLS Enabled • {health?.metrics?.payroll_items} ZK items</div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <Radio className="w-5 h-5 text-violet-400 mb-3" />
          <div className="text-xs font-mono text-zinc-500">LAYER 4 • SOROBAN RPC</div>
          <div className="font-display font-bold text-white mt-0.5">
            {indexer?.sorobanTestnetRpc?.ok ? `Ledger #${indexer.sorobanTestnetRpc.latestLedger}` : 'Testnet Standby'}
          </div>
          <div className="text-[11px] font-mono text-emerald-300 mt-1">
            {indexer?.sorobanTestnetRpc?.latencyMs ? `${indexer.sorobanTestnetRpc.latencyMs}ms ping` : 'Synced Cursor'}
          </div>
        </div>
      </div>

      {/* Soroban Smart Contracts */}
      <div className="glass-card rounded-3xl p-6">
        <h2 className="font-display text-lg font-bold text-white mb-4 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-violet-400" /> Layer 4: Rust Soroban Contracts (contracts/)
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {indexer?.contracts?.map((c: any) => (
            <div key={c.name} className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-white">{c.name}</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300 shrink-0">
                  <CheckCircle2 className="w-3 h-3" /> {c.status}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-1.5">{c.role}</p>
              {c.contractId && (
                <a
                  href={c.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2.5 inline-flex items-center gap-1.5 font-mono text-[11px] text-cyan-300 hover:underline break-all"
                >
                  {c.contractId} ↗
                </a>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Relayer Channel Account Pool */}
      <div className="glass-card rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Fee-Bump Relayer Channel Pool ({relayer?.poolSize} Accounts)</h2>
            <p className="text-xs text-zinc-400">{relayer?.feeBumpModel} • Total liquidity: <strong className="text-white">{relayer?.totalXlmBalance} XLM</strong></p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-mono bg-emerald-500/12 text-emerald-300 border border-emerald-500/25">
            {relayer?.totalTxSponsored} Txs Sponsored
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
          {relayer?.accounts?.map((acc: any) => (
            <div key={acc.id} className="p-3 rounded-xl bg-black/30 border border-white/[0.06] font-mono text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-indigo-300">{shortHex(acc.publicKey, 6, 4)}</span>
                <span className="text-emerald-400">{acc.status}</span>
              </div>
              <div className="text-zinc-500 mt-1 flex justify-between">
                <span>{acc.xlmBalance} XLM</span>
                <span>{acc.txSponsoredCount} tx</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
