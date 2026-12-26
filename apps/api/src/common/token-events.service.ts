import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Subject, Observable } from 'rxjs';

export interface SessionPayload {
  sub: string;
  email: string;
  displayName: string;
  workspaceId: string;
  role: 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE';
  walletAddress: string;
  exp: number;
}

export interface LiveEvent {
  type: 'PAYROLL_CREATED' | 'PAYROLL_APPROVED' | 'PAYROLL_SETTLED' | 'CLAIM_COMPLETED' | 'OFFRAMP_UPDATED' | 'INDEXER_TICK';
  workspaceId?: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

@Injectable()
export class TokenAndEventsService {
  private events$ = new Subject<LiveEvent>();

  private getSecret(): string {
    return process.env.JWT_SECRET || 'envel-dev-jwt-secret-change-me';
  }

  signToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = 86400 * 7): string {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body: SessionPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
    const encoded = Buffer.from(JSON.stringify(body)).toString('base64url');
    const sig = createHmac('sha256', this.getSecret()).update(`${header}.${encoded}`).digest('base64url');
    return `${header}.${encoded}.${sig}`;
  }

  verifyToken(token: string): SessionPayload | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const [header, encoded, sig] = parts;
      const expected = createHmac('sha256', this.getSecret()).update(`${header}.${encoded}`).digest();
      const actual = Buffer.from(sig, 'base64url');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
      if (payload.exp < Math.floor(Date.now() / 1000)) return null;
      return payload;
    } catch {
      return null;
    }
  }

  emit(event: Omit<LiveEvent, 'timestamp'>) {
    this.events$.next({ ...event, timestamp: new Date().toISOString() });
  }

  stream(): Observable<LiveEvent> {
    return this.events$.asObservable();
  }
}
