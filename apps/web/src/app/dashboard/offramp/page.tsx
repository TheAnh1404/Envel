'use client';

import { useEffect, useState } from 'react';
import { Landmark, Banknote, Wallet, ArrowRight, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { apiFetch, getStoredSession } from '@/lib/api';

const COUNTRIES = [
  { code: 'VN', currency: 'VND', bank: 'Vietcombank •••• 8842' },
  { code: 'US', currency: 'USD', bank: 'Mercury Checking •••• 1044' },
  { code: 'EU', currency: 'EUR', bank: 'Revolut IBAN •••• 5521' },
  { code: 'SG', currency: 'SGD', bank: 'DBS Singapore •••• 3910' },
  { code: 'BR', currency: 'BRL', bank: 'MoneyGram Pickup Brazil' },
  { code: 'PH', currency: 'PHP', bank: 'GCash / BDO •••• 7731' },
  { code: 'JP', currency: 'JPY', bank: 'MUFG Tokyo •••• 2290' },
  { code: 'GB', currency: 'GBP', bank: 'Monzo UK •••• 6103' },
];

export default function OffRampPage() {
  const [rates, setRates] = useState<any>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [rail, setRail] = useState<'BANK_TRANSFER' | 'MONEYGRAM_CASH' | 'HOLD_USDC'>('BANK_TRANSFER');
  const [countryIdx, setCountryIdx] = useState(0);
  const [amountUsdc, setAmountUsdc] = useState('1500');
  const [destination, setDestination] = useState(COUNTRIES[0].bank);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const s = getStoredSession();
    if (!s) return;
    const [r, list] = await Promise.all([
      apiFetch('/ramp/rates'),
      apiFetch(`/ramp/sessions?workspaceId=${s.workspace.id}`),
    ]);
    setRates(r);
    setSessions(list);
  }

  useEffect(() => {
    load();
  }, []);

  const selectedCountry = COUNTRIES[countryIdx];
  const fx = rates?.currencies?.[selectedCountry.currency];
  const fee = rail === 'MONEYGRAM_CASH' ? 0.5 : rail === 'BANK_TRANSFER' ? 0.25 : 0;
  const estFiat = fx ? Math.max(0, Number(amountUsdc || 0) - fee) * fx.rate : 0;

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    const s = getStoredSession();
    if (!s) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await apiFetch('/ramp/sep24/withdraw', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: s.workspace.id,
          rail,
          destinationLabel: destination,
          countryCode: selectedCountry.code,
          fiatCurrency: selectedCountry.currency,
          amountUsdc: Number(amountUsdc),
          actorEmail: s.user.email,
        }),
      });
      setMsg(`SEP-24 withdrawal initiated! Reference: ${res.session.reference_code} (${res.session.sep24_tx_id})`);
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  async function advanceSession(id: string, nextStatus: 'PROCESSING' | 'COMPLETED') {
    const s = getStoredSession();
    if (!s) return;
    await apiFetch('/ramp/sep24/webhook', {
      method: 'POST',
      body: JSON.stringify({ workspaceId: s.workspace.id, sessionId: id, status: nextStatus }),
    });
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-1">
          Stellar Asset &amp; Ramp Layer • SEP-24 Anchor Network
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Global Cash-Out &amp; Off-Ramp</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Withdraw confidential USDC directly to local bank accounts or MoneyGram cash pickup in 170+ countries.
        </p>
      </div>

      {msg && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      <div className="grid lg:grid-cols-5 gap-6">
        <form onSubmit={handleWithdraw} className="lg:col-span-2 glass-card rounded-3xl p-6 space-y-5">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'BANK_TRANSFER' as const, label: 'Bank', icon: Landmark },
              { id: 'MONEYGRAM_CASH' as const, label: 'MoneyGram', icon: Banknote },
              { id: 'HOLD_USDC' as const, label: 'Hold USDC', icon: Wallet },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRail(item.id)}
                className={`p-3 rounded-2xl border text-center transition flex flex-col items-center gap-1.5 ${
                  rail === item.id
                    ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-[11px] font-semibold">{item.label}</span>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-mono text-zinc-400 mb-1.5">Amount (USDC)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={amountUsdc}
              onChange={(e) => setAmountUsdc(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/[0.1] font-mono text-lg text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-zinc-400 mb-1.5">Destination Country / Currency</label>
            <select
              value={countryIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setCountryIdx(idx);
                setDestination(COUNTRIES[idx].bank);
              }}
              className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-emerald-400"
            >
              {COUNTRIES.map((c, i) => (
                <option key={c.code} value={i} className="bg-[#0b0d14]">
                  {c.code} — {c.currency} ({c.bank})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-mono text-zinc-400 mb-1.5">Account / Pickup Label</label>
            <input
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-1.5 text-xs">
            <div className="flex justify-between text-zinc-400">
              <span>SEP-24 Anchor Fee</span>
              <span className="font-mono text-white">${fee.toFixed(2)} USDC</span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Exchange Rate</span>
              <span className="font-mono text-white">1 USDC = {fx?.rate?.toLocaleString() ?? 1} {selectedCountry.currency}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-white/[0.06] font-semibold text-sm">
              <span className="text-white">You Receive</span>
              <span className="font-mono text-emerald-300">
                {fx?.symbol}{estFiat.toLocaleString('en-US', { maximumFractionDigits: 2 })} {selectedCountry.currency}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#05060a] font-bold text-sm inline-flex items-center justify-center gap-2 hover:brightness-110 transition"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            Launch SEP-24 Withdrawal
          </button>
        </form>

        {/* Settlement History */}
        <div className="lg:col-span-3 glass-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">Anchor Settlements &amp; Webhooks</h2>
            <span className="text-[11px] font-mono text-zinc-500">{rates?.anchorDomain || 'testanchor.stellar.org'}</span>
          </div>

          <div className="space-y-3">
            {sessions.map((s) => (
              <div key={s.id} className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white text-sm">{s.destination_label}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.06] text-zinc-300">
                      {s.rail}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-zinc-400 mt-1">
                    {Number(s.amount_usdc).toFixed(2)} USDC →{' '}
                    <span className="text-emerald-300">
                      {Number(s.estimated_fiat).toLocaleString()} {s.fiat_currency}
                    </span>{' '}
                    • Ref: {s.reference_code}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono border ${
                    s.status === 'COMPLETED'
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                  }`}>
                    {s.status}
                  </span>
                  {s.status !== 'COMPLETED' && (
                    <button
                      onClick={() => advanceSession(s.id, s.status === 'PENDING_ANCHOR' ? 'PROCESSING' : 'COMPLETED')}
                      className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 transition"
                      title="Simulate SEP-24 Anchor Webhook"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
