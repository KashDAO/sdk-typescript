/**
 * `account` sub-client: the calling key's own account.
 *
 *   - `usage()`: `GET /v1/account/usage`, the per-key telemetry summary
 *     (DX7). Requires the `auth:manage` scope.
 *   - `get()`: `GET /v1/account`, the account itself: who operates it and
 *     where its USDC goes.
 *   - `keys()`: `GET /v1/account/keys`, the account's API keys, never the
 *     keys themselves.
 *   - `securityEvents()`: `GET /v1/account/security-events`, every change
 *     to the account's keys (issued, revoked, recovered).
 *
 * The three self-service reads take any user key, whatever its scopes; a
 * partner key is refused.
 *
 * @example
 * ```ts
 * const account = await kash.account.get();
 * console.log(`Send USDC to ${account.depositAddress}`);
 * for await (const key of await kash.account.keys()) console.log(key.prefix, key.revokedAt);
 * ```
 */

import { buildPage, type Page } from '../internal/pagination.js';
import {
  pageLimit,
  transportOverrides,
  type RequestOverrides,
} from '../internal/request-options.js';
import {
  AccountUsageResponseSchema,
  GetAccountResponseSchema,
  ListAccountKeysResponseSchema,
  ListAccountSecurityEventsResponseSchema,
  type AccountKey,
  type AccountResource,
  type AccountSecurityEvent,
  type AccountUsage,
} from '../schemas/account.js';

import type { KashHttpClient } from '../internal/http.js';
import type { Pagination } from '../schemas/envelope.js';
import type { z } from 'zod';

/** Parameters of {@link AccountClient.keys} and {@link AccountClient.securityEvents}. */
export type ListAccountParams = {
  /** Page size, 1 to 100. Default 50, the API's. */
  readonly limit?: number;
  /** The `nextCursor` of the previous page of the same list. */
  readonly cursor?: string;
};

/** The API's default page size on both self-service lists. */
const ACCOUNT_LIST_DEFAULT_LIMIT = 50;

type ListSchema<T> = z.ZodType<{ readonly data: readonly T[]; readonly pagination: Pagination }>;

export class AccountClient {
  constructor(private readonly http: KashHttpClient) {}

  /** Per-key telemetry summary (last 24h / 7d / 30d windows). */
  async usage(opts: RequestOverrides = {}): Promise<AccountUsage> {
    const result = await this.http.request({
      path: '/account/usage',
      method: 'GET',
      schema: AccountUsageResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** The calling key's own account. `depositAddress` is `null` until its wallet is provisioned. */
  async get(opts: RequestOverrides = {}): Promise<AccountResource> {
    const result = await this.http.request({
      path: '/account',
      method: 'GET',
      schema: GetAccountResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * The account's API keys, newest first, revoked ones included. Returns a
   * {@link Page}: the first page, and an `AsyncIterable` over every page.
   */
  async keys(
    params: ListAccountParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<AccountKey>> {
    return this.list('/account/keys', ListAccountKeysResponseSchema, 'account.keys', params, opts);
  }

  /**
   * Every change to the account's keys, newest first: `created`, `revoked`,
   * `recovered`, and actions this SDK version does not know yet. Returns a
   * {@link Page}.
   */
  async securityEvents(
    params: ListAccountParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<AccountSecurityEvent>> {
    return this.list(
      '/account/security-events',
      ListAccountSecurityEventsResponseSchema,
      'account.securityEvents',
      params,
      opts
    );
  }

  private async list<T>(
    path: string,
    schema: ListSchema<T>,
    label: string,
    params: ListAccountParams,
    opts: RequestOverrides
  ): Promise<Page<T>> {
    const limit = pageLimit(params.limit, label, ACCOUNT_LIST_DEFAULT_LIMIT);
    const fetchPage = async (
      cursor: string | undefined
    ): Promise<{ readonly data: readonly T[]; readonly pagination: Pagination }> =>
      this.http.request({
        path,
        method: 'GET',
        schema,
        query: { cursor, limit },
        ...transportOverrides(opts),
      });
    return buildPage<T>(fetchPage, params.cursor, { limit });
  }
}
