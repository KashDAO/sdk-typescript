/**
 * The mock client's `social`: one group per area, as on the real client.
 * Re-exported by name from `./index.ts`, which is the `@kashdao/sdk/testing`
 * surface; `createMockKashClient` builds it with {@link createMockSocial}.
 *
 * Each area is one import, one override field and one line of
 * {@link createMockSocial}. The type follows `SocialClient`, so an area with
 * no mock does not compile.
 */

import { createMockChat, type MockChatOverrides } from './chat.js';
import {
  createMockFollows,
  createMockFeeds,
  createMockBookmarks,
  type MockFollowsOverrides,
  type MockFeedsOverrides,
  type MockBookmarksOverrides,
} from './follows.js';
import { createMockMessages, type MockMessagesOverrides } from './messages.js';
import { createMockNotifications, type MockNotificationsOverrides } from './notifications.js';
import { createMockProfile, type MockProfileOverrides } from './profile.js';

import type { SocialClient } from '../clients/social.js';

/** One group of handlers for each area of `kash.social`. */
export type MockSocialOverrides = {
  readonly profile?: MockProfileOverrides;
  readonly follows?: MockFollowsOverrides;
  readonly feeds?: MockFeedsOverrides;
  readonly bookmarks?: MockBookmarksOverrides;
  readonly chat?: MockChatOverrides;
  readonly messages?: MockMessagesOverrides;
  readonly notifications?: MockNotificationsOverrides;
};

/** A client's public methods, and those of the clients it holds (`messages.support`). */
type PublicMethods<Client> = {
  readonly [K in keyof Client]: Client[K] extends (...args: never[]) => unknown
    ? Client[K]
    : PublicMethods<Client[K]>;
};

/** The real areas' public methods. */
export type MockSocial = PublicMethods<SocialClient>;

/** Build the mock's `social`. */
export function createMockSocial(s: MockSocialOverrides): MockSocial {
  return {
    profile: createMockProfile(s.profile ?? {}),
    follows: createMockFollows(s.follows ?? {}),
    feeds: createMockFeeds(s.feeds ?? {}),
    bookmarks: createMockBookmarks(s.bookmarks ?? {}),
    chat: createMockChat(s.chat ?? {}),
    messages: createMockMessages(s.messages ?? {}),
    notifications: createMockNotifications(s.notifications ?? {}),
  };
}
