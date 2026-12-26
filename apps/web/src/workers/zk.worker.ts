/// <reference lib="webworker" />
import { generateConfidentialPayrollItem } from '@envel/crypto';

export interface ZkWorkerRequest {
  id: string;
  amountCents: string;
  recipientPubkeyHex: string;
  auditorPubkeyHex: string;
}

self.onmessage = (event: MessageEvent<ZkWorkerRequest>) => {
  const { id, amountCents, recipientPubkeyHex, auditorPubkeyHex } = event.data;
  const start = performance.now();
  try {
    const { bundle } = generateConfidentialPayrollItem({
      amountCents: BigInt(amountCents),
      recipientPubkeyHex,
      auditorPubkeyHex,
      bitLength: 32,
    });
    const durationMs = Math.round(performance.now() - start);
    self.postMessage({ id, ok: true, bundle, durationMs });
  } catch (err: any) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
