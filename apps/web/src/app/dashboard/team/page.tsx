'use client';

import { useEffect, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Shield,
  Users,
  UserPlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { parsePayrollCsv, SAMPLE_PAYROLL_CSV, type CsvParseResult } from '@envel/crypto';
import { apiFetch, formatUsd, getStoredSession, shortHex } from '@/lib/api';

const EMPTY_FORM = {
  email: '',
  fullName: '',
  role: 'EMPLOYEE' as 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE',
  department: 'Engineering',
  salaryUsd: '5000',
  splitBps: '0',
  status: 'INVITED',
};

export default function TeamAndCsvPage() {
  const [members, setMembers] = useState<any[]>([]);
  const [csvText, setCsvText] = useState('');
  const [parsed, setParsed] = useState<CsvParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [threshold, setThreshold] = useState(2);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add / Edit Member modal state
  const [showModal, setShowModal] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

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

  function openAddModal() {
    setEditingMemberId(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  }

  function openEditModal(m: any) {
    setEditingMemberId(m.id);
    setForm({
      email: m.email,
      fullName: m.fullName,
      role: m.role,
      department: m.department,
      salaryUsd: String(m.salaryUsd),
      splitBps: String(m.splitBps),
      status: m.status,
    });
    setShowModal(true);
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    const s = getStoredSession();
    if (!s) return;
    setSaving(true);
    try {
      if (editingMemberId) {
        await apiFetch(`/workspaces/${s.workspace.id}/members/${editingMemberId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: form.fullName,
            role: form.role,
            department: form.department,
            salaryUsd: Number(form.salaryUsd),
            splitBps: Number(form.splitBps),
            status: form.status,
          }),
        });
        setStatusMsg(`Updated ${form.fullName} — salary re-encrypted with tenant DEK.`);
      } else {
        await apiFetch(`/workspaces/${s.workspace.id}/members`, {
          method: 'POST',
          body: JSON.stringify({
            email: form.email,
            fullName: form.fullName,
            role: form.role,
            department: form.department,
            salaryUsd: Number(form.salaryUsd),
            splitBps: Number(form.splitBps),
            actorEmail: s.user.email,
          }),
        });
        setStatusMsg(`Invited ${form.email} (${form.role}) to workspace vault!`);
      }
      setShowModal(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMember(m: any) {
    const s = getStoredSession();
    if (!s) return;
    if (!window.confirm(`Remove ${m.fullName} (${m.email}) from workspace?`)) return;
    await apiFetch(`/workspaces/${s.workspace.id}/members/${m.id}`, { method: 'DELETE' });
    setStatusMsg(`Removed ${m.fullName} from workspace.`);
    await load();
  }

  const totalSplitBps = members.reduce((sum, m) => sum + Number(m.splitBps || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-widest text-indigo-400 mb-1">
            Layer 1 &amp; Layer 3 • Client-Side CSV Parsing &amp; Envelope Encryption
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Team, CSV Import &amp; Multisig</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Add individual members via email or bulk import CSV. Salaries are encrypted at rest using per-tenant AES-256-GCM DEK.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] text-sm font-bold hover:brightness-110 transition shadow-lg shadow-emerald-500/20"
        >
          <UserPlus className="w-4 h-4" /> Invite Member
        </button>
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
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" /> Bulk Import Payroll CSV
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
          <div className="text-[11px] text-zinc-500 pt-2 space-y-1">
            <div>Active approvers: <strong className="text-white">{members.filter((m) => m.role === 'OWNER' || m.role === 'APPROVER').length}</strong></div>
            <div>
              Total split_bps:{' '}
              <strong className={totalSplitBps === 10000 ? 'text-emerald-300' : 'text-amber-300'}>
                {(totalSplitBps / 100).toFixed(1)}% ({totalSplitBps} bps)
              </strong>
            </div>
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
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 text-right">Actions</th>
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
                    {(m.splitBps / 100).toFixed(1)}% <span className="text-zinc-600">({m.splitBps})</span>
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-xs text-indigo-300">{shortHex(m.walletAddress, 6, 5)}</td>
                  <td className="py-3.5 pr-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                      m.status === 'ACTIVE'
                        ? 'bg-emerald-500/12 text-emerald-300'
                        : 'bg-amber-500/12 text-amber-300'
                    }`}>
                      {m.status}
                    </span>
                  </td>
                  <td className="py-3.5 text-right whitespace-nowrap">
                    <button
                      onClick={() => openEditModal(m)}
                      className="p-2 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-white/[0.06] transition"
                      title="Edit member"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteMember(m)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-white/[0.06] transition"
                      title="Remove member"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Member Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveMember} className="glass-card rounded-3xl p-6 w-full max-w-md space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                {editingMemberId ? 'Edit Team Member' : 'Invite Team Member'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-[11px] font-mono text-zinc-400 mb-1">Full Name</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-mono text-zinc-400 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  disabled={!!editingMemberId}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white disabled:opacity-50 focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-zinc-400 mb-1">Role (RBAC)</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as any })}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-emerald-400"
                >
                  <option value="EMPLOYEE" className="bg-[#0b0d14]">EMPLOYEE</option>
                  <option value="APPROVER" className="bg-[#0b0d14]">APPROVER</option>
                  <option value="ACCOUNTANT" className="bg-[#0b0d14]">ACCOUNTANT</option>
                  <option value="OWNER" className="bg-[#0b0d14]">OWNER</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-zinc-400 mb-1">Department</label>
                <input
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-zinc-400 mb-1">Monthly Salary (USD)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={form.salaryUsd}
                  onChange={(e) => setForm({ ...form, salaryUsd: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-zinc-400 mb-1">Revenue Split (bps)</label>
                <input
                  type="number"
                  min="0"
                  max="10000"
                  value={form.splitBps}
                  onChange={(e) => setForm({ ...form, splitBps: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm font-mono text-emerald-300 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm text-zinc-400 hover:text-white">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 text-[#05060a] font-bold text-sm hover:brightness-110 transition"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingMemberId ? 'Save Changes' : 'Send Invite'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
