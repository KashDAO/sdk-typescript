/**
 * What a failed write is known to have done.
 *
 * Once a write may have left this machine, its outcome is unknown until the
 * API says otherwise with its own code. A timeout, a dropped connection, a
 * `5xx`, a success whose body cannot be read, and a refusal by something in
 * front of the API all leave it unknown. So does a definite refusal of a
 * LATER attempt: it answers that attempt, and the API's checks (the key, the
 * rate limit, a hidden route) run before it looks the `Idempotency-Key` up,
 * so it says nothing about an earlier attempt whose answer was lost.
 */

import type { KashError } from '../errors.js';

/** A code as the API writes one. A proxy's JSON error does not carry this shape. */
const API_CODE = /^[A-Z][A-Z0-9_]*$/;

/**
 * The `503`s the API answers before it writes anything: a route or trading
 * switched off, and a trade the admission step turned away (its transaction
 * rolls back). Every other `5xx` may follow a write.
 */
const REFUSED_BEFORE_WRITE: ReadonlySet<string> = new Set([
  'API_TRADE_PROCESSING_HALTED',
  'ROUTE_DISABLED',
  'TRADE_ADMISSION_BUSY',
]);

/**
 * Whether a non-2xx answer is the API's own refusal of the request, so that
 * the attempt it answers wrote nothing. `code` is the one the problem body
 * carried, never one inferred from the status.
 * `IDEMPOTENCY_REQUEST_IN_PROGRESS` says an earlier request with the key is
 * still running, so it settles nothing.
 */
export function isDefiniteRefusal(status: number, code: string | undefined): boolean {
  if (code === undefined || !API_CODE.test(code)) return false;
  if (status >= 500) return REFUSED_BEFORE_WRITE.has(code);
  if (status < 400 || status === 408) return false;
  return code !== 'IDEMPOTENCY_REQUEST_IN_PROGRESS';
}

/**
 * Record on `err` the key a write was sent with and, when `unknown`, that its
 * outcome is not known. Never turns an unknown outcome back into a known one.
 */
export function recordWriteOutcome<E extends KashError>(
  err: E,
  write: { readonly idempotencyKey: string | undefined; readonly unknown: boolean }
): E {
  err.idempotencyKey = write.idempotencyKey;
  err.outcomeUnknown = err.outcomeUnknown || write.unknown;
  return err;
}
