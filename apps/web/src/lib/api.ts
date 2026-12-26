export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface SessionData {
  token: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    role: 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE';
    walletAddress: string;
    elgamalPubkeyHex?: string;
  };
  workspace: {
    id: string;
    name: string;
    slug: string;
    vaultContractId: string;
    multisigThreshold: number;
  };
}

const SESSION_KEY = 'envel_session_v1';

export function getStoredSession(): SessionData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SessionData) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: SessionData): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_KEY);
}

export async function apiFetch<T = any>(path: string, init?: RequestInit): Promise<T> {
  const session = getStoredSession();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }

  const res = await fetch(`${API_URL}/api${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = `API error ${res.status}`;
    try {
      const err = await res.json();
      msg = err.message || err.error || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function shortHex(hex?: string | null, start = 8, end = 6): string {
  if (!hex) return '—';
  if (hex.length <= start + end + 3) return hex;
  return `${hex.slice(0, start)}…${hex.slice(-end)}`;
}
