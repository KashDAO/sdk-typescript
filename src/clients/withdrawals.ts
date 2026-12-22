/**
 * `withdrawals` sub-client: wraps `/v1/withdrawals`, a user key's own
 * withdrawals of its account's USDC.
 *
 * `quote()` and `create()` need the opt-in scope `withdrawals:write`, which
 * only a key issued with an agent account's secret can hold; `list()`, `get()` and `waitFor()` need
 * `portfolio:read`. A partner key is refused `403 INSUFFICIENT_SCOPE`: a
 * partner withdraws for its accounts through `partnerAccounts.withdrawals`.
 *
 * Errors a caller should branch on (`err.code`, see `KASH_ERROR_CODE`):
 *
 *   - `VALIDATION_FAILED` ({@link KashValidationError}): a malformed amount or
 *     address.
 *   - `WITHDRAWAL_BELOW_MINIMUM` ({@link KashValidationError}): below 1 USDC,
 *     or 2 USDC to a bridged network.
 *   - `DESTINATION_NOT_SUPPORTED` / `WITHDRAWAL_NETWORK_DISABLED`
 *     ({@link KashValidationError}, 422): the network is not open to this
 *     account now, or is paused. `quote()` lists the networks that are.
 *   - `RECIPIENT_NOT_ALLOWED` ({@link KashValidationError}, 422): Kash cannot
 *     send to this address.
 *   - `INSUFFICIENT_BALANCE` ({@link KashConflictError}): the available
 *     balance does not cover the amount.
 *   - `DAILY_LIMIT_EXCEEDED` ({@link KashConflictError}): over the rolling
 *     24-hour withdrawal limit; `retryAfterSeconds` is when it frees.
 *   - `WITHDRAWAL_EARLY_ACCESS_REQUIRED` ({@link KashAuthorizationError}):
 *     withdrawals, or this network, are open to early-access accounts only.
 *   - `WITHDRAWAL_WALLET_UNAVAILABLE` ({@link KashConflictError}): the
 *     account has no wallet to send from yet.
 *   - `ACCOUNT_API_SUSPENDED` ({@link KashAuthorizationError}): API access
 *     for the account is suspended.
 *   - `IDEMPOTENCY_KEY_CONFLICT` ({@link KashConflictError}): the key was
 *     used for another amount or destination.
 *   - `DEPENDENCY_UNAVAILABLE` ({@link KashServerError}): the outcome is not
 *     known. Retry with the SAME `idempotencyKey` (`create()` returns it):
 *     the API answers with the withdrawal if it was written, and writes it
 *     once if it was not.
 */

import { chooseIdempotencyKey } from '../internal/account-checks.js';
import { buildPage, type Page } from '../internal/pagination.js';
import { pollTiming, pollUntil } from '../internal/polling.js';
import { parseRequestBody } from '../internal/request-body.js';
import { pageLimit, transportOverrides, validateUuid } from '../internal/request-options.js';
import {
  CreateWithdrawalBodySchema,
  CreateWithdrawalResponseSchema,
  FINAL_WITHDRAWAL_STATUSES,
  GetWithdrawalResponseSchema,
  ListWithdrawalsResponseSchema,
  WithdrawalQuoteParamsSchema,
  WithdrawalQuoteResponseSchema,
  type CreateWithdrawalBody,
  type WithdrawalQuote,
  type WithdrawalQuoteParams,
  type WithdrawalResource,
  type WithdrawalStatus,
} from '../schemas/withdrawal.js';

import type { IdempotentReplayFact, PartnerWriteOutcome } from './partner-create-result.js';
import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type { Pagination } from '../schemas/envelope.js';

/**
 * Options for {@link WithdrawalsClient.create}. `idempotencyKey` is optional:
 * without one the SDK chooses one for the call, sends it on every retry of
 * that call, and returns it. Keep it: retrying a withdrawal whose answer was
 * lost with the same key returns that withdrawal rather than making a second.
 */
export type CreateWithdrawalOptions = RequestOverrides & {
  /** Sent as `Idempotency-Key`. Up to 255 characters of `[A-Za-z0-9_\-:.]`. */
  readonly idempotencyKey?: string;
};

/** Return type of {@link WithdrawalsClient.create}. */
export type WithdrawalCreateResult = IdempotentReplayFact & {
  readonly withdrawal: WithdrawalResource;
  /**
   * `'created'`: this request wrote the withdrawal (`202`). `'existing'`: an
   * earlier request with this `idempotencyKey` did, and nothing new was made
   * (`200`, `_meta.idempotent: true`).
   */
  readonly outcome: PartnerWriteOutcome;
  /** The `Idempotency-Key` sent: yours, or the one chosen for this call. */
  readonly idempotencyKey: string;
};

/** Parameters for {@link WithdrawalsClient.list}. */
export type ListWithdrawalsParams = {
  /** Opaque cursor from a previous page's `nextCursor`. */
  readonly cursor?: string;
  /** Page size, 1-100. Default 20. */
  readonly limit?: number;
  /** Only withdrawals in this status. */
  readonly status?: WithdrawalStatus;
};

/** Options for {@link WithdrawalsClient.waitFor}. */
export type WaitForUserWithdrawalOptions = {
  /** Total time budget across all polls. Default 600 s: a bridged withdrawal can take minutes. */
  readonly timeoutMs?: number;
  /** The first pause between polls. Default 2 s; it doubles after each poll, up to 30 s. */
  readonly pollIntervalMs?: number;
  /** Invoked with each fetched withdrawal, for status logs. */
  readonly onStatus?: (withdrawal: WithdrawalResource) => void;
  /** Caller-driven abort. */
  readonly signal?: AbortSignal;
};

/** The default first pause of {@link WithdrawalsClient.waitFor}. */
const WAIT_FIRST_INTERVAL_MS = 2_000;
/** The longest pause {@link WithdrawalsClient.waitFor} grows to. */
const WAIT_MAX_INTERVAL_MS = 30_000;

export class WithdrawalsClient {
  constructor(private readonly http: KashHttpClient) {}

  /**
   * `GET /v1/withdrawals/quote`: what a withdrawal of `amountAtomic` to
   * `network` and `address` would do now: its route, the most its fee and a
   * bridge's cost can take, the least that would arrive, what the account
   * may withdraw, the networks open to it, and the refusal it would meet, if
   * any (`refusal`). It writes and reserves nothing.
   *
   * @example
   * ```ts
   * const quote = await kash.withdrawals.quote({ amountAtomic: '5000000', network: 'solana', address });
   * if (quote.refusal !== null) throw new Error(quote.refusal.detail);
   * ```
   */
  async quote(
    params: WithdrawalQuoteParams,
    opts: RequestOverrides = {}
  ): Promise<WithdrawalQuote> {
    const query = parseRequestBody(WithdrawalQuoteParamsSchema, params, 'withdrawals.quote');
    const result = await this.http.request({
      path: '/withdrawals/quote',
      method: 'GET',
      schema: WithdrawalQuoteResponseSchema,
      query,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * `POST /v1/withdrawals`: send `amountAtomic` of the account's USDC to
   * `destination`. The amount is what leaves the balance: the network fee,
   * and through the bridge its cost, come out of it. Answers with the
   * withdrawal in `pending`; follow it with {@link waitFor}, or the
   * `withdrawal.completed` and `withdrawal.failed` webhooks.
   *
   * One `Idempotency-Key` per withdrawal you intend: the SDK chooses one when
   * none is given and returns it. Retry a call whose outcome you do not know
   * with the returned key, never a new one: that could withdraw twice.
   *
   * @example
   * ```ts
   * const { withdrawal, idempotencyKey } = await kash.withdrawals.create({
   *   amountAtomic: '5000000',
   *   destination: { network: 'solana', address },
   * });
   * const done = await kash.withdrawals.waitFor(withdrawal.withdrawalId);
   * ```
   */
  async create(
    body: CreateWithdrawalBody,
    opts: CreateWithdrawalOptions = {}
  ): Promise<WithdrawalCreateResult> {
    const label = 'withdrawals.create';
    const parsed = parseRequestBody(CreateWithdrawalBodySchema, body, label);
    const { idempotencyKey: callerKey, ...rest } = opts;
    const idempotencyKey = chooseIdempotencyKey(label, callerKey);
    const response = await this.http.request({
      withResponse: true,
      path: '/withdrawals',
      method: 'POST',
      schema: CreateWithdrawalResponseSchema,
      body: parsed,
      idempotencyKey,
      ...transportOverrides(rest),
    });
    return {
      withdrawal: response.data.data,
      outcome: response.data._meta.idempotent ? 'existing' : 'created',
      idempotentReplay: response.idempotentReplay,
      idempotencyKey,
    };
  }

  /**
   * `GET /v1/withdrawals`: the account's withdrawals, every channel, newest
   * first. Returns a {@link Page}: the first page, and an `AsyncIterable`
   * over every page.
   */
  async list(
    params: ListWithdrawalsParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<WithdrawalResource>> {
    const limit = pageLimit(params.limit, 'withdrawals.list');
    const fetchPage = async (
      cursor: string | undefined
    ): Promise<{ data: readonly WithdrawalResource[]; pagination: Pagination }> =>
      this.http.request({
        path: '/withdrawals',
        method: 'GET',
        schema: ListWithdrawalsResponseSchema,
        query: { cursor, limit, status: params.status },
        ...transportOverrides(opts),
      });
    return buildPage<WithdrawalResource>(fetchPage, params.cursor, { limit });
  }

  /** `GET /v1/withdrawals/{withdrawalId}`: one withdrawal of the account; another account's is `404`. */
  async get(withdrawalId: string, opts: RequestOverrides = {}): Promise<WithdrawalResource> {
    validateUuid(withdrawalId, 'withdrawalId');
    const result = await this.http.request({
      path: `/withdrawals/${encodeURIComponent(withdrawalId)}`,
      method: 'GET',
      schema: GetWithdrawalResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * Poll the withdrawal until it reaches a final status (`completed`,
   * `failed` or `cancelled`) and return it; check `status` for which. The
   * pause starts at `pollIntervalMs` and doubles after each poll, up to 30 s.
   * Rejects with `KashTimeoutError` (`SDK_POLL_TIMEOUT`) when `timeoutMs`
   * passes first: the withdrawal goes on, so read it again later.
   *
   * @example
   * ```ts
   * const done = await kash.withdrawals.waitFor(withdrawalId);
   * if (done.status !== 'completed') log(done.errorCode, done.errorMessage);
   * ```
   */
  async waitFor(
    withdrawalId: string,
    opts: WaitForUserWithdrawalOptions = {}
  ): Promise<WithdrawalResource> {
    validateUuid(withdrawalId, 'withdrawalId');
    const timing = pollTiming('withdrawals.waitFor', {
      timeoutMs: opts.timeoutMs ?? 600_000,
      pollIntervalMs: opts.pollIntervalMs ?? WAIT_FIRST_INTERVAL_MS,
    });
    const inner: RequestOverrides = opts.signal === undefined ? {} : { signal: opts.signal };
    return pollUntil(
      () => this.get(withdrawalId, inner),
      (withdrawal) => FINAL_WITHDRAWAL_STATUSES.has(withdrawal.status),
      {
        timing,
        backoff: {
          factor: 2,
          maxIntervalMs: Math.max(WAIT_MAX_INTERVAL_MS, timing.pollIntervalMs),
        },
        ...(opts.onStatus === undefined ? {} : { onStatus: opts.onStatus }),
        ...(opts.signal === undefined ? {} : { signal: opts.signal }),
      }
    );
  }
}
