/**
 * `marketRequests` sub-client: wraps `/v1/market-requests*`, the market
 * creation API's submit and status routes.
 *
 * Preview: every route answers `503 ROUTE_DISABLED` ({@link KashMaintenanceError})
 * until the market creation API launches, and the surface may change in a
 * minor release before then.
 *
 * A market request is the draft a market conversation produced (the
 * conversation's `marketRequestId`). Read its price with `quote`, submit it
 * with `submit` (the user pays, exactly as in the Kash app; submitting moves
 * no money, the seed is debited after review approves it), and follow it with
 * `get` or `waitForStatus` until it is `live`. After `changes_requested`,
 * message the same conversation to revise the draft and submit again.
 *
 * Requires the `markets:write` scope on every route, reads included. A
 * partner key names the user with `account` (`Kash-Account`). Errors a
 * caller should branch on:
 *
 *   - `MARKET_REQUEST_SUBMIT_BLOCKED` ({@link KashValidationError}, 422):
 *     something must be fixed first; `isMarketRequestSubmitBlocked` narrows
 *     `extensions.blockers`, the same list a quote returns.
 *   - `MARKET_REQUEST_NOT_READY` and `MARKET_REQUEST_TEMPLATE_REFUSED`
 *     ({@link KashConflictError}, 409): continue the conversation.
 *   - `MARKET_REQUEST_CONFLICT` ({@link KashConflictError}, 409): the request
 *     changed under the submit; read it again, quote again and retry.
 *   - `MARKET_REQUEST_NOT_WITHDRAWABLE` ({@link KashConflictError}, 409):
 *     the request is past withdrawing; `err.message` names its status.
 *   - `CREATOR_X_ACCOUNT_REQUIRED`, `CREATOR_WALLET_REQUIRED` and the other
 *     409s of the route: what the user must do is in `err.message`.
 *   - `MARKET_CREATION_DAILY_LIMIT_REACHED` ({@link KashRateLimitError}, 429):
 *     today's submissions are used; `retryAfterSeconds` runs to 00:00 UTC.
 *   - `MARKET_REQUEST_NOT_FOUND` ({@link KashNotFoundError}, 404): unknown,
 *     or not this caller's; the same answer for both by design.
 */

import { canonicalMarketRequestId } from '../internal/market-request-ids.js';
import { buildPage, type Page } from '../internal/pagination.js';
import { pollTiming, pollUntil } from '../internal/polling.js';
import { parseRequestBody } from '../internal/request-body.js';
import {
  accountOverrides,
  canonicalUuid,
  pageLimit,
  type AccountRequestOverrides,
} from '../internal/request-options.js';
import {
  GetMarketRequestQuoteResponseSchema,
  GetMarketRequestResponseSchema,
  ListMarketRequestsResponseSchema,
  SubmitMarketRequestBodySchema,
  SubmitMarketRequestResponseSchema,
  WithdrawMarketRequestResponseSchema,
  type MarketRequestQuote,
  type MarketRequestResource,
  type MarketRequestStatus,
  type MarketRequestSubmission,
  type MarketRequestSummary,
  type MarketRequestWithdrawal,
  type SubmitMarketRequestBody,
} from '../schemas/market-request.js';

import type { IdempotentReplayFact } from './partner-create-result.js';
import type { KashHttpClient } from '../internal/http.js';
import type { Pagination } from '../schemas/envelope.js';

/**
 * Options for `submit` and `withdraw`. The SDK keys every POST it sends, so
 * its own retries never submit twice. Pass your own `idempotencyKey` to make
 * a retry of the whole call safe too (after a crash, or from another
 * process): the API then returns the stored first answer and charges no
 * daily allowance again.
 */
export type MarketRequestWriteOptions = AccountRequestOverrides & {
  /** Sent as `Idempotency-Key`. Up to 255 characters of `[A-Za-z0-9_\-:.]`. */
  readonly idempotencyKey?: string;
};

/**
 * Return type of {@link MarketRequestsClient.submit}. `idempotentReplay` is
 * read from the `Idempotent-Replay` header.
 */
export type MarketRequestSubmitResult = {
  readonly submission: MarketRequestSubmission;
} & IdempotentReplayFact;

/**
 * Return type of {@link MarketRequestsClient.withdraw}. `idempotentReplay` is
 * read from the `Idempotent-Replay` header.
 */
export type MarketRequestWithdrawResult = {
  readonly marketRequest: MarketRequestWithdrawal;
} & IdempotentReplayFact;

/** Parameters for {@link MarketRequestsClient.list}. */
export type ListMarketRequestsParams = {
  /** Opaque cursor from a previous page's `nextCursor`. */
  readonly cursor?: string;
  /** Page size, 1-100. Default 20. */
  readonly limit?: number;
  /** Only the requests this conversation drafted. A UUID, checked before sending. */
  readonly conversationId?: string;
};

/** Options for {@link MarketRequestsClient.waitForStatus}. */
export type WaitForMarketRequestStatusOptions = {
  /**
   * Stop once this returns true for the status read. Default: stop on
   * `live`, `failed`, `rejected`, `withdrawn` or `changes_requested`, every
   * status that ends the request or needs the caller. A status this SDK
   * version does not know never stops the default wait: it is treated as in
   * progress.
   */
  readonly until?: (status: MarketRequestStatus) => boolean;
  /**
   * Total time budget across all polls. Default 600 s. Review can take
   * longer: on `KashTimeoutError` the request is still where it was, so
   * wait again or read it later. The bound is approximate: the last poll
   * runs to its end, retries included. A value that is not a finite number
   * of 0 or more is refused with `KashValidationError`.
   */
  readonly timeoutMs?: number;
  /**
   * Delay between polls. Default 10 s; at least 1 s and at most
   * 2,147,483,647 ms, and any other value is refused with
   * `KashValidationError`. Each poll is one request against your rate limit.
   */
  readonly pollIntervalMs?: number;
  /** Invoked with each read, for progress. */
  readonly onStatus?: (request: MarketRequestResource) => void;
  /** Caller-driven abort. */
  readonly signal?: AbortSignal;
  /** The partner account the request belongs to, sent on every poll as `Kash-Account`. */
  readonly account?: string;
};

/** The statuses the default `waitForStatus` stops on. */
const DEFAULT_WAIT_STATUSES: ReadonlySet<string> = new Set<MarketRequestStatus>([
  'live',
  'failed',
  'rejected',
  'withdrawn',
  'changes_requested',
]);

/** The shortest delay `waitForStatus` polls at: each poll is a request against the caller's rate limit. */
const MIN_POLL_INTERVAL_MS = 1_000;

export class MarketRequestsClient {
  constructor(private readonly http: KashHttpClient) {}

  /**
   * Your market requests, newest first. Returns a {@link Page}: the first
   * page, and an `AsyncIterable` over every page.
   */
  async list(
    params: ListMarketRequestsParams = {},
    opts: AccountRequestOverrides = {}
  ): Promise<Page<MarketRequestSummary>> {
    const limit = pageLimit(params.limit, 'marketRequests.list');
    const conversationId =
      params.conversationId === undefined
        ? undefined
        : canonicalUuid(params.conversationId, 'conversationId');
    const fetchPage = async (
      cursor: string | undefined
    ): Promise<{ data: readonly MarketRequestSummary[]; pagination: Pagination }> =>
      this.http.request({
        path: '/market-requests',
        method: 'GET',
        schema: ListMarketRequestsResponseSchema,
        query: { cursor, limit, conversationId },
        ...accountOverrides(opts),
      });
    return buildPage<MarketRequestSummary>(fetchPage, params.cursor, { limit });
  }

  /**
   * The request: its status (an unknown future status arrives as its
   * string), fee, park reason, review feedback and, once `live`, its market.
   */
  async get(requestId: string, opts: AccountRequestOverrides = {}): Promise<MarketRequestResource> {
    const response = await this.http.request({
      path: requestPath(requestId),
      method: 'GET',
      schema: GetMarketRequestResponseSchema,
      ...accountOverrides(opts),
    });
    return response.marketRequest;
  }

  /**
   * The price of submitting now: the seed, Kash's cover and what the user
   * pays, whether their balance covers it, the launch an `auto` submit would
   * take, and every blocker. Show it to the user, then echo
   * `sponsorship.sponsoredAtomic` and `sponsorship.youPayAtomic` to
   * {@link submit} so the submit is refused rather than charging more than
   * they saw.
   */
  async quote(requestId: string, opts: AccountRequestOverrides = {}): Promise<MarketRequestQuote> {
    const response = await this.http.request({
      path: `${requestPath(requestId)}/quote`,
      method: 'GET',
      schema: GetMarketRequestQuoteResponseSchema,
      ...accountOverrides(opts),
    });
    return response.quote;
  }

  /**
   * Submit the request for review (`200`). The body is optional and checked
   * client-side first. Without `expectedSponsoredAtomic` and
   * `expectedYouPayAtomic` no price is enforced: pass the quote's figures to
   * hold the submit to the price the user saw.
   *
   * `opts.idempotencyKey` names ONE submission. A stored answer is replayed
   * for 24 hours, so resubmitting after review sends the request back
   * (`changes_requested`) needs a NEW key: the old one replays the first
   * submit's answer and submits nothing. A refused submit stores nothing, so
   * retrying it with the same key is judged afresh.
   *
   * @example
   * ```ts
   * const quote = await kash.marketRequests.quote(requestId);
   * if (quote.submittable) {
   *   // A submittable quote always carries its price.
   *   const { submission } = await kash.marketRequests.submit(
   *     requestId,
   *     {
   *       expectedSponsoredAtomic: quote.sponsorship.sponsoredAtomic,
   *       expectedYouPayAtomic: quote.sponsorship.youPayAtomic,
   *     },
   *     { idempotencyKey: `submit-${jobId}` }
   *   );
   * }
   * ```
   */
  async submit(
    requestId: string,
    body: SubmitMarketRequestBody = {},
    opts: MarketRequestWriteOptions = {}
  ): Promise<MarketRequestSubmitResult> {
    const path = `${requestPath(requestId)}/submit`;
    const parsed = parseRequestBody(SubmitMarketRequestBodySchema, body, 'marketRequests.submit');
    const { idempotencyKey, ...rest } = opts;
    const response = await this.http.request({
      withResponse: true,
      path,
      method: 'POST',
      schema: SubmitMarketRequestResponseSchema,
      body: parsed,
      ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
      ...accountOverrides(rest),
    });
    return { submission: response.data.submission, idempotentReplay: response.idempotentReplay };
  }

  /**
   * Withdraw the request (`200`), from `draft`, `submitted` or
   * `changes_requested`; any other status is refused
   * `409 MARKET_REQUEST_NOT_WITHDRAWABLE`. A sponsor's cover held for it is
   * given back.
   */
  async withdraw(
    requestId: string,
    opts: MarketRequestWriteOptions = {}
  ): Promise<MarketRequestWithdrawResult> {
    const path = `${requestPath(requestId)}/withdraw`;
    const { idempotencyKey, ...rest } = opts;
    const response = await this.http.request({
      withResponse: true,
      path,
      method: 'POST',
      schema: WithdrawMarketRequestResponseSchema,
      body: {},
      ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
      ...accountOverrides(rest),
    });
    return {
      marketRequest: response.data.marketRequest,
      idempotentReplay: response.idempotentReplay,
    };
  }

  /**
   * Poll the request until `until` accepts its status (by default `live`,
   * `failed`, `rejected`, `withdrawn` or `changes_requested`), and return
   * the read that ended the wait. Rejects with `KashTimeoutError`
   * (`SDK_POLL_TIMEOUT`) when `timeoutMs` passes first, and with
   * `KashAbortedError` when `signal` aborts.
   *
   * @example
   * ```ts
   * const request = await kash.marketRequests.waitForStatus(requestId, {
   *   onStatus: (r) => console.log(r.status, r.parkReason ?? ''),
   * });
   * if (request.status === 'live') console.log('market', request.market?.id);
   * ```
   */
  async waitForStatus(
    requestId: string,
    opts: WaitForMarketRequestStatusOptions = {}
  ): Promise<MarketRequestResource> {
    const timing = pollTiming(
      'marketRequests.waitForStatus',
      { timeoutMs: opts.timeoutMs ?? 600_000, pollIntervalMs: opts.pollIntervalMs ?? 10_000 },
      MIN_POLL_INTERVAL_MS
    );
    const id = canonicalMarketRequestId(requestId);
    const until =
      opts.until ?? ((status: MarketRequestStatus) => DEFAULT_WAIT_STATUSES.has(status));
    const inner: AccountRequestOverrides = {
      ...(opts.signal === undefined ? {} : { signal: opts.signal }),
      ...(opts.account === undefined ? {} : { account: opts.account }),
    };
    return pollUntil(
      () => this.get(id, inner),
      (request) => until(request.status),
      {
        timing,
        ...(opts.onStatus === undefined ? {} : { onStatus: opts.onStatus }),
        ...(opts.signal === undefined ? {} : { signal: opts.signal }),
      }
    );
  }
}

function requestPath(requestId: string): string {
  return `/market-requests/${encodeURIComponent(canonicalMarketRequestId(requestId))}`;
}
