/**
 * `social.feeds`: the feeds of the Kash app. User keys with `social:read` only.
 *
 * @example
 * ```ts
 * for await (const trade of await kash.social.feeds.following()) {
 *   console.log(trade.trader.displayName, trade.type, trade.market.title);
 * }
 * ```
 */

import { buildPage, type Page } from '../internal/pagination.js';
import { transportOverrides, validateUuid } from '../internal/request-options.js';
import {
  LONG_PAGE,
  SHORT_PAGE,
  socialPageLimit,
  type PageSize,
  type SocialPageParams,
} from '../internal/social-requests.js';
import {
  ActivityResponseSchema,
  DiscoveryFeedResponseSchema,
  FeedTradesResponseSchema,
  NewAccountsResponseSchema,
  type ActivityTrade,
  type DiscoveryEntry,
  type FeedTrade,
  type NewAccount,
} from '../schemas/feed.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type { Pagination } from '../schemas/envelope.js';
import type { ZodType } from 'zod';

type PageAnswer<T> = { readonly data: readonly T[]; readonly pagination: Pagination };

export class FeedsClient {
  constructor(private readonly http: KashHttpClient) {}

  /** `GET /v1/feed`: everyone's trades, newest first. */
  async list(params: SocialPageParams = {}, opts: RequestOverrides = {}): Promise<Page<FeedTrade>> {
    return await this.page('/feed', 'list', FeedTradesResponseSchema, params, opts);
  }

  /** `GET /v1/feed/following`: the trades of the people the account follows. */
  async following(
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<FeedTrade>> {
    return await this.page('/feed/following', 'following', FeedTradesResponseSchema, params, opts);
  }

  /** `GET /v1/feed/discovery`: leaderboard moves and large wins. */
  async discovery(
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<DiscoveryEntry>> {
    return await this.page(
      '/feed/discovery',
      'discovery',
      DiscoveryFeedResponseSchema,
      params,
      opts
    );
  }

  /** `GET /v1/feed/new-accounts`: who joined Kash, newest first. */
  async newAccounts(
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<NewAccount>> {
    return await this.page(
      '/feed/new-accounts',
      'newAccounts',
      NewAccountsResponseSchema,
      params,
      opts
    );
  }

  /**
   * `GET /v1/users/{userId}/activity`: a person's trades. An unknown id and a
   * profile that is not public are the same `KashNotFoundError`. A page holds
   * 1 to 100 trades, 50 by default.
   */
  async activity(
    userId: string,
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<ActivityTrade>> {
    validateUuid(userId, 'userId');
    return await this.page(
      `/users/${encodeURIComponent(userId)}/activity`,
      'activity',
      ActivityResponseSchema,
      params,
      opts,
      LONG_PAGE
    );
  }

  private async page<T>(
    path: string,
    method: string,
    schema: ZodType<PageAnswer<T>>,
    params: SocialPageParams,
    opts: RequestOverrides,
    size: PageSize = SHORT_PAGE
  ): Promise<Page<T>> {
    const limit = socialPageLimit(params.limit, `feeds.${method}`, size);
    return await buildPage<T>(
      async (cursor) =>
        await this.http.request({
          path,
          method: 'GET',
          schema,
          query: { cursor, limit },
          ...transportOverrides(opts),
        }),
      params.cursor,
      { limit }
    );
  }
}
