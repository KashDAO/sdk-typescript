/**
 * Each code named in `KASH_ERROR_CODE`, its status in the API catalogue
 * (`ERROR_CODE_HTTP_STATUS`) and the class a caller catches. Shared by
 * `partner-error-codes.test.ts` and the private catalogue drift test, kept
 * out of either so importing it registers no test suite twice.
 */

import {
  KashAuthenticationError,
  KashAuthorizationError,
  KashConflictError,
  KashMaintenanceError,
  KashNotFoundError,
  KashRateLimitError,
  KashServerError,
  KashValidationError,
  type KashError,
} from '../../src/errors.js';

import type { KnownKashErrorCode } from '../../src/error-codes.js';

type ErrorClass = abstract new (...args: never[]) => KashError;

/** Each named code, its catalogue status, and the class a caller catches. */
export const PARTNER_CODE_CASES: ReadonlyArray<
  readonly [code: KnownKashErrorCode, status: number, errorClass: ErrorClass]
> = [
  ['API_KEY_REVOKED', 401, KashAuthenticationError],
  ['INSUFFICIENT_SCOPE', 403, KashAuthorizationError],
  ['PARTNER_KEY_REQUIRES_IP_ALLOWLIST', 403, KashAuthorizationError],
  ['IP_NOT_ALLOWED', 403, KashAuthorizationError],
  ['VALIDATION_FAILED', 400, KashValidationError],
  ['IDEMPOTENCY_KEY_TOO_LONG', 400, KashValidationError],
  ['IDEMPOTENCY_KEY_FORMAT_INVALID', 400, KashValidationError],
  ['ACCOUNT_HEADER_NOT_ALLOWED', 400, KashValidationError],
  ['ACCOUNT_HEADER_REQUIRED', 400, KashValidationError],
  ['ACCOUNT_NOT_FOUND', 404, KashNotFoundError],
  ['ACCOUNT_NOT_ACTIVE', 409, KashConflictError],
  ['RELEASE_REQUIRES_EMPTY_ACCOUNT', 409, KashConflictError],
  ['DESTINATION_NOT_SUPPORTED', 422, KashValidationError],
  ['WITHDRAWAL_BELOW_MINIMUM', 400, KashValidationError],
  ['WITHDRAWALS_HELD', 409, KashConflictError],
  ['DESTINATION_MISMATCH', 422, KashValidationError],
  ['RECIPIENT_NOT_ALLOWED', 422, KashValidationError],
  ['DAILY_LIMIT_EXCEEDED', 409, KashConflictError],
  ['WITHDRAWAL_NETWORK_DISABLED', 422, KashValidationError],
  ['INSUFFICIENT_BALANCE', 409, KashConflictError],
  ['IDEMPOTENCY_KEY_CONFLICT', 409, KashConflictError],
  ['IDEMPOTENCY_REQUEST_IN_PROGRESS', 409, KashConflictError],
  ['CLIENT_REQUEST_ID_CONFLICT', 409, KashConflictError],
  ['IDEMPOTENCY_KEY_EXPIRED', 410, KashConflictError],
  ['MARKET_CONTENT_REFUSED', 422, KashValidationError],
  ['MARKET_CREATION_DAILY_LIMIT_REACHED', 429, KashRateLimitError],
  ['MARKET_CONVERSATION_NOT_FOUND', 404, KashNotFoundError],
  ['MARKET_CONVERSATION_NOT_WRITABLE', 409, KashConflictError],
  ['MARKET_REQUEST_NOT_FOUND', 404, KashNotFoundError],
  ['MARKET_REQUEST_SUBMIT_BLOCKED', 422, KashValidationError],
  ['MARKET_REQUEST_CONFLICT', 409, KashConflictError],
  ['MARKET_REQUEST_NOT_READY', 409, KashConflictError],
  ['MARKET_REQUEST_NOT_WRITABLE', 409, KashConflictError],
  ['MARKET_REQUEST_TEMPLATE_REFUSED', 409, KashConflictError],
  ['MARKET_REQUEST_ANNOUNCEMENT_REVIEW_REQUIRED', 409, KashConflictError],
  ['MARKET_REQUEST_LAUNCH_BOOST_EXISTS', 409, KashConflictError],
  ['MARKET_REQUEST_LAUNCH_FIXED', 409, KashConflictError],
  ['MARKET_REQUEST_NOT_WITHDRAWABLE', 409, KashConflictError],
  ['MARKET_REQUEST_CHAIN_UNSUPPORTED', 409, KashConflictError],
  ['MARKET_REQUEST_LAUNCH_EXTRAS_UNAVAILABLE', 422, KashValidationError],
  ['CREATOR_WALLET_REQUIRED', 409, KashConflictError],
  ['CREATOR_X_ACCOUNT_REQUIRED', 409, KashConflictError],
  ['RATE_LIMIT_EXCEEDED', 429, KashRateLimitError],
  ['ROUTE_DISABLED', 503, KashMaintenanceError],
  ['DEPENDENCY_UNAVAILABLE', 503, KashServerError],
];
