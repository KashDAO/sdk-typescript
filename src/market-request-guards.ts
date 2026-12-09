/**
 * The guard of market requests: whether an error is a refused submit, with
 * the blockers the caller branches on typed. Served from
 * `@kashdao/sdk/market-requests`; kept apart from `./guards.ts`, whose trade
 * guards would pull the trade schemas into that entry's bundle.
 *
 * It recognises the error by the SDK's cross-realm brand
 * ({@link KashError.isKashError}) rather than `instanceof`, so it answers for
 * an error thrown by any entry or copy of the SDK.
 */

import { KashError } from './errors.js';
import { MarketRequestBlockerSchema } from './schemas/market-request.js';

import type { KashValidationError } from './errors.js';
import type { MarketRequestBlocker } from './schemas/market-request.js';

/** A `KashValidationError` for `422 MARKET_REQUEST_SUBMIT_BLOCKED`, its `blockers` typed. */
export type MarketRequestSubmitBlockedError = KashValidationError & {
  readonly code: 'MARKET_REQUEST_SUBMIT_BLOCKED';
  readonly extensions: Readonly<Record<string, unknown>> & {
    readonly blockers: readonly MarketRequestBlocker[];
  };
};

/**
 * The error is the API's refusal of a submit that something blocks
 * (`422 MARKET_REQUEST_SUBMIT_BLOCKED`): nothing was written. Narrows
 * `err.extensions.blockers` to the blockers, the same list a quote returns.
 * A blocker with `retryable: true` (a cover still being made) clears by
 * waiting: quote again after `err.retryAfterSeconds`. Any other needs the
 * user (a bigger seed, a top-up, a new cover) before submitting again.
 * False when the list is missing or not the documented shape, so the
 * narrowed type never lies.
 *
 * @example
 * ```ts
 * try {
 *   await kash.marketRequests.submit(requestId, expected);
 * } catch (err) {
 *   if (isMarketRequestSubmitBlocked(err)) {
 *     for (const b of err.extensions.blockers) showUser(b.message, b.suggestion);
 *   } else throw err;
 * }
 * ```
 */
export function isMarketRequestSubmitBlocked(err: unknown): err is MarketRequestSubmitBlockedError {
  if (
    !KashError.isKashError(err) ||
    err.statusCode !== 422 ||
    err.code !== 'MARKET_REQUEST_SUBMIT_BLOCKED'
  ) {
    return false;
  }
  const blockers = err.extensions?.['blockers'];
  return (
    Array.isArray(blockers) &&
    blockers.length > 0 &&
    blockers.every((blocker) => MarketRequestBlockerSchema.safeParse(blocker).success)
  );
}
