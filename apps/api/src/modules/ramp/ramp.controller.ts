import { BadRequestException, Body, Controller, Get, NotFoundException, Post, Query } from '@nestjs/common';
import { CoreService } from '../../common/core.service';
import { TokenAndEventsService } from '../../common/token-events.service';

const FX_RATES: Record<string, { rate: number; symbol: string; label: string }> = {
  VND: { rate: 25390, symbol: '₫', label: 'Vietnamese Dong' },
  USD: { rate: 1, symbol: '$', label: 'US Dollar' },
  EUR: { rate: 0.92, symbol: '€', label: 'Euro' },
  GBP: { rate: 0.79, symbol: '£', label: 'British Pound' },
  SGD: { rate: 1.34, symbol: 'S$', label: 'Singapore Dollar' },
  JPY: { rate: 156.2, symbol: '¥', label: 'Japanese Yen' },
  BRL: { rate: 5.82, symbol: 'R$', label: 'Brazilian Real' },
  PHP: { rate: 58.1, symbol: '₱', label: 'Philippine Peso' },
};

@Controller('ramp')
export class RampController {
  constructor(
    private readonly core: CoreService,
    private readonly events: TokenAndEventsService
  ) {}

  @Get('rates')
  getRates() {
    return {
      anchorDomain: process.env.SEP24_ANCHOR_DOMAIN || 'testanchor.stellar.org',
      rails: [
        { id: 'BANK_TRANSFER', label: 'Direct Local Bank (SEP-24)', feeUsdc: 0.25, eta: '2–15 mins', countries: '90+ countries' },
        { id: 'MONEYGRAM_CASH', label: 'MoneyGram Cash-Out', feeUsdc: 0.5, eta: 'Instant pickup', countries: '170+ countries' },
        { id: 'HOLD_USDC', label: 'Hold USDC in Passkey Wallet', feeUsdc: 0.0, eta: 'Instant', countries: 'Global' },
      ],
      currencies: FX_RATES,
    };
  }

  @Get('sessions')
  async listSessions(@Query('workspaceId') workspaceId: string) {
    if (!workspaceId) throw new BadRequestException('workspaceId is required');
    return this.core.withTenant(workspaceId, async (client) => {
      const res = await client.query(`SELECT * FROM offramp_sessions ORDER BY created_at DESC LIMIT 30`);
      return res.rows;
    });
  }

  @Post('sep24/withdraw')
  async createWithdraw(
    @Body()
    body: {
      workspaceId: string;
      rail: 'BANK_TRANSFER' | 'MONEYGRAM_CASH' | 'HOLD_USDC';
      destinationLabel: string;
      countryCode: string;
      fiatCurrency: string;
      amountUsdc: number;
      actorEmail?: string;
    }
  ) {
    const amount = Number(body.amountUsdc);
    if (!body.workspaceId || !Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Valid workspaceId and positive amountUsdc required');
    }

    const fx = FX_RATES[body.fiatCurrency] ?? FX_RATES.USD;
    const feeUsdc = body.rail === 'MONEYGRAM_CASH' ? 0.5 : body.rail === 'BANK_TRANSFER' ? 0.25 : 0;
    const netUsdc = Math.max(0, amount - feeUsdc);
    const estimatedFiat = Number((netUsdc * fx.rate).toFixed(2));
    const sep24TxId = `sep24_${this.core.crypto.sha256Hex(`${body.workspaceId}:${Date.now()}`).slice(0, 12)}`;
    const refPrefix = body.rail === 'MONEYGRAM_CASH' ? 'MG' : body.rail === 'BANK_TRANSFER' ? 'ENV' : 'USDC';
    const referenceCode = `${refPrefix}-${body.countryCode}-${Math.floor(1000 + Math.random() * 9000)}`;

    const session = await this.core.withTenant(body.workspaceId, async (client) => {
      const res = await client.query(
        `INSERT INTO offramp_sessions (
          workspace_id, anchor_domain, rail, destination_label, country_code, fiat_currency,
          amount_usdc, estimated_fiat, fee_usdc, status, reference_code, sep24_tx_id, webhook_payload
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        RETURNING *`,
        [
          body.workspaceId,
          process.env.SEP24_ANCHOR_DOMAIN || 'testanchor.stellar.org',
          body.rail,
          body.destinationLabel,
          body.countryCode,
          body.fiatCurrency,
          amount,
          estimatedFiat,
          feeUsdc,
          body.rail === 'HOLD_USDC' ? 'COMPLETED' : 'PENDING_ANCHOR',
          referenceCode,
          sep24TxId,
          JSON.stringify({ protocol: 'SEP-24', kind: 'withdrawal', rate: fx.rate, initiatedBy: body.actorEmail ?? 'employee@envel.io' }),
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (workspace_id, actor_email, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'SEP24_WITHDRAW_INITIATED', 'offramp_session', $3, $4)`,
        [body.workspaceId, body.actorEmail ?? 'employee@envel.io', res.rows[0].id, JSON.stringify({ rail: body.rail, amountUsdc: amount, fiatCurrency: body.fiatCurrency })]
      );

      return res.rows[0];
    });

    this.events.emit({
      type: 'OFFRAMP_UPDATED',
      workspaceId: body.workspaceId,
      payload: { sessionId: session.id, status: session.status, referenceCode },
    });

    return { ok: true, session };
  }

  @Post('sep24/webhook')
  async advanceWebhook(
    @Body() body: { workspaceId: string; sessionId: string; status: 'PROCESSING' | 'COMPLETED' }
  ) {
    const updated = await this.core.withTenant(body.workspaceId, async (client) => {
      const res = await client.query(
        `UPDATE offramp_sessions
         SET status = $1,
             webhook_payload = COALESCE(webhook_payload, '{}'::jsonb) || $2::jsonb,
             updated_at = now()
         WHERE id = $3
         RETURNING *`,
        [body.status, JSON.stringify({ lastWebhookAt: new Date().toISOString(), status: body.status }), body.sessionId]
      );
      if (res.rows.length === 0) throw new NotFoundException('Off-ramp session not found');
      return res.rows[0];
    });

    this.events.emit({
      type: 'OFFRAMP_UPDATED',
      workspaceId: body.workspaceId,
      payload: { sessionId: updated.id, status: updated.status },
    });

    return { ok: true, session: updated };
  }
}
