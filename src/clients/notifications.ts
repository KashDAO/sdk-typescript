/**
 * `social.notifications` sub-client: the inbox the Kash app shows, and what the
 * account is told about. User keys only: reads need `social:read`, changes
 * `social:write`. Every change can be repeated.
 */

import { buildPage, type Page } from '../internal/pagination.js';
import { transportOverrides, validateUuid } from '../internal/request-options.js';
import {
  LONG_PAGE,
  invalid,
  socialPageLimit,
  socialWrite,
  type SocialWriteOptions,
} from '../internal/social-requests.js';
import {
  NotificationDeleteResponseSchema,
  NotificationPageResponseSchema,
  NotificationPreferencesResponseSchema,
  NotificationReadResponseSchema,
  NotificationSummaryResponseSchema,
  NotificationsClearResponseSchema,
  NotificationsReadResponseSchema,
  type Notification,
  type NotificationPreferences,
  type NotificationPriority,
  type NotificationSummary,
} from '../schemas/notifications.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type { z } from 'zod';

/** Which notifications {@link NotificationsClient.list} returns. */
export type ListNotificationsParams = {
  /** Opaque cursor from a previous page's `nextCursor`. */
  readonly cursor?: string;
  /** Page size: 1 to 100, default 50. */
  readonly limit?: number;
  /** Only those no API key of the account has marked read. A failed trade is never unread. */
  readonly unread?: boolean;
  /** Only these types, up to 20. A failed trade is `trade_failed`. */
  readonly types?: readonly string[];
  /** Only these priorities. */
  readonly priority?: readonly NotificationPriority[];
  /** Only what was created at or after this ISO 8601 time. */
  readonly since?: string;
};

export type NotificationsMarkedRead = z.infer<typeof NotificationsReadResponseSchema>['data'];
/** `keptCount` entries stay because a key may not delete them. */
export type NotificationsCleared = z.infer<typeof NotificationsClearResponseSchema>['data'];

/** The preferences to change; what it does not name stays as it is. */
export type NotificationPreferencesChange = {
  readonly push?: {
    readonly enabled?: boolean;
    readonly types?: Readonly<Record<string, boolean>>;
  };
  readonly competitions?: Readonly<Record<string, boolean>>;
};

export class NotificationsClient {
  constructor(private readonly http: KashHttpClient) {}

  /** `GET /v1/notifications`: the inbox, newest first. */
  async list(
    params: ListNotificationsParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<Notification>> {
    const limit = socialPageLimit(params.limit, 'notifications.list', LONG_PAGE);
    const query = {
      limit,
      unread: params.unread === true ? 'true' : undefined,
      types: snakeCaseList(params.types, 'types'),
      priority: snakeCaseList(params.priority, 'priority'),
      since: params.since,
    };
    return await buildPage<Notification>(
      async (cursor) =>
        await this.http.request({
          path: '/notifications',
          method: 'GET',
          schema: NotificationPageResponseSchema,
          query: { cursor, ...query },
          ...transportOverrides(opts),
        }),
      params.cursor,
      { limit }
    );
  }

  /** `GET /v1/notifications/summary`: how many there are, and how many are unread. */
  async summary(opts: RequestOverrides = {}): Promise<NotificationSummary> {
    const result = await this.http.request({
      path: '/notifications/summary',
      method: 'GET',
      schema: NotificationSummaryResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * `POST /v1/notifications/{notificationId}/read`: marks it read for the
   * account's API keys; the Kash app does not change. False when a key already
   * had.
   */
  async markRead(notificationId: string, opts: SocialWriteOptions = {}): Promise<boolean> {
    validateUuid(notificationId, 'notificationId');
    const result = await this.http.request({
      path: `/notifications/${encodeURIComponent(notificationId)}/read`,
      method: 'POST',
      schema: NotificationReadResponseSchema,
      ...socialWrite('notifications.markRead', opts),
    });
    return result.data.changed;
  }

  /** `POST /v1/notifications/read-all`: marks read all the key may see. */
  async markAllRead(opts: SocialWriteOptions = {}): Promise<NotificationsMarkedRead> {
    const result = await this.http.request({
      path: '/notifications/read-all',
      method: 'POST',
      schema: NotificationsReadResponseSchema,
      ...socialWrite('notifications.markAllRead', opts),
    });
    return result.data;
  }

  /**
   * `DELETE /v1/notifications/{notificationId}`. False when there was nothing
   * to delete. Throws as {@link markRead} does for a protected one.
   */
  async delete(notificationId: string, opts: SocialWriteOptions = {}): Promise<boolean> {
    validateUuid(notificationId, 'notificationId');
    const result = await this.http.request({
      path: `/notifications/${encodeURIComponent(notificationId)}`,
      method: 'DELETE',
      schema: NotificationDeleteResponseSchema,
      ...socialWrite('notifications.delete', opts),
    });
    return result.data.deleted;
  }

  /**
   * `DELETE /v1/notifications`: deletes for good all the key may change, here
   * and in the Kash app. Protected notices and failed trades stay.
   */
  async clear(opts: SocialWriteOptions = {}): Promise<NotificationsCleared> {
    const result = await this.http.request({
      path: '/notifications',
      method: 'DELETE',
      schema: NotificationsClearResponseSchema,
      ...socialWrite('notifications.clear', opts),
    });
    return result.data;
  }

  /** `GET /v1/notifications/preferences`: what the account is told about. */
  async preferences(opts: RequestOverrides = {}): Promise<NotificationPreferences> {
    const result = await this.http.request({
      path: '/notifications/preferences',
      method: 'GET',
      schema: NotificationPreferencesResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * `PATCH /v1/notifications/preferences`: changes the ones named, in the Kash
   * app too, and returns them all. Throws `KashConflictError`
   * (`NOTIFICATION_PREFERENCE_UNAVAILABLE`) for a competition moment while
   * competitions are not open, and `NOTIFICATION_PROTECTED` for switching
   * `push.enabled` off.
   */
  async updatePreferences(
    change: NotificationPreferencesChange,
    opts: SocialWriteOptions = {}
  ): Promise<NotificationPreferences> {
    const result = await this.http.request({
      path: '/notifications/preferences',
      method: 'PATCH',
      schema: NotificationPreferencesResponseSchema,
      body: change,
      ...socialWrite('notifications.updatePreferences', opts),
    });
    return result.data;
  }
}

/** A filter as the API takes it; an empty one is a mistake rather than "everything". */
export function snakeCaseList(
  values: readonly string[] | undefined,
  field: string
): string | undefined {
  if (values === undefined) return undefined;
  if (values.length === 0 || values.some((value) => !/^[a-z][a-z0-9_]*$/.test(value))) {
    throw invalid(field, `notifications.list: ${field} must name at least one, in snake_case.`);
  }
  return values.join(',');
}
