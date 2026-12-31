/**
 * The caller's lifecycle hooks (request / response / retry / error), as the
 * HTTP layer fires them: it says what happened, this builds the event and
 * keeps a hook that throws out of the request path.
 */

import {
  KashNetworkError,
  KashRateLimitError,
  KashTimeoutError,
  type KashError,
} from '../errors.js';

import type { KashClientHooks, RateLimitState, RetryHookEvent } from './config.js';
import type { parseDeprecationHeaders } from './response-headers.js';

/** What the events report about the request itself. */
type HookedRequest = {
  readonly method: string;
  readonly idempotencyKey?: string;
};

export class RequestHooks {
  constructor(private readonly hooks: KashClientHooks) {}

  fireRequest(opts: HookedRequest, url: string, attempt: number): void {
    if (!this.hooks.onRequest) return;
    safeFire(this.hooks.onRequest, {
      method: opts.method,
      url,
      attempt: attempt + 1,
      idempotencyKey: opts.idempotencyKey,
    });
  }

  fireResponse(
    opts: HookedRequest,
    url: string,
    attempt: number,
    status: number | undefined,
    startedAt: number,
    requestId: string | undefined,
    rateLimit: RateLimitState | null,
    apiVersion: string | undefined,
    idempotentReplay: boolean,
    deprecation: ReturnType<typeof parseDeprecationHeaders>,
    notModified: boolean
  ): void {
    if (!this.hooks.onResponse) return;
    safeFire(this.hooks.onResponse, {
      method: opts.method,
      url,
      attempt: attempt + 1,
      idempotencyKey: opts.idempotencyKey,
      status: status ?? 0,
      durationMs: nowMs() - startedAt,
      requestId,
      rateLimit,
      apiVersion,
      idempotentReplay,
      deprecation,
      notModified,
    });
  }

  fireRetry(
    opts: HookedRequest,
    url: string,
    attempt: number,
    err: KashError,
    delayMs: number
  ): void {
    if (!this.hooks.onRetry) return;
    safeFire(this.hooks.onRetry, {
      method: opts.method,
      url,
      attempt: attempt + 1,
      idempotencyKey: opts.idempotencyKey,
      reason: retryReason(err),
      delayMs,
    });
  }

  fireError(
    opts: HookedRequest,
    url: string,
    attempt: number,
    err: KashError,
    durationMs: number
  ): void {
    if (!this.hooks.onError) return;
    safeFire(this.hooks.onError, {
      method: opts.method,
      url,
      attempt: attempt + 1,
      idempotencyKey: opts.idempotencyKey,
      status: err.statusCode,
      code: err.code,
      durationMs,
    });
  }
}

function retryReason(err: KashError): RetryHookEvent['reason'] {
  if (err.code === 'IDEMPOTENCY_REQUEST_IN_PROGRESS') return 'idempotency_in_progress';
  if (err instanceof KashRateLimitError) return 'rate_limit';
  if (err instanceof KashTimeoutError) return 'timeout';
  if (err instanceof KashNetworkError) return 'network';
  return 'server_error';
}

/**
 * `performance.now()` when available, otherwise `Date.now()`. The
 * relative measurements we use (request duration) work either way.
 */
export function nowMs(): number {
  const perf = (globalThis as { performance?: { now: () => number } }).performance;
  return perf?.now ? perf.now() : Date.now();
}

/**
 * Run a hook handler without ever letting it bubble out — the SDK
 * must not crash because the consumer's logger threw. Errors thrown
 * by hooks are intentionally swallowed; instrumentation should never
 * break the request path.
 */
function safeFire<E>(handler: (event: E) => void, event: E): void {
  try {
    handler(event);
  } catch {
    // Intentional swallow. See the doc comment.
  }
}
