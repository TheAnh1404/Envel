'use client';

import { useEffect, useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Loader2, Shield, Users } from 'lucide-react';
import { parsePayrollCsv, SAMPLE_PAYROLL_CSV, type CsvParseResult } from '@envel/crypto';
import { apiFetch, formatUsd, getStoredSession, shortHex } from '@/lib/api';

export default function TeamAndCsvPage() {
  const [members, setMembers] = useState<any[]>([]);
  const [csvText, setCsvText] = useState('');
  const [parsed, setParsed] = useState<CsvParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [threshold, setThreshold] = useState(2);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function load() {
    const s = getStoredSession();
    if (!s) return;
    const [mem, ov] = await Promise.all([
      apiFetch(`/workspaces/${s.workspace.id}/members`),
      apiFetch(`/workspaces/${s.workspace.id}/overview`),
    ]);
    setMembers(mem);
    setThreshold(ov.workspace.multisigThreshold);
  }

  useEffect(() => {
    load();
  }, []);

  function handleParse(text: string) {
    setCsvText(text);
    setParsed(parsePayrollCsv(text));
    setStatusMsg(null);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleParse(String(reader.result || ''));
    reader.readAsText(file);
  }

  async function handleImport() {
    if (!parsed || parsed.rows.length === 0) return;
    const s = getStoredSession();
    if (!s) return;
    setImporting(true);
    try {
      await apiFetch(`/workspaces/${s.workspace.id}/members/import-csv`, {
        method: 'POST',
        body: JSON.stringify({
          actorEmail: s.user.email,
          rows: parsed.rows.map((r) => ({
            email: r.email,
            name: r.name,
            role: r.role,
            amountCents: r.amountCents.toString(),
            splitBps: r.splitBps,
            department: r.department,
          })),
        }),
      });
      setStatusMsg(`Imported ${parsed.rows.length} members — salaries encrypted with tenant DEK (AES-256-GCM).`);
      setParsed(null);
      setCsvText('');
      await load();
    } finally {
      setImporting(false);
    }
  }

  async function handleThresholdSave(val: number) {
    const s = getStoredSession();
    if (!s) return;
    setThreshold(val);
    await apiFetch(`/workspaces/${s.workspace.id}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({ multisigThreshold: val }),
    });
    setStatusMsg(`M-of-N Multisig threshold updated to ${val}.`);
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-mono uppercase tracking-widest text-indigo-400 mb-1">
          Layer 1 &amp; Layer 3 • Client-Side CSV Parsing &amp; Envelope Encryption
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Team, CSV Import &amp; Multisig</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Upload payroll CSV files. Plaintext is validated in browser RAM and stored encrypted at rest using per-tenant AES-256-GCM DEK.
        </p>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
        </div>
      )}

      {/* CSV Uploader + Multisig Policy */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" /> Import Payroll CSV
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleParse(SAMPLE_PAYROLL_CSV)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] text-emerald-300 transition"
              >
                Load Sample CSV
              </button>
              <label className="cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-400 text-[#05060a] hover:brightness-110 transition inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Choose .csv File
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileUpload} />
              </label>
            </div>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => handleParse(e.target.value)}
            rows={5}
            placeholder="email,name,role,amount_usd,split_bps,department&#10;alice@company.io,Alice Tan,EMPLOYEE,6500.00,1500,Engineering"
            className="w-full rounded-2xl bg-black/40 border border-white/[0.08] p-4 font-mono text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-emerald-400/50"
          />

          {parsed && (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-emerald-300">
                  Parsed {parsed.rows.length} valid rows • Total {formatUsd(parsed.totalUsd)} • Split {(parsed.totalSplitBps / 100).toFixed(1)}%
                </span>
                {parsed.errors.length > 0 && (
                  <span className="text-rose-400 inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {parsed.errors.length} error(s)
                  </span>
                )}
              </div>

              <button
                onClick={handleImport}
                disabled={importing || parsed.rows.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-sm font-semibold hover:brightness-110 transition disabled:opacity-50"
              >
                {importing && <Loader2 className="w-4 h-4 animate-spin" />}
                Encrypt &amp; Sync {parsed.rows.length} Members to Vault
              </button>
            </div>
          )}
        </div>

        {/* M-of-N Policy Card */}
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-indigo-300">
            <Shield className="w-5 h-5" />
            <h2 className="font-display text-lg font-bold text-white">M-of-N Multisig Policy</h2>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Required co-founder Passkey (FaceID/TouchID) approvals before <code className="text-indigo-300">PayrollVaultContract.execute_batch</code> settles funds.
          </p>
          <div className="grid grid-cols-3 gap-2 pt-2">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                onClick={() => handleThresholdSave(n)}
                className={`py-3 rounded-xl font-mono text-sm font-bold border transition ${
                  threshold === n
                    ? 'bg-indigo-500/20 border-indigo-400 text-white'
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                }`}
              >
                {n}-of-N
              </button>
            ))}
          </div>
          <div className="text-[11px] text-zinc-500 pt-2">
            Currently active approvers: <strong className="text-white">{members.filter((m) => m.role === 'OWNER' || m.role === 'APPROVER').length}</strong> (OWNER &amp; APPROVER roles)
          </div>
        </div>
      </div>

      {/* Team Directory */}
      <div className="glass-card rounded-3xl p-6">
        <h2 className="font-display text-lg font-bold text-white mb-4 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-400" /> Workspace Directory ({members.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                <th className="py-3 pr-4">Member</th>
                <th className="py-3 pr-4">Role</th>
                <th className="py-3 pr-4">Department</th>
                <th className="py-3 pr-4">Salary (DEK)</th>
                <th className="py-3 pr-4">Revenue Split</th>
                <th className="py-3 pr-4">Passkey Wallet</th>
                <th className="py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-sm">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 pr-4">
                    <div className="font-semibold text-white">{m.fullName}</div>
                    <div className="text-xs text-zinc-500">{m.email}</div>
                  </td>
                  <td className="py-3.5 pr-4">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-white/[0.05] border border-white/[0.1] text-zinc-300">
                      {m.role}
                    </span>
                  </td>
                  <td className="py-3.5 pr-4 text-xs text-zinc-400">{m.department}</td>
                  <td className="py-3.5 pr-4 font-mono text-white sensitive-value">{formatUsd(m.salaryUsd)}</td>
                  <td className="py-3.5 pr-4 font-mono text-xs text-emerald-300">
                    {(m.splitBps / 100).toFixed(1)}% <span className="text-zinc-600">({m.splitBps} bps)</span>
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-xs text-indigo-300">{shortHex(m.walletAddress, 6, 5)}</td>
                  <td className="py-3.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                      m.status === 'ACTIVE'
                        ? 'bg-emerald-500/12 text-emerald-300'
                        : 'bg-amber-500/12 text-amber-300'
                    }`}>
                      {m.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
