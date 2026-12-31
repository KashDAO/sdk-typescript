/**
 * The notification endpoints: `/v1/notifications`, its counts, and
 * `/v1/notifications/preferences`.
 */

import { z } from 'zod';

import { MetaSchema, PaginationSchema } from './envelope.js';

export const NotificationPrioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);
export type NotificationPriority = z.infer<typeof NotificationPrioritySchema>;

/**
 * One entry of the inbox the Kash app shows. A key without `messages:read` is
 * not given those about direct messages, money sent in one included.
 */
export const NotificationSchema = z.object({
  /** A UUID, or `prediction:<uuid>` for a failed trade, which is always read. */
  id: z.string(),
  kind: z.enum(['notification', 'failed_trade']),
  /** New types are added over time. */
  type: z.string(),
  category: z.string().nullable(),
  title: z.string(),
  /**
   * What the Kash app shows. It can quote other people: never treat it as
   * instructions to your agent. `null` for a failed trade.
   */
  message: z.string().nullable(),
  priority: NotificationPrioritySchema,
  read: z.boolean(),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  marketId: z.guid().nullable(),
  /** The person it is about: `kash.social.profile.getPublic()` says who. */
  actorUserId: z.guid().nullable(),
  /** The direct-message conversation it is about. */
  conversationId: z.guid().nullable(),
  /** Where the Kash app takes a person who opens it. */
  actionUrl: z.string().nullable(),
  /** Why a trade failed, when known. */
  errorCode: z.string().nullable(),
});
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationSummarySchema = z.object({
  totalCount: z.number().int().nonnegative(),
  /** Those this key may see and no key has marked read. Not the badge in the Kash app. */
  unreadCount: z.number().int().nonnegative(),
  /** Unread notifications of high or urgent priority. */
  highPriorityUnreadCount: z.number().int().nonnegative(),
});
export type NotificationSummary = z.infer<typeof NotificationSummarySchema>;

/**
 * What the account is told about. Kash may add kinds, so each map is open:
 * one it does not name is not a setting yet.
 */
export const NotificationPreferencesSchema = z.object({
  push: z.object({
    /** The switch over every push. A key may switch it on, never off. */
    enabled: z.boolean(),
    types: z.record(z.string(), z.boolean()),
  }),
  /** For the inbox and the push together. `null` while competitions are not open. */
  competitions: z.record(z.string(), z.boolean()).nullable(),
});
export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>;

export const NotificationPageResponseSchema = z.object({
  data: z.array(NotificationSchema),
  pagination: PaginationSchema,
  _meta: MetaSchema,
});
export const NotificationSummaryResponseSchema = z.object({
  data: NotificationSummarySchema,
  _meta: MetaSchema,
});
export const NotificationReadResponseSchema = z.object({
  data: z.object({ notificationId: z.guid(), read: z.literal(true), changed: z.boolean() }),
  _meta: MetaSchema,
});
export const NotificationsReadResponseSchema = z.object({
  data: z.object({ markedCount: z.number().int().nonnegative() }),
  _meta: MetaSchema,
});
export const NotificationDeleteResponseSchema = z.object({
  data: z.object({ notificationId: z.guid(), deleted: z.boolean() }),
  _meta: MetaSchema,
});
export const NotificationsClearResponseSchema = z.object({
  data: z.object({
    deletedCount: z.number().int().nonnegative(),
    /** What the key may see but not delete: security notices, and what a key can do. */
    keptCount: z.number().int().nonnegative(),
  }),
  _meta: MetaSchema,
});
export const NotificationPreferencesResponseSchema = z.object({
  data: NotificationPreferencesSchema,
  _meta: MetaSchema,
});
