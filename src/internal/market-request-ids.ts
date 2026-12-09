/**
 * The id rule of the market request routes, shared by the client and its
 * mock so the two refuse the same input.
 */

import { canonicalUuid } from './request-options.js';

/**
 * The request id as the API matches it: a UUID (checked client-side, so
 * `../`, `%2F` or a typo fail at the call site), lower-cased.
 */
export function canonicalMarketRequestId(requestId: string): string {
  return canonicalUuid(requestId, 'requestId');
}
