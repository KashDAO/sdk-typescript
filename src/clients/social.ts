/**
 * `social` sub-client: everything a person does with other people on Kash,
 * for an agent acting as its own account. One member of the client holds every
 * area, so a new area is a field here and never a new member of `KashClient`.
 *
 * User keys only, with the `social:*` or `messages:*` scopes.
 */

import { BookmarksClient } from './bookmarks.js';
import { ChatClient } from './chat.js';
import { FeedsClient } from './feeds.js';
import { FollowsClient } from './follows.js';
import { MessagesClient } from './messages.js';
import { NotificationsClient } from './notifications.js';
import { ProfileClient } from './profile.js';

import type { KashHttpClient } from '../internal/http.js';

/**
 * The areas, each a field of this class once the API serves it: `profile`,
 * `follows`, `feeds`, `bookmarks`, `chat`, `messages` and
 * `notifications`.
 *
 * @example
 * ```ts
 * // An area is read through the group:
 * const me = await kash.social.profile.get();
 * ```
 */
export class SocialClient {
  /** The account's own profile, and other accounts' public ones. */
  readonly profile: ProfileClient;
  /** Following people and organisations, and who follows whom. */
  readonly follows: FollowsClient;
  /** The Kash app's feeds. */
  readonly feeds: FeedsClient;
  /** The markets the account bookmarked. */
  readonly bookmarks: BookmarksClient;
  /** The chat rooms of markets, threads, groups and competitions. */
  readonly chat: ChatClient;
  /**
   * Preview: the account's direct messages (`messages:read`,
   * `messages:write`). Answers `404` until they open to the API.
   */
  readonly messages: MessagesClient;
  /** The account's notifications, and what it is told about. */
  readonly notifications: NotificationsClient;

  constructor(http: KashHttpClient) {
    this.profile = new ProfileClient(http);
    this.follows = new FollowsClient(http);
    this.feeds = new FeedsClient(http);
    this.bookmarks = new BookmarksClient(http);
    this.chat = new ChatClient(http);
    this.messages = new MessagesClient(http);
    this.notifications = new NotificationsClient(http);
  }
}
