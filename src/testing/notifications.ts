/**
 * The mock client's `social.notifications`: its override handlers and their
 * defaults. Re-exported by name from `./index.ts`, which is the
 * `@kashdao/sdk/testing` surface; `createMockKashClient` builds it with
 * {@link createMockNotifications}.
 */

import { snakeCaseList } from '../clients/notifications.js';
import { validateUuid } from '../internal/request-options.js';
import { LONG_PAGE, socialPageLimit } from '../internal/social-requests.js';

import { checkOptions, toMockPage, type MockListResult } from './mock-support.js';

import type {
  ListNotificationsParams,
  NotificationPreferencesChange,
  NotificationsCleared,
  NotificationsClient,
  NotificationsMarkedRead,
} from '../clients/notifications.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type { SocialWriteOptions } from '../internal/social-requests.js';
import type {
  Notification,
  NotificationPreferences,
  NotificationSummary,
} from '../schemas/notifications.js';

export type MockNotificationsOverrides = {
  readonly list?: (
    params?: ListNotificationsParams,
    opts?: RequestOverrides
  ) => MockListResult<Notification>;
  readonly summary?: (
    opts?: RequestOverrides
  ) => NotificationSummary | Promise<NotificationSummary>;
  readonly markRead?: (
    notificationId: string,
    opts?: SocialWriteOptions
  ) => boolean | Promise<boolean>;
  readonly markAllRead?: (
    opts?: SocialWriteOptions
  ) => NotificationsMarkedRead | Promise<NotificationsMarkedRead>;
  readonly delete?: (
    notificationId: string,
    opts?: SocialWriteOptions
  ) => boolean | Promise<boolean>;
  readonly clear?: (
    opts?: SocialWriteOptions
  ) => NotificationsCleared | Promise<NotificationsCleared>;
  readonly preferences?: (
    opts?: RequestOverrides
  ) => NotificationPreferences | Promise<NotificationPreferences>;
  readonly updatePreferences?: (
    change: NotificationPreferencesChange,
    opts?: SocialWriteOptions
  ) => NotificationPreferences | Promise<NotificationPreferences>;
};

/** The mock's `social.notifications`: every public method of the real client. */
export type MockNotifications = Pick<NotificationsClient, keyof NotificationsClient>;

const DEFAULT_NOTIFICATION: Notification = {
  id: '00000000-0000-4000-8000-0000000000e1',
  kind: 'notification',
  type: 'trade_success',
  category: 'trading',
  title: 'Trade completed',
  message: 'Your trade went through.',
  priority: 'normal',
  read: false,
  readAt: null,
  createdAt: '2026-04-30T12:00:00.000Z',
  marketId: null,
  actorUserId: null,
  conversationId: null,
  actionUrl: null,
  errorCode: null,
};

const DEFAULT_PREFERENCES: NotificationPreferences = {
  push: { enabled: true, types: { direct_message: true } },
  competitions: null,
};

/** Build the mock's `social.notifications`, with the real client's own checks. */
export function createMockNotifications(n: MockNotificationsOverrides): MockNotifications {
  return {
    list: async (params: ListNotificationsParams = {}, opts?: RequestOverrides) => {
      const limit = socialPageLimit(params.limit, 'notifications.list', LONG_PAGE);
      snakeCaseList(params.types, 'types');
      snakeCaseList(params.priority, 'priority');
      return toMockPage(n.list ? await n.list(params, opts) : [DEFAULT_NOTIFICATION], limit);
    },
    summary: async (opts?: RequestOverrides) =>
      n.summary
        ? await n.summary(opts)
        : { totalCount: 1, unreadCount: 1, highPriorityUnreadCount: 0 },
    markRead: async (notificationId: string, opts?: SocialWriteOptions) => {
      validateUuid(notificationId, 'notificationId');
      checkOptions(opts);
      return n.markRead ? await n.markRead(notificationId, opts) : true;
    },
    markAllRead: async (opts?: SocialWriteOptions) => {
      checkOptions(opts);
      return n.markAllRead ? await n.markAllRead(opts) : { markedCount: 1 };
    },
    delete: async (notificationId: string, opts?: SocialWriteOptions) => {
      validateUuid(notificationId, 'notificationId');
      checkOptions(opts);
      return n.delete ? await n.delete(notificationId, opts) : true;
    },
    clear: async (opts?: SocialWriteOptions) => {
      checkOptions(opts);
      return n.clear ? await n.clear(opts) : { deletedCount: 1, keptCount: 0 };
    },
    preferences: async (opts?: RequestOverrides) =>
      n.preferences ? await n.preferences(opts) : DEFAULT_PREFERENCES,
    updatePreferences: async (change: NotificationPreferencesChange, opts?: SocialWriteOptions) => {
      checkOptions(opts);
      if (n.updatePreferences) return await n.updatePreferences(change, opts);
      return {
        push: {
          enabled: change.push?.enabled ?? DEFAULT_PREFERENCES.push.enabled,
          types: { ...DEFAULT_PREFERENCES.push.types, ...change.push?.types },
        },
        competitions: change.competitions === undefined ? null : { ...change.competitions },
      };
    },
  };
}
