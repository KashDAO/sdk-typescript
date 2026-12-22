/**
 * `deposits` sub-client: wraps `/v1/deposits`, the account's direct USDC
 * deposits on Solana. Needs `portfolio:read` and a user key.
 *
 * Kash records a deposit when the account asks, never on a schedule:
 * `balance.get()` and `deposits.list()` read the account's own Solana
 * history, at most once per 30 seconds whatever the number of keys or
 * requests, and record each finalised inbound USDC transfer. Fund the
 * account by sending USDC on Solana to its wallet, then poll the balance:
 * the deposit appears here once it is finalised and the account has asked,
 * normally within about 45 seconds. `waitFor()` does that for you.
 */

import { KashValidationError } from '../errors.js';
import { buildPage, type Page } from '../internal/pagination.js';
import { pollTiming, pollUntil, type PollTiming } from '../internal/polling.js';
import { pageLimit, transportOverrides, validateUuid } from '../internal/request-options.js';
import {
  GetDepositResponseSchema,
  ListDepositsResponseSchema,
  type DepositResource,
} from '../schemas/deposit.js';

import type { BalanceClient } from './balance.js';
import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type { BalanceResource } from '../schemas/balance.js';
import type { Pagination } from '../schemas/envelope.js';

/** Parameters for {@link DepositsClient.list}. */
export type ListDepositsParams = {
  /** Opaque cursor from a previous page's `nextCursor`. */
  readonly cursor?: string;
  /** Page size, 1-50. Default 20. */
  readonly limit?: number;
  /**
   * Only deposits Kash recorded at or after this instant: any ISO 8601
   * instant, sent as UTC (the API takes `Z` only).
   */
  readonly since?: string;
};

/** Options for {@link DepositsClient.waitFor}. */
export type WaitForDepositOptions = {
  /**
   * Resolve once the deposits recorded since `since` add up to at least this
   * many USDC atomic units (`'1'` waits for any deposit).
   */
  readonly minAmountAtomic: string;
  /**
   * Count deposits Kash recorded at or after this instant (ISO 8601).
   * Default: when the call starts, by this host's clock, so a deposit sent
   * just before the call but not yet recorded still counts.
   */
  readonly since?: string;
  /** Total time budget. Default 900 s. */
  readonly timeoutMs?: number;
  /**
   * The pause between balance reads. Default and minimum 30 s: Kash reads
   * the account's history at most once per 30 s, so asking faster finds
   * nothing new.
   */
  readonly pollIntervalMs?: number;
  /** Invoked with each balance read, for progress logs. */
  readonly onBalance?: (balance: BalanceResource) => void;
  /** Caller-driven abort. */
  readonly signal?: AbortSignal;
};

/** What {@link DepositsClient.waitFor} found. */
export type DepositWaitResult = {
  /** The deposits recorded since `since`, newest first. */
  readonly deposits: readonly DepositResource[];
  /** Their total, in USDC atomic units: at least `minAmountAtomic`. */
  readonly totalAtomic: string;
};

/** Kash reads an account's history at most once per this window. */
export const DEPOSIT_READ_WINDOW_MS = 30_000;

/** The largest page `GET /v1/deposits` serves. */
export const DEPOSITS_PAGE_MAX = 50;

const POSITIVE_ATOMIC = /^[1-9]\d{0,29}$/;

export class DepositsClient {
  constructor(
    private readonly http: KashHttpClient,
    private readonly balance: BalanceClient
  ) {}

  /**
   * `GET /v1/deposits`: the account's recorded direct deposits, newest
   * first, after reading its history (at most once per 30 s). Returns a
   * {@link Page}: the first page, and an `AsyncIterable` over every page.
   * The answer's `depositsCheckedAt` is on the balance (`balance.get()`).
   */
  async list(
    params: ListDepositsParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<DepositResource>> {
    const { limit, since } = depositsListQuery(params);
    const fetchPage = async (
      cursor: string | undefined
    ): Promise<{ data: readonly DepositResource[]; pagination: Pagination }> =>
      this.http.request({
        path: '/deposits',
        method: 'GET',
        schema: ListDepositsResponseSchema,
        query: { cursor, limit, since },
        ...transportOverrides(opts),
      });
    return buildPage<DepositResource>(fetchPage, params.cursor, { limit });
  }

  /** `GET /v1/deposits/{depositId}`: one deposit of the account; another account's is `404`. */
  async get(depositId: string, opts: RequestOverrides = {}): Promise<DepositResource> {
    validateUuid(depositId, 'depositId');
    const result = await this.http.request({
      path: `/deposits/${encodeURIComponent(depositId)}`,
      method: 'GET',
      schema: GetDepositResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * Wait until deposits of at least `minAmountAtomic` in total have arrived.
   * Each round reads the balance (which asks Kash to read the account's
   * history), no faster than every 30 s, then, once the history has been
   * read since the last round, the deposits recorded since `since`. Rejects
   * with `KashTimeoutError` (`SDK_POLL_TIMEOUT`) when `timeoutMs` passes
   * first.
   *
   * @example
   * ```ts
   * const since = new Date().toISOString();
   * showDepositAddress();
   * const { totalAtomic } = await kash.deposits.waitFor({ minAmountAtomic: '10000000', since });
   * ```
   */
  async waitFor(opts: WaitForDepositOptions): Promise<DepositWaitResult> {
    const { minimum, since, timing } = depositWaitPlan(opts);
    const inner: RequestOverrides = opts.signal === undefined ? {} : { signal: opts.signal };
    let lastCheckedAt: string | null | undefined;
    let found: DepositWaitResult = { deposits: [], totalAtomic: '0' };
    const round = async (): Promise<DepositWaitResult> => {
      const balance = await this.balance.get(inner);
      opts.onBalance?.(balance);
      // Read the history again only when Kash has read the chain since the
      // last round, or when the balance does not say (an older API).
      const checkedAt = balance.depositsCheckedAt;
      if (checkedAt === undefined || checkedAt !== lastCheckedAt) {
        found = await this.depositsSince(since, inner);
        lastCheckedAt = checkedAt;
      }
      return found;
    };
    return pollUntil(round, (result) => BigInt(result.totalAtomic) >= minimum, {
      timing,
      ...(opts.signal === undefined ? {} : { signal: opts.signal }),
    });
  }

  /** Every deposit recorded at or after `since`, with their total. */
  private async depositsSince(since: string, opts: RequestOverrides): Promise<DepositWaitResult> {
    const deposits: DepositResource[] = [];
    let total = 0n;
    for await (const deposit of await this.list({ since, limit: DEPOSITS_PAGE_MAX }, opts)) {
      deposits.push(deposit);
      total += BigInt(deposit.amountAtomic);
    }
    return { deposits, totalAtomic: total.toString() };
  }
}

/**
 * The checked query of `deposits.list`: the page size, 1 to 50 (default 20),
 * and `since` in UTC, the only form the API takes. Shared with the testing
 * mock so both refuse the same input.
 */
export function depositsListQuery(params: ListDepositsParams): {
  readonly limit: number;
  readonly since: string | undefined;
} {
  return {
    limit: depositsPageLimit(params.limit),
    since: params.since === undefined ? undefined : checkSince('deposits.list', params.since),
  };
}

/** The checked page size of `deposits.list`: 1 to 50, default 20. */
function depositsPageLimit(limit: number | undefined): number {
  const checked = pageLimit(limit, 'deposits.list');
  if (checked > DEPOSITS_PAGE_MAX) {
    throw new KashValidationError(
      `deposits.list: limit must be between 1 and ${DEPOSITS_PAGE_MAX}.`,
      { code: 'SDK_VALIDATION', issues: [{ path: 'limit', message: 'out of range' }] }
    );
  }
  return checked;
}

/**
 * The checked plan of a deposit wait: the minimum, `since` in UTC, and the
 * timing (an interval of at least the 30 s read window). Shared with the
 * testing mock so both refuse the same input.
 */
export function depositWaitPlan(opts: WaitForDepositOptions): {
  readonly minimum: bigint;
  readonly since: string;
  readonly timing: PollTiming;
} {
  const label = 'deposits.waitFor';
  return {
    minimum: checkMinimum(label, opts.minAmountAtomic),
    since: checkSince(label, opts.since ?? new Date().toISOString()),
    timing: pollTiming(
      label,
      {
        timeoutMs: opts.timeoutMs ?? 900_000,
        pollIntervalMs: opts.pollIntervalMs ?? DEPOSIT_READ_WINDOW_MS,
      },
      DEPOSIT_READ_WINDOW_MS
    ),
  };
}

function checkMinimum(label: string, value: unknown): bigint {
  if (typeof value !== 'string' || !POSITIVE_ATOMIC.test(value)) {
    throw new KashValidationError(
      `${label}: minAmountAtomic must be a positive whole number of USDC atomic units, as a string.`,
      { code: 'SDK_VALIDATION', issues: [{ path: 'minAmountAtomic', message: 'invalid' }] }
    );
  }
  return BigInt(value);
}

/** `since` as the API takes it: UTC, `Z`, milliseconds. */
function checkSince(label: string, value: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) {
    throw new KashValidationError(`${label}: since must be an ISO 8601 instant.`, {
      code: 'SDK_VALIDATION',
      issues: [{ path: 'since', message: 'invalid' }],
    });
  }
  return new Date(at).toISOString();
}
