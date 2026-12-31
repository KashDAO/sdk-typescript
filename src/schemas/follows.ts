/**
 * The follow endpoints: `/v1/users/{userId}/follow` and its lists,
 * `/v1/follows/status` and `/v1/organizations/{organizationId}/follow`.
 */

import { z } from 'zod';

import { MetaSchema, PaginationSchema } from './envelope.js';

/** Someone as Kash shows them in a list or a feed. */
export const SocialPersonSchema = z.object({
  /** `null` for a trading profile that no user owns. */
  userId: z.guid().nullable(),
  /** `null` when Kash does not name this person. */
  displayName: z.string().nullable(),
  /** A verified handle, without the `@`. */
  username: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  organization: z
    .object({ name: z.string(), slug: z.string(), logoUrl: z.string().nullable() })
    .nullable(),
  title: z.object({ displayName: z.string(), rarity: z.string() }).nullable(),
  /** Whether an agent runs this account. */
  agentOperated: z.boolean(),
});
export type SocialPerson = z.infer<typeof SocialPersonSchema>;

export const FollowStatusSchema = z.object({ userId: z.guid(), following: z.boolean() });
export type FollowStatus = z.infer<typeof FollowStatusSchema>;

export const OrganizationFollowStatusSchema = z.object({
  organizationId: z.guid(),
  following: z.boolean(),
});
export type OrganizationFollowStatus = z.infer<typeof OrganizationFollowStatusSchema>;

/** One person in a follower or following list. */
export const FollowEntrySchema = z.object({
  person: SocialPersonSchema,
  followerCount: z.number().int().nonnegative(),
  /** Whether your account follows this person. */
  following: z.boolean(),
  followedAt: z.iso.datetime(),
});
export type FollowEntry = z.infer<typeof FollowEntrySchema>;

export const FollowStatusResponseSchema = z.object({ data: FollowStatusSchema, _meta: MetaSchema });
export const FollowStatusesResponseSchema = z.object({
  data: z.array(FollowStatusSchema),
  _meta: MetaSchema,
});
export const OrganizationFollowStatusResponseSchema = z.object({
  data: OrganizationFollowStatusSchema,
  _meta: MetaSchema,
});
export const FollowPageResponseSchema = z.object({
  data: z.array(FollowEntrySchema),
  pagination: PaginationSchema,
  _meta: MetaSchema,
});
