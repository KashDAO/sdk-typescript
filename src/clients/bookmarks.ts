/**
 * `social.bookmarks`: the markets the account bookmarked. User keys only: the
 * list needs `social:read`, a change `social:write`.
 */

import { buildPage, type Page } from '../internal/pagination.js';
import { transportOverrides } from '../internal/request-options.js';
import {
  LONG_PAGE,
  distinctUuids,
  invalid,
  socialPageLimit,
  socialWrite,
  type SocialPageParams,
  type SocialWriteOptions,
} from '../internal/social-requests.js';
import {
  BookmarkChangeResponseSchema,
  BookmarksResponseSchema,
  type BookmarkChange,
  type MarketBookmark,
} from '../schemas/feed.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';

/** The most markets one change adds, and the most it removes. */
export const BOOKMARK_CHANGE_MAX = 200;

/** Markets to bookmark and to drop, as one change. */
export type BookmarkChangeRequest = {
  readonly add?: readonly string[];
  readonly remove?: readonly string[];
};

/** A change as it is sent: distinct ids, at least one, none on both sides. */
export function bookmarkChangeBody(change: BookmarkChangeRequest): {
  readonly add: string[];
  readonly remove: string[];
} {
  const add = distinctUuids(change.add ?? [], 'add', BOOKMARK_CHANGE_MAX);
  const remove = distinctUuids(change.remove ?? [], 'remove', BOOKMARK_CHANGE_MAX);
  if (add.length + remove.length === 0) {
    throw invalid('add', 'bookmarks.change: name at least one market to add or remove.');
  }
  if (add.some((id) => remove.includes(id))) {
    throw invalid('remove', 'bookmarks.change: a market cannot be both added and removed.');
  }
  return { add, remove };
}

export class BookmarksClient {
  constructor(private readonly http: KashHttpClient) {}

  /** `GET /v1/bookmarks`: newest first, 1 to 100 a page, 50 by default. */
  async list(
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<MarketBookmark>> {
    const limit = socialPageLimit(params.limit, 'bookmarks.list', LONG_PAGE);
    return await buildPage<MarketBookmark>(
      async (cursor) =>
        await this.http.request({
          path: '/bookmarks',
          method: 'GET',
          schema: BookmarksResponseSchema,
          query: { cursor, limit },
          ...transportOverrides(opts),
        }),
      params.cursor,
      { limit }
    );
  }

  /**
   * `PATCH /v1/bookmarks`: add and remove bookmarks as one change, up to 200
   * markets each way. Throws `KashNotFoundError` (`MARKET_NOT_FOUND`), with
   * nothing changed, when a market to add does not exist.
   */
  async change(
    change: BookmarkChangeRequest,
    opts: SocialWriteOptions = {}
  ): Promise<BookmarkChange> {
    const result = await this.http.request({
      path: '/bookmarks',
      method: 'PATCH',
      schema: BookmarkChangeResponseSchema,
      body: bookmarkChangeBody(change),
      ...socialWrite('bookmarks.change', opts),
    });
    return result.data;
  }
}
