/**
 * Abort-aware sleep used across the HTTP retry loop and the polling
 * helper. Resolves after `ms` elapses or rejects with
 * {@link KashAbortedError} when the optional `signal` is aborted —
 * whichever happens first. Lifting this into a shared module keeps
 * the abort semantics identical between retry backoff and inter-poll
 * waits, so consumers see the same error class regardless of where
 * the cancellation interrupted the SDK.
 */

import { KashAbortedError, type KashError } from '../errors.js';

/** The shortest pause a `Retry-After` can ask for: `0` must not repeat without a pause. */
const MIN_RETRY_AFTER_MS = 1_000;

/** The pause an answer's `Retry-After` asks for, at least a second; `undefined` without one. */
export function retryAfterDelayMs(err: KashError): number | undefined {
  if (err.retryAfterSeconds === undefined) return undefined;
  return Math.max(MIN_RETRY_AFTER_MS, err.retryAfterSeconds * 1000);
}

export async function sleepWithAbort(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (ms <= 0) {
    if (signal?.aborted) {
      throw new KashAbortedError('Aborted by caller.', {
        code: 'SDK_ABORTED',
        cause: signal.reason,
      });
    }
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = (): void => {
      cleanup();
      reject(
        new KashAbortedError('Aborted by caller.', {
          code: 'SDK_ABORTED',
          cause: signal?.reason,
        })
      );
    };
    function cleanup(): void {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort);
    }
  });
}
