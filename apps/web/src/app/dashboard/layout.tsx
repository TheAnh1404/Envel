'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Cpu,
  ShieldCheck,
  FileText,
  Landmark,
  Layers,
  Lock,
  LogOut,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  Menu,
  X,
} from 'lucide-react';
import { apiFetch, clearSession, getStoredSession, saveSession, shortHex, type SessionData } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/team', label: 'Team & CSV', icon: Users },
  { href: '/dashboard/payroll', label: 'ZK Payroll Runner', icon: Cpu, badge: 'WASM' },
  { href: '/dashboard/audit', label: 'Viewing Key Audit', icon: ShieldCheck },
  { href: '/dashboard/payslips', label: 'Private Payslips', icon: FileText },
  { href: '/dashboard/offramp', label: 'SEP-24 Cash-Out', icon: Landmark },
  { href: '/dashboard/architecture', label: '4-Layer Blueprint', icon: Layers },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<SessionData | null>(null);
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const existing = getStoredSession();
    if (existing) {
      setSession(existing);
      setBooting(false);
      return;
    }
    // Auto-bootstrap demo OWNER session so direct navigation always feels seamless
    apiFetch('/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role: 'OWNER' }),
    })
      .then((res) => {
        saveSession(res);
        setSession(res);
      })
      .catch(() => {
        router.push('/login');
      })
      .finally(() => setBooting(false));
  }, [router]);

  function handleLogout() {
    clearSession();
    router.push('/login');
  }

  async function switchRole(role: 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE') {
    const res = await apiFetch('/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    saveSession(res);
    setSession(res);
    window.location.reload();
  }

  if (booting || !session) {
    return (
      <div className="min-h-screen bg-[#05060a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-zinc-400">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
          <span className="text-sm font-mono">Loading isolated workspace vault…</span>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full p-4">
      <Link href="/" className="flex items-center gap-2.5 px-2 py-2 mb-5">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-indigo-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Lock className="w-4 h-4 text-[#05060a]" strokeWidth={2.5} />
        </div>
        <div>
          <div className="font-display text-lg font-bold leading-none text-white">envel</div>
          <div className="text-[10px] font-mono text-emerald-400 mt-0.5">{session.workspace.name}</div>
        </div>
      </Link>

      {/* Vault Chip */}
      <div className="mb-5 px-3 py-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
          <span>Soroban Vault</span>
          <span className="flex items-center gap-1 text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Testnet
          </span>
        </div>
        <div className="font-mono text-xs text-zinc-200 mt-1 truncate">
          {shortHex(session.workspace.vaultContractId, 8, 6)}
        </div>
      </div>

      {/* Navigation */}
      <nav className="space-y-1 flex-1">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                active
                  ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/25'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <item.icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.badge && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}

        <div className="pt-4 mt-4 border-t border-white/[0.06]">
          <Link
            href="/claim/envel-demo-claim-anh-2026"
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-cyan-300 hover:bg-cyan-500/10 border border-transparent hover:border-cyan-500/20 transition"
          >
            <Mail className="w-4 h-4" />
            Employee Claim Link
          </Link>
        </div>
      </nav>

      {/* Role Switcher */}
      <div className="pt-4 mt-4 border-t border-white/[0.06] space-y-3">
        <div>
          <label className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500 px-1 mb-1.5">
            Demo RBAC Role
          </label>
          <select
            value={session.user.role}
            onChange={(e) => switchRole(e.target.value as any)}
            className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-emerald-400/50"
          >
            <option value="OWNER" className="bg-[#0b0d14]">OWNER (Linh Nguyen)</option>
            <option value="APPROVER" className="bg-[#0b0d14]">APPROVER (Minh Tran)</option>
            <option value="ACCOUNTANT" className="bg-[#0b0d14]">ACCOUNTANT (Hoang Le)</option>
            <option value="EMPLOYEE" className="bg-[#0b0d14]">EMPLOYEE (Sofia Chen)</option>
          </select>
        </div>

        <div className="flex items-center justify-between px-2 py-1.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{session.user.displayName}</div>
            <div className="text-[11px] text-zinc-500 truncate">{session.user.email}</div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.06] transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#05060a] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-white/[0.07] bg-[#080a10] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#080a10] border-r border-white/[0.1] h-full">{sidebarContent}</div>
          <button className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 border-b border-white/[0.06] bg-[#05060a]/80 backdrop-blur-xl px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg text-zinc-400 hover:text-white"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-zinc-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Fee-Bump Relayer: <strong className="text-zinc-200">24 Accounts Ready</strong></span>
              <span className="text-zinc-700">•</span>
              <span>RLS Tenant Isolation: <strong className="text-emerald-300">Active</strong></span>
            </div>
          </div>

          <button
            onClick={() => setPrivacyBlur((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
              privacyBlur
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-white/[0.04] border-white/[0.1] text-zinc-300 hover:text-white'
            }`}
          >
            {privacyBlur ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {privacyBlur ? 'Shielded' : 'Privacy Mode'}
          </button>
        </header>

        <main className={`flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto ${privacyBlur ? '[&_.sensitive-value]:blur-md [&_.sensitive-value]:select-none' : ''}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
