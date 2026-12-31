/**
 * The mock client's `social.follows`, `social.feeds` and `social.bookmarks`:
 * their override handlers and defaults. `./social.ts` builds them into the
 * `social` group.
 *
 * Ids, lists and page limits are checked as the real client checks them.
 */

import {
  bookmarkChangeBody,
  type BookmarkChangeRequest,
  type BookmarksClient,
} from '../clients/bookmarks.js';
import { followStatusIds, type FollowsClient } from '../clients/follows.js';
import { validateUuid } from '../internal/request-options.js';
import {
  LONG_PAGE,
  SHORT_PAGE,
  socialPageLimit,
  type PageSize,
  type SocialPageParams,
  type SocialWriteOptions,
} from '../internal/social-requests.js';

import { checkOptions, toMockPage, type MockListResult } from './mock-support.js';

import type { FeedsClient } from '../clients/feeds.js';
import type { Page } from '../internal/pagination.js';
import type {
  ActivityTrade,
  BookmarkChange,
  DiscoveryEntry,
  FeedTrade,
  MarketBookmark,
  NewAccount,
} from '../schemas/feed.js';
import type { FollowEntry, FollowStatus } from '../schemas/follows.js';

type Answer<T> = T | Promise<T>;

/** By default the account follows nobody, and every change succeeds. */
export type MockFollowsOverrides = {
  readonly follow?: (userId: string) => Answer<void>;
  readonly unfollow?: (userId: string) => Answer<void>;
  readonly isFollowing?: (userId: string) => Answer<boolean>;
  readonly statuses?: (userIds: readonly string[]) => Answer<readonly FollowStatus[]>;
  readonly followers?: (userId: string, params?: SocialPageParams) => MockListResult<FollowEntry>;
  readonly following?: (userId: string, params?: SocialPageParams) => MockListResult<FollowEntry>;
  readonly followOrganization?: (organizationId: string) => Answer<void>;
  readonly unfollowOrganization?: (organizationId: string) => Answer<void>;
  readonly isFollowingOrganization?: (organizationId: string) => Answer<boolean>;
};

/** Every feed is empty by default. */
export type MockFeedsOverrides = {
  readonly list?: (params?: SocialPageParams) => MockListResult<FeedTrade>;
  readonly following?: (params?: SocialPageParams) => MockListResult<FeedTrade>;
  readonly discovery?: (params?: SocialPageParams) => MockListResult<DiscoveryEntry>;
  readonly newAccounts?: (params?: SocialPageParams) => MockListResult<NewAccount>;
  readonly activity?: (userId: string, params?: SocialPageParams) => MockListResult<ActivityTrade>;
};

/** Nothing is bookmarked by default; `change` answers what it was asked. */
export type MockBookmarksOverrides = {
  readonly list?: (params?: SocialPageParams) => MockListResult<MarketBookmark>;
  readonly change?: (change: BookmarkChange) => Answer<BookmarkChange>;
};

type MockFollows = Pick<FollowsClient, keyof FollowsClient>;
type MockFeeds = Pick<FeedsClient, keyof FeedsClient>;
type MockBookmarks = Pick<BookmarksClient, keyof BookmarksClient>;

async function mockPage<T>(
  label: string,
  size: PageSize,
  params: SocialPageParams | undefined,
  answer: (() => MockListResult<T>) | undefined
): Promise<Page<T>> {
  const limit = socialPageLimit(params?.limit, label, size);
  return toMockPage<T>(answer === undefined ? [] : await answer(), limit);
}

export function createMockFollows(f: MockFollowsOverrides): MockFollows {
  const write = (id: string, field: string, opts?: SocialWriteOptions): void => {
    validateUuid(id, field);
    checkOptions(opts);
  };
  return {
    follow: async (userId, opts) => {
      write(userId, 'userId', opts);
      await f.follow?.(userId);
    },
    unfollow: async (userId, opts) => {
      write(userId, 'userId', opts);
      await f.unfollow?.(userId);
    },
    isFollowing: async (userId) => {
      validateUuid(userId, 'userId');
      return (await f.isFollowing?.(userId)) ?? false;
    },
    statuses: async (userIds) => {
      const ids = followStatusIds(userIds);
      return (await f.statuses?.(ids)) ?? ids.map((userId) => ({ userId, following: false }));
    },
    followers: async (userId, params) => {
      validateUuid(userId, 'userId');
      const { followers } = f;
      return await mockPage(
        'follows.followers',
        SHORT_PAGE,
        params,
        followers && (() => followers(userId, params))
      );
    },
    following: async (userId, params) => {
      validateUuid(userId, 'userId');
      const { following } = f;
      return await mockPage(
        'follows.following',
        SHORT_PAGE,
        params,
        following && (() => following(userId, params))
      );
    },
    followOrganization: async (organizationId, opts) => {
      write(organizationId, 'organizationId', opts);
      await f.followOrganization?.(organizationId);
    },
    unfollowOrganization: async (organizationId, opts) => {
      write(organizationId, 'organizationId', opts);
      await f.unfollowOrganization?.(organizationId);
    },
    isFollowingOrganization: async (organizationId) => {
      validateUuid(organizationId, 'organizationId');
      return (await f.isFollowingOrganization?.(organizationId)) ?? false;
    },
  };
}

export function createMockFeeds(f: MockFeedsOverrides): MockFeeds {
  const { list, following, discovery, newAccounts, activity } = f;
  return {
    list: async (params) =>
      await mockPage('feeds.list', SHORT_PAGE, params, list && (() => list(params))),
    following: async (params) =>
      await mockPage('feeds.following', SHORT_PAGE, params, following && (() => following(params))),
    discovery: async (params) =>
      await mockPage('feeds.discovery', SHORT_PAGE, params, discovery && (() => discovery(params))),
    newAccounts: async (params) =>
      await mockPage(
        'feeds.newAccounts',
        SHORT_PAGE,
        params,
        newAccounts && (() => newAccounts(params))
      ),
    activity: async (userId, params) => {
      validateUuid(userId, 'userId');
      return await mockPage(
        'feeds.activity',
        LONG_PAGE,
        params,
        activity && (() => activity(userId, params))
      );
    },
  };
}

export function createMockBookmarks(b: MockBookmarksOverrides): MockBookmarks {
  const { list } = b;
  return {
    list: async (params) =>
      await mockPage('bookmarks.list', LONG_PAGE, params, list && (() => list(params))),
    change: async (change: BookmarkChangeRequest, opts) => {
      const { add, remove } = bookmarkChangeBody(change);
      checkOptions(opts);
      const asked = { added: add, removed: remove };
      return (await b.change?.(asked)) ?? asked;
    },
  };
}
