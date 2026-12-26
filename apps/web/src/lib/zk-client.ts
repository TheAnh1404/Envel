import { generateConfidentialPayrollItem, type ConfidentialPayrollProofBundle } from '@envel/crypto';

export interface ProveTaskInput {
  id: string;
  amountCents: string;
  recipientPubkeyHex: string;
  auditorPubkeyHex: string;
}

export interface ProveTaskOutput {
  id: string;
  bundle: ConfidentialPayrollProofBundle;
  durationMs: number;
}

/**
 * Runs real Dual ElGamal + Pedersen + Sigma Equality + 32-bit Range ZK proving
 * inside a dedicated Web Worker (non-blocking UI thread!).
 * Falls back cleanly to async main-thread slicing if Worker isn't available.
 */
export async function proveBatchInBrowser(
  tasks: ProveTaskInput[],
  onProgress?: (done: number, total: number, last: ProveTaskOutput) => void
): Promise<ProveTaskOutput[]> {
  const results: ProveTaskOutput[] = [];

  let worker: Worker | null = null;
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('../workers/zk.worker.ts', import.meta.url));
    } catch {
      worker = null;
    }
  }

  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    let out: ProveTaskOutput;

    if (worker) {
      out = await new Promise<ProveTaskOutput>((resolve, reject) => {
        const handler = (ev: MessageEvent<any>) => {
          if (ev.data?.id !== t.id) return;
          worker!.removeEventListener('message', handler);
          if (ev.data.ok) {
            resolve({ id: t.id, bundle: ev.data.bundle, durationMs: ev.data.durationMs });
          } else {
            reject(new Error(ev.data.error));
          }
        };
        worker!.addEventListener('message', handler);
        worker!.postMessage(t);
      });
    } else {
      await new Promise((r) => setTimeout(r, 15));
      const start = performance.now();
      const { bundle } = generateConfidentialPayrollItem({
        amountCents: BigInt(t.amountCents),
        recipientPubkeyHex: t.recipientPubkeyHex,
        auditorPubkeyHex: t.auditorPubkeyHex,
        bitLength: 32,
      });
      out = { id: t.id, bundle, durationMs: Math.round(performance.now() - start) };
    }

    results.push(out);
    onProgress?.(i + 1, tasks.length, out);
  }

  if (worker) {
    worker.terminate();
  }
  return results;
}
